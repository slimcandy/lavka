import { describe, it } from "node:test";
import assert from "node:assert/strict";

// Тесты для роута /api/chat с заменённым SDK клиентом
// Импортируем зависимости роута
import * as chatModule from "../lib/chat.ts";

// Фейковый клиент Anthropic
const fake = {
  messages: {
    create: () => ({
      content: [{ type: "text", text: "Привет!" }],
      stop_reason: "end_turn" as const,
    }),
  },
} as const;

describe("chat API", () => {
  it("текст → 200", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () => fake as never;

    // Сохраним оригинальные переменные
    const origBase = Deno.env.get("LAVKA_BASE_URL");
    const origModel = Deno.env.get("LAVKA_MODEL");
    const origKey = Deno.env.get("LAVKA_API_KEY");

    Deno.env.set("LAVKA_BASE_URL", "http://localhost:11434/v1");
    Deno.env.set("LAVKA_MODEL", "test-model");
    Deno.env.set("LAVKA_API_KEY", "test-key");

    // Создаём фейковый контекст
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

    // Импортируем хендлер динамически
    const { handler } = await import("../routes/api/chat.ts");
    const postHandler = handler.POST;
    const res = await postHandler(ctx);
    const data = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.reply, "Привет!");

    // Восстанавливаем
    chatModule.chatDeps.createClient = origCreate;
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
      ({
        messages: {
          create: () => ({
            content: [{ type: "text", text: "Короткий ответ" }],
            stop_reason: "max_tokens" as const,
          }),
        },
      }) as never;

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

    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.reply, "Короткий ответ");

    chatModule.chatDeps.createClient = origCreate;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("нет текста → 502", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () =>
      ({
        messages: {
          create: () => ({
            content: [{ type: "thinking", thinking: "..." }],
            stop_reason: "end_turn" as const,
          }),
        },
      }) as never;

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
    assert.strictEqual(data.error, "Помощник не ответил");

    chatModule.chatDeps.createClient = origCreate;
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
          create: () => {
            throw new Error("timeout");
          },
        },
      }) as never;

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

    assert.strictEqual(res.status, 504);
    assert.strictEqual(data.error, "Помощник не успел ответить");

    chatModule.chatDeps.createClient = origCreate;
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("невалидное тело → 400", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () => fake as never;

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
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    else Deno.env.delete("LAVKA_BASE_URL");
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    else Deno.env.delete("LAVKA_MODEL");
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
    else Deno.env.delete("LAVKA_API_KEY");
  });

  it("отсутствуют переменные окружения → 503", async () => {
    const origCreate = chatModule.chatDeps.createClient;
    chatModule.chatDeps.createClient = () => fake as never;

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
    if (origBase) Deno.env.set("LAVKA_BASE_URL", origBase);
    if (origModel) Deno.env.set("LAVKA_MODEL", origModel);
    if (origKey) Deno.env.set("LAVKA_API_KEY", origKey);
  });
});
