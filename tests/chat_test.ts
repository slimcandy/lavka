import { describe, it } from "node:test";
import assert from "node:assert/strict";

// Тесты для роута /api/chat с заменённым SDK клиентом
// Импортируем зависимости роута
import * as chatModule from "../lib/chat.ts";

// Фейковый клиент Anthropic
function fakeStream(chunks: string[], stopReason = "end_turn") {
  const handlers: Record<string, (piece: string) => void> = {};
  return {
    on(event: string, handler: (piece: string) => void) {
      handlers[event] = handler;
      return this;
    },
    finalMessage() {
      handlers.thinking?.("…");
      for (const piece of chunks) handlers.text?.(piece);
      return Promise.resolve({
        content: chunks.length ? [{ type: "text", text: chunks.join("") }] : [],
        stop_reason: stopReason,
        usage: {
          input_tokens: 0,
          output_tokens: 10,
          cache_creation_input_tokens: 100,
          cache_read_input_tokens: 0,
        },
      });
    },
  };
}

function fakeClient(streamResult: ReturnType<typeof fakeStream>) {
  return {
    messages: {
      stream: () => streamResult,
      countTokens: () => Promise.resolve({ input_tokens: 100 }),
    },
  } as never;
}

async function readSSE(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  const events: { event: string; data: unknown }[] = [];
  let buffer = "";

  while (true) {
    const { done: streamDone, value } = await reader.read();
    if (streamDone) break;

    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";

    for (const part of parts) {
      const trimmedPart = part.trim();
      if (!trimmedPart) continue;

      let eventType = "";
      let dataStr = "";
      for (const line of trimmedPart.split("\n")) {
        if (line.startsWith("event: ")) {
          eventType = line.slice(7);
        } else if (line.startsWith("data: ")) {
          dataStr = line.slice(6);
        }
      }

      if (eventType && dataStr) {
        events.push({ event: eventType, data: JSON.parse(dataStr) });
      }
    }
  }

  return events;
}

