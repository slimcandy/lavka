import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { handleChatRequest } from "../lib/chat.ts";
import { handler } from "../routes/api/chat.ts";

function setEnv() {
  Deno.env.set("LAVKA_BASE_URL", "http://127.0.0.1:9");
  Deno.env.set("LAVKA_MODEL", "test-model");
  Deno.env.set("LAVKA_API_KEY", "test-key");
}

function chatRequest(body: unknown): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Тело ровно такое, какое отправляет окно чата
const windowBody = {
  messages: [{ role: "user", content: "Сколько стоит молоко?" }],
};

function fakeClient(result: unknown, error?: Error): Anthropic {
  return {
    messages: {
      create: () => error ? Promise.reject(error) : Promise.resolve(result),
    },
  } as unknown as Anthropic;
}

const textResult = (text: string | null, stopReason = "end_turn") => ({
  content: text === null
    ? [{ type: "tool_use", id: "1", name: "x", input: {} }]
    : [
      { type: "text", text },
    ],
  stop_reason: stopReason,
});

Deno.test("chat: system prompt contains the injected catalog", async () => {
  setEnv();
  let sentSystem: unknown;
  const client = {
    messages: {
      create: (params: { system: string }) => {
        sentSystem = params.system;
        return Promise.resolve(textResult("ок"));
      },
    },
  } as unknown as Anthropic;
  const response = await handleChatRequest(chatRequest(windowBody), {
    client,
    // Каталог подменяем так же, как клиент SDK — базу не трогаем
    catalog: () => "beetroot | Свёкла | 1 кг | 59\u00A0₽ | остаток 40",
  });
  assert.equal(response.status, 200);
  const system = sentSystem as string;
  assert.ok(system.includes("beetroot | Свёкла"));
  assert.ok(
    system.startsWith(
      "Вы помощник магазина продуктов «Лавка».",
    ),
  );
  assert.ok(
    system.includes("Каталог (id | название | фасовка | цена | остаток):"),
  );
});

Deno.test("chat: 200 with the joined reply without a marker reports cartError", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    { client: fakeClient(textResult("Молоко стоит 99 ₽")) },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: "Молоко стоит 99 ₽",
    cartError: "Нет строки КОРЗИНА:",
  });
});

Deno.test("chat: 200 on max_tokens with text", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    { client: fakeClient(textResult("Первая часть", "max_tokens")) },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: "Первая часть",
    cartError: "Нет строки КОРЗИНА:",
  });
});

Deno.test("chat: 502 when the model returned no text", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    { client: fakeClient(textResult(null)) },
  );
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник не ответил" });
});

Deno.test("chat: 504 on SDK timeout", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    {
      client: fakeClient(
        null,
        new Anthropic.APIConnectionTimeoutError({ message: "timed out" }),
      ),
    },
  );
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), {
    error: "Помощник не успел ответить",
  });
});

Deno.test("chat: 502 when the server is unreachable", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    {
      client: fakeClient(
        null,
        new Anthropic.APIConnectionError({ message: "refused" }),
      ),
    },
  );
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
});

Deno.test("chat: 400 on invalid bodies", async () => {
  setEnv();
  const cases: unknown[] = [
    { messages: [] }, // пусто
    { messages: [{ role: "assistant", content: "Привет" }] }, // последнее не от пользователя
    { messages: [{ role: "user", content: "   " }] }, // пустой текст после trim
    { messages: [{ role: "user", content: "я".repeat(2001) }] }, // слишком длинное
    { messages: [{ role: "system", content: "Привет" }] }, // неизвестная роль
    { nope: true }, // нет полей messages
  ];
  for (const body of cases) {
    const response = await handleChatRequest(
      chatRequest(body),
      { client: fakeClient(textResult("не должно вызваться")) },
    );
    assert.equal(response.status, 400, JSON.stringify(body));
    const data = await response.json();
    assert.ok(typeof data.error === "string" && data.error.length > 0);
  }
  // Тело вообще не JSON
  const broken = await handleChatRequest(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: "не json",
    }),
  );
  assert.equal(broken.status, 400);
});

Deno.test("chat: 503 when environment variables are missing", async () => {
  Deno.env.delete("LAVKA_BASE_URL");
  Deno.env.delete("LAVKA_MODEL");
  Deno.env.delete("LAVKA_API_KEY");
  const response = await handleChatRequest(chatRequest(windowBody));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error:
      "Помощник не настроен: задайте LAVKA_BASE_URL, LAVKA_MODEL и LAVKA_API_KEY",
  });
});

Deno.test("chat: 200 with reply and cart for a faked answer with a marker", async () => {
  setEnv();
  const response = await handleChatRequest(
    chatRequest(windowBody),
    {
      client: fakeClient(
        textResult(
          'Вот морковь.\nКОРЗИНА: [{"id": "carrots", "количество": 2}]',
        ),
      ),
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: "Вот морковь.",
    cart: [
      { id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 2 },
    ],
  });
});

Deno.test("chat: route handler with real env and nothing listening on port 9 gives 502", async () => {
  // Nada не инжектируем: настоящий SDK, настоящий env, порт 9, где никто не слушает
  setEnv();
  const ctx = { req: chatRequest(windowBody) } as Parameters<
    typeof handler.POST
  >[0];
  const response = await handler.POST(ctx);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
});
