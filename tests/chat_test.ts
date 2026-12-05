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

// Подставной SDK-стрим: дельты текста и размышлений выдаются до завершения,
// ошибка (если задана) приходит вместо успешного конца стрима
interface StreamSpec {
  chunks?: string[];
  thinkingChunks?: string[];
  error?: Error;
  // Результат countTokens: число входных токенов или ошибка подсчёта
  inputTokens?: number;
  countTokensError?: Error;
  // Итоговое сообщение стрима: usage и stop_reason для строки лога
  final?: {
    usage: Anthropic.Usage;
    stop_reason: Anthropic.StopReason | null;
  };
}

interface FakeClient {
  client: Anthropic;
  params: () => Record<string, unknown> | undefined;
}

function fakeClient(spec: StreamSpec): FakeClient {
  let sent: Record<string, unknown> | undefined;
  const client = {
    messages: {
      countTokens: () =>
        spec.countTokensError
          ? Promise.reject(spec.countTokensError)
          : Promise.resolve({ input_tokens: spec.inputTokens ?? 100 }),
      stream: (params: Record<string, unknown>) => {
        sent = params;
        const listeners: Record<
          string,
          Array<(delta: string, snapshot: string) => void>
        > = {};
        const stream = {
          on(
            event: string,
            listener: (delta: string, snapshot: string) => void,
          ) {
            (listeners[event] ??= []).push(listener);
            return stream;
          },
          done: () => {
            for (const chunk of spec.thinkingChunks ?? []) {
              for (const listener of listeners["thinking"] ?? []) {
                listener(chunk, chunk);
              }
            }
            for (const chunk of spec.chunks ?? []) {
              for (const listener of listeners["text"] ?? []) {
                listener(chunk, chunk);
              }
            }
            return spec.error ? Promise.reject(spec.error) : Promise.resolve();
          },
          finalMessage: () =>
            Promise.resolve({
              usage: spec.final?.usage ?? {
                input_tokens: 100,
                cache_read_input_tokens: 0,
                cache_creation_input_tokens: 0,
                output_tokens: 10,
              },
              stop_reason: spec.final?.stop_reason ?? "end_turn",
            }),
        };
        return stream;
      },
    },
  };
  return { client: client as unknown as Anthropic, params: () => sent };
}

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

// Читаем все события стрима целиком: start() в сервере отрабатывает до конца
async function readEvents(response: Response): Promise<SseEvent[]> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((block) => block !== "")
    .map((block) => {
      let event = "";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice("event: ".length);
        else if (line.startsWith("data: ")) data = line.slice("data: ".length);
      }
      return { event, data: JSON.parse(data) };
    });
}

function textDeltas(events: SseEvent[]): string[] {
  return events.filter((e) => e.event === "text").map((e) =>
    e.data.delta as string
  );
}

Deno.test("chat: stream params and system prompt with the injected catalog", async () => {
  setEnv();
  const fake = fakeClient({ chunks: ["ок"] });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    // Каталог подменяем так же, как клиент SDK — базу не трогаем
    catalog: () => "beetroot | Свёкла | 1 кг | 59\u00A0₽",
  });
  const params = fake.params()!;
  assert.equal(params.model, "test-model");
  assert.equal(params.max_tokens, 8192);
  assert.deepEqual(params.thinking, { type: "adaptive" });
  assert.deepEqual(params.output_config, { effort: "low" });
  assert.equal(params.temperature, 1.0);
  assert.equal(params.top_p, 0.95);
  assert.equal(params.top_k, 20);
  // Системный промпт — ровно один текстовый блок с кэшированием
  const system = params.system as Anthropic.TextBlockParam[];
  assert.ok(Array.isArray(system));
  assert.equal(system.length, 1);
  assert.deepEqual(system[0].cache_control, { type: "ephemeral" });
  assert.ok(
    system[0].text.startsWith("Вы помощник магазина продуктов «Лавка»."),
  );
  assert.ok(system[0].text.includes("beetroot | Свёкла"));
  assert.ok(!system[0].text.includes("остаток"));
  assert.ok(
    system[0].text.includes("Каталог (id | название | фасовка | цена):"),
  );
  const events = await readEvents(response);
  assert.deepEqual(
    events.map((e) => e.event),
    ["text", "done"],
  );
});