describe("chat API", () => {
  it("текст → 200", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(fakeStream(["Привет!"]));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Привет" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const doneEvent = events.find((e) => e.event === "done");
    assert.strictEqual(res.status, 200);
    assert.ok(doneEvent);
    assert.strictEqual((doneEvent!.data as { reply: string }).reply, "Привет!");

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("max_tokens с текстом → 200", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(fakeStream(["Короткий ответ"], "max_tokens"));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const doneEvent = events.find((e) => e.event === "done");
    assert.strictEqual(res.status, 200);
    assert.ok(doneEvent);
    assert.strictEqual(
      (doneEvent!.data as { reply: string }).reply,
      "Короткий ответ",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("нет текста → 502", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () => fakeClient(fakeStream([]));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const errorEvent = events.find((e) => e.event === "error");
    assert.strictEqual(res.status, 200);
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не ответил",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("таймаут → 504", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.resolve({ input_tokens: 100 }),
          stream: () => {
            const handlers: Record<string, (piece: string) => void> = {};
            return {
              on(event: string, handler: (piece: string) => void) {
                handlers[event] = handler;
                return this;
              },
              finalMessage() {
                throw new Error("timeout");
              },
            };
          },
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const errorEvent = events.find((e) => e.event === "error");
    assert.strictEqual(res.status, 200);
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не успел ответить",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("невалидное тело → 400", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(fakeStream(["Привет!"]));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);

    assert.strictEqual(res.status, 400);

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("отсутствуют переменные окружения → 503", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(fakeStream(["Привет!"]));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.delete("LAVKA_BASE_URL");
    Deno.env.delete("LAVKA_MODEL");
    Deno.env.delete("LAVKA_API_KEY");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const data = await res.json();

    assert.strictEqual(res.status, 503);
    assert.ok(data.error.includes("не настроен"));

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
  });

  it("system содержит каталог", async () => {
    let seen: { system: unknown[] } | undefined;
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.resolve({ input_tokens: 100 }),
          stream: (params: { system: unknown[] }) => {
            seen = params;
            return fakeStream(["Ответ"]);
          },
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    await postHandler(ctx);

    assert.ok(seen);
    assert.ok(Array.isArray(seen!.system));
    assert.strictEqual(seen!.system.length, 1);
    const block = seen!.system[0] as {
      type: string;
      text: string;
      cache_control: { type: string };
    };
    assert.strictEqual(block.type, "text");
    assert.strictEqual(block.cache_control.type, "ephemeral");
    assert.ok(block.text.includes("beetroot | Свёкла"));
    assert.strictEqual(
      (block.text.match(/Собирайте ответ только/g) || []).length,
      1,
    );
    assert.ok(block.text.includes("КОРЗИНА:"));
    assert.ok(!block.text.includes("…"));
    assert.ok(block.text.startsWith("Вы помощник магазина продуктов «Лавка»."));

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("картинка с корзиной → 200 с reply и cart", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(
        fakeStream([
          'Вот корзина.\nКОРЗИНА:\n[{"id":"beetroot","количество":1}]',
        ]),
      );

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const doneEvent = events.find((e) => e.event === "done");
    assert.strictEqual(res.status, 200);
    assert.ok(doneEvent);
    const doneData = doneEvent!.data as {
      reply: string;
      cart: { productId: string; name: string }[];
    };
    assert.strictEqual(doneData.reply, "Вот корзина.");
    assert.strictEqual(doneData.cart.length, 1);
    assert.strictEqual(doneData.cart[0].productId, "beetroot");
    assert.strictEqual(doneData.cart[0].name, "Свёкла");

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("разбиение маркера КОРЗИНА: → дельты без повторов", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(
        fakeStream([
          "Вот ",
          "корзина.\nКОР",
          'ЗИНА:\n[{"id":"beetroot","количество":1}]',
        ]),
      );

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const textEvents = events.filter((e) => e.event === "text");
    const doneEvent = events.find((e) => e.event === "done");

    assert.strictEqual(events[0].event, "thinking");
    assert.ok(textEvents.length > 0);
    assert.ok(doneEvent);

    let joinedDeltas = "";
    for (const te of textEvents) {
      joinedDeltas += (te.data as { delta: string }).delta;
    }
    assert.strictEqual(joinedDeltas, "Вот корзина.\n");

    const doneData = doneEvent!.data as {
      reply: string;
      cart: { productId: string }[];
    };
    assert.strictEqual(doneData.reply, "Вот корзина.");
    assert.strictEqual(doneData.cart.length, 1);
    assert.strictEqual(doneData.cart[0].productId, "beetroot");

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("удержание последних 7 символов → дельты без хвоста", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      fakeClient(
        fakeStream([
          "Для борща ",
          "без свёклы ",
          "возьмите ",
          "капусту.",
        ]),
      );

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const textEvents = events.filter((e) => e.event === "text");
    const doneEvent = events.find((e) => e.event === "done");

    let joinedDeltas = "";
    for (const te of textEvents) {
      joinedDeltas += (te.data as { delta: string }).delta;
    }
    assert.strictEqual(
      joinedDeltas,
      "Для борща без свёклы возьмите к",
    );

    const doneData = doneEvent!.data as { reply: string };
    assert.strictEqual(
      doneData.reply,
      "Для борща без свёклы возьмите капусту.",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("нет чанков → ошибка «Помощник не ответил»", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () => fakeClient(fakeStream([]));

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const errorEvent = events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не ответил",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("input_tokens 20 000 → 413, stream не вызывается", async () => {
    let streamCalled = false;
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.resolve({ input_tokens: 20_000 }),
          stream: () => {
            streamCalled = true;
            return fakeStream(["Ответ"]);
          },
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const data = await res.json();

    assert.strictEqual(res.status, 413);
    assert.strictEqual(data.error, "Разговор слишком длинный. Начните новый.");
    assert.strictEqual(streamCalled, false);

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("two requests → identical system text", async () => {
    const texts: string[] = [];
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.resolve({ input_tokens: 100 }),
          stream: (params: { system: unknown[] }) => {
            const block = params.system[0] as { text: string };
            texts.push(block.text);
            return fakeStream(["Ответ"]);
          },
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req1 = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Первый" }] }),
    });
    const req2 = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Второй" }] }),
    });

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;

    const ctx1 = {
      req: req1,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;
    await postHandler(ctx1);

    const ctx2 = {
      req: req2,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;
    await postHandler(ctx2);

    assert.strictEqual(texts.length, 2);
    assert.strictEqual(texts[0], texts[1]);

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("countTokens бросает → 502", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.reject(new Error("service unavailable")),
          stream: () => fakeStream(["Ответ"]),
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const data = await res.json();

    assert.strictEqual(res.status, 502);
    assert.strictEqual(data.error, "Помощник недоступен");

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("finalMessage бросает timeout → ошибка «Помощник не успел ответить»", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          countTokens: () => Promise.resolve({ input_tokens: 100 }),
          stream: () => {
            const handlers: Record<string, (piece: string) => void> = {};
            return {
              on(event: string, handler: (piece: string) => void) {
                handlers[event] = handler;
                return this;
              },
              finalMessage() {
                throw new Error("timeout");
              },
            };
          },
        },
      }) as never;

    const origLoad = chatModule.chatDeps.loadProducts;
    chatModule.chatDeps.loadProducts = () => [
      {
        id: "beetroot",
        name: "Свёкла",
        unit: "1 кг",
        priceKopecks: 5900,
        stock: 40,
      },
      {
        id: "cabbage",
        name: "Капуста",
        unit: "1 кг",
        priceKopecks: 3900,
        stock: 30,
      },
    ];

    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Тест" }] }),
    });

    const ctx = {
      req,
      params: {},
      url: new URL("http://localhost/api/chat"),
      next: () => new Response(),
      state: {},
    } as never;

    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const events = await readSSE(res);

    const errorEvent = events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не успел ответить",
    );

    chatModule.chatDeps.createClient = origCreate;
    chatModule.chatDeps.loadProducts = origLoad;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });
});