Deno.test("chat: the marker split across chunks never reaches the buyer", async () => {
  setEnv();
  const fake = fakeClient({
    chunks: [
      "Вот морковь.\nКОР",
      'ЗИНА: [{"id": "carrots", "количество": 2}]',
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const deltas = textDeltas(events);
  const joined = deltas.join("");
  // Ни кусок маркера, ни что-либо после него, ни повтор символов
  for (let len = 1; len <= 8; len++) {
    const fragment = "КОРЗИНА:".slice(0, len);
    assert.ok(!joined.includes(fragment), `fragment ${fragment} leaked`);
  }
  assert.equal(joined, "Вот морковь.\n");
  const done = events.find((e) => e.event === "done")!;
  assert.equal(done.data.reply, "Вот морковь.");
  assert.deepEqual(done.data.cart, [
    { id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 2 },
  ]);
});

Deno.test("chat: a long answer without the marker arrives in several text events", async () => {
  setEnv();
  const fake = fakeClient({
    chunks: ["Молоко ", "стоит ", "99 ₽. ", "Приходите ещё."],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const deltas = textDeltas(events);
  assert.ok(deltas.length > 1);
  assert.deepEqual(
    events.map((e) => e.event),
    ["text", "text", "text", "text", "done"],
  );
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, {
    reply: "Молоко стоит 99 ₽. Приходите ещё.",
    cartError: "Нет строки КОРЗИНА:",
  });
});

Deno.test("chat: max_tokens with text still delivers the text and done", async () => {
  setEnv();
  // Стрим обрывается на середине: дельты уже были, ответ неполный
  const fake = fakeClient({ chunks: ["Первая часть"] });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  assert.deepEqual(textDeltas(events), ["Первая часть"]);
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, {
    reply: "Первая часть",
    cartError: "Нет строки КОРЗИНА:",
  });
});

Deno.test("chat: thinking is sent once and its text never leaks", async () => {
  setEnv();
  const fake = fakeClient({
    thinkingChunks: ["Сейчас посчитаю", " цену молока"],
    chunks: ["99 ₽"],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const thinking = events.filter((e) => e.event === "thinking");
  assert.equal(thinking.length, 1);
  assert.deepEqual(thinking[0].data, {});
  const raw = JSON.stringify(events);
  assert.ok(!raw.includes("Сейчас посчитаю"));
  assert.ok(!raw.includes("цену молока"));
  assert.deepEqual(textDeltas(events), ["99 ₽"]);
});

Deno.test("chat: an empty answer ends with the not-answered error", async () => {
  setEnv();
  const fake = fakeClient({});
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  assert.deepEqual(events, [{
    event: "error",
    data: { error: "Помощник не ответил" },
  }]);
});

Deno.test("chat: SDK timeout ends with the too-slow error", async () => {
  setEnv();
  const fake = fakeClient({
    chunks: ["начало ответа"],
    error: new Anthropic.APIConnectionTimeoutError({ message: "timed out" }),
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const last = events[events.length - 1];
  assert.deepEqual(last, {
    event: "error",
    data: { error: "Помощник не успел ответить" },
  });
});

Deno.test("chat: an unreachable server ends with the unavailable error", async () => {
  setEnv();
  const fake = fakeClient({
    error: new Anthropic.APIConnectionError({ message: "refused" }),
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  assert.deepEqual(
    events,
    [{ event: "error", data: { error: "Помощник недоступен" } }],
  );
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
      { client: fakeClient({}).client },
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

Deno.test("chat: an empty cart array produces done without the cart key", async () => {
  setEnv();
  const fake = fakeClient({
    chunks: ["Всё готово.\nКОРЗИНА: []"],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, { reply: "Всё готово." });
  assert.ok(!("cart" in done.data));
});

Deno.test("chat: over the prompt token limit — 413 and no generation", async () => {
  setEnv();
  const fake = fakeClient({ inputTokens: 20_000 });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), {
    error: "Разговор слишком длинный. Начните новый.",
  });
  // Модель не должна получить запрос на генерацию
  assert.equal(fake.params(), undefined);
});

Deno.test("chat: a failing token count ends with 502", async () => {
  setEnv();
  const fake = fakeClient({
    countTokensError: new Anthropic.APIConnectionError({ message: "refused" }),
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
  assert.equal(fake.params(), undefined);
});

Deno.test("chat: a long assistant reply in history is accepted", async () => {
  setEnv();
  const fake = fakeClient({ chunks: ["ок"] });
  // Лимит 2000 символов — только для сообщений покупателя
  const response = await handleChatRequest(
    chatRequest({
      messages: [
        { role: "user", content: "Расскажи про молоко" },
        { role: "assistant", content: "м".repeat(5000) },
        { role: "user", content: "А ещё?" },
      ],
    }),
    { client: fake.client },
  );
  assert.equal(response.status, 200);
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
});

Deno.test("chat: the system text is byte-identical for two different requests", async () => {
  setEnv();
  const fake = fakeClient({ chunks: ["ок"] });
  await handleChatRequest(chatRequest(windowBody), { client: fake.client });
  const first = structuredClone(fake.params()!.system);
  // Совсем другой запрос: системный текст не зависит от сообщения покупателя
  const fake2 = fakeClient({ chunks: ["ок"] });
  await handleChatRequest(
    chatRequest({ messages: [{ role: "user", content: "А что ещё есть?" }] }),
    { client: fake2.client },
  );
  assert.deepEqual(fake2.params()!.system, first);
  // И в нём нет остатков: они меняются с каждой покупкой
  const text = (fake2.params()!.system as Anthropic.TextBlockParam[])[0].text;
  assert.ok(!text.includes("остаток"));
});

Deno.test("chat: a quantity above stock is still a cart error", async () => {
  setEnv();
  // У моркови остаток 50, просим 500: корзина отклоняется проверкой остатка
  const fake = fakeClient({
    chunks: ['Готово.\nКОРЗИНА: [{"id": "carrots", "количество": 500}]'],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
  });
  const events = await readEvents(response);
  const done = events.find((e) => e.event === "done")!;
  assert.equal(done.data.reply, "Готово.");
  assert.ok(typeof done.data.cartError === "string");
  assert.ok(!("cart" in done.data));
});

Deno.test("chat: route handler with real env ends with 502 when the count fails", async () => {
  // Nada не инжектируем: настоящий SDK, настоящий env, порт 9, где никто не слушает.
  // Подсчёт токенов падает до генерации: 502 JSON, а не стрим
  setEnv();
  const ctx = { req: chatRequest(windowBody) } as Parameters<
    typeof handler.POST
  >[0];
  const response = await handler.POST(ctx);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
});
