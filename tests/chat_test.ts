import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { handleChatRequest, SYSTEM_PROMPT, systemPrompt } from "../lib/chat.ts";
import { REFUSAL } from "../lib/guard.ts";
import { loadSkills } from "../lib/skills.ts";
import { mcpFetch } from "../lib/mcp.ts";
import { handler } from "../routes/api/chat.ts";

function setEnv() {
  Deno.env.set("LAVKA_BASE_URL", "http://127.0.0.1:9");
  Deno.env.set("LAVKA_MODEL", "test-model");
  Deno.env.set("LAVKA_GUARD_MODEL", "test-guard-model");
  Deno.env.set("LAVKA_API_KEY", "test-key");
  Deno.env.set("LAVKA_MCP_URL", "http://localhost:5173/api/mcp");
}

// Вердикт классификатора по умолчанию: покупателю можно отвечать
const SAFE_VERDICT = "Safety: Safe\nCategories: None";

// Транспорт MCP со счётчиком обращений: по нему видно, трогал ли сервер MCP
function countingMcp(): {
  transport: StreamableHTTPClientTransport;
  calls: () => number;
} {
  let calls = 0;
  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost/api/mcp"),
    {
      fetch: (input, init) => {
        calls++;
        const headers = new Headers(init?.headers);
        headers.set("host", "localhost");
        return mcpFetch(new Request(String(input), { ...init, headers }));
      },
    },
  );
  return { transport, calls: () => calls };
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
  cartId: "ABC234",
  messages: [{ role: "user", content: "Сколько стоит молоко?" }],
};

// Настоящий MCP-клиент говорит с настоящим обработчиком /api/mcp через свой fetch
function mcpTransport(): StreamableHTTPClientTransport {
  return new StreamableHTTPClientTransport(
    new URL("http://localhost/api/mcp"),
    {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("host", "localhost");
        return mcpFetch(new Request(String(input), { ...init, headers }));
      },
    },
  );
}

// Вызов инструмента подставной моделью: настоящий runnable-инструмент из
// params.tools, то есть настоящий путь к /api/mcp
interface ToolCallSpec {
  name: string;
  input?: Record<string, unknown>;
}

interface TurnSpec {
  thinkingChunks?: string[];
  chunks?: string[];
  toolCalls?: ToolCallSpec[];
  // Причина stop_reason; по умолчанию tool_use при вызовах и end_turn иначе
  stopReason?: string;
  // Ошибка (если задана) вместо успешного конца ответа
  error?: Error;
}

interface RunnerSpec {
  turns?: TurnSpec[];
  // Результат countTokens: число входных токенов или ошибка подсчёта
  inputTokens?: number;
  countTokensError?: Error;
  // Ответ классификатора безопасности: две строки или ошибка вызова
  guard?: string;
  guardError?: Error;
}

interface FakeClient {
  client: Anthropic;
  params: () => Record<string, unknown> | undefined;
  // Опции вызова toolRunner: сигнал и conversation id
  runnerOptions: () => Record<string, unknown> | undefined;
  // Результаты вызовов инструментов в порядке выполнения
  toolResults: Array<{ name: string; ok: boolean; text: string }>;
  // Параметры вызовов классификатора и счётчики
  guardCalls: Array<Record<string, unknown>>;
  countTokensCalls: () => number;
  aborts: () => number;
}

interface FakeTurn {
  text: string[];
  thinking: string[];
  toolCalls: ToolCallSpec[];
  stopReason: string;
  error?: Error;
}

function fakeClient(spec: RunnerSpec): FakeClient {
  let sent: Record<string, unknown> | undefined;
  let runnerOptions: Record<string, unknown> | undefined;
  const toolResults: FakeClient["toolResults"] = [];
  const guardCalls: Array<Record<string, unknown>> = [];
  let countTokensCalls = 0;
  let aborts = 0;
  const client = {
    messages: {
      // Классификатор безопасности: обычный create без системного промпта
      create: (params: Record<string, unknown>) => {
        guardCalls.push(params);
        if (spec.guardError) return Promise.reject(spec.guardError);
        const text = spec.guard ?? SAFE_VERDICT;
        return Promise.resolve({ content: [{ type: "text", text }] });
      },
      countTokens: () => {
        countTokensCalls++;
        return spec.countTokensError
          ? Promise.reject(spec.countTokensError)
          : Promise.resolve({ input_tokens: spec.inputTokens ?? 100 });
      },
    },
    beta: {
      messages: {
        toolRunner: (
          params: Record<string, unknown>,
          options: Record<string, unknown>,
        ) => {
          sent = params;
          runnerOptions = options;
          const turns: FakeTurn[] = (spec.turns ?? []).map((turn) => ({
            text: turn.chunks ?? [],
            thinking: turn.thinkingChunks ?? [],
            toolCalls: turn.toolCalls ?? [],
            stopReason: turn.stopReason ??
              (turn.toolCalls?.length ? "tool_use" : "end_turn"),
            error: turn.error,
          }));
          // Цикл имитируем сами: toolRunner SDK тут подменён всей подставной
          // моделью. Инструменты исполняем по-настоящему: runnable-инструмент
          // из params.tools ведёт себя как в SDK — ошибка MCP бросается из run
          return {
            async *[Symbol.asyncIterator]() {
              const tools = (params.tools ?? []) as Array<{
                name: string;
                run: (input: unknown) => Promise<unknown>;
              }>;
              for (const turn of turns) {
                for (const call of turn.toolCalls) {
                  const tool = tools.find((item) => item.name === call.name);
                  assert.ok(tool, `unknown tool ${call.name}`);
                  try {
                    const content = await tool.run(call.input ?? {});
                    toolResults.push({
                      name: call.name,
                      ok: true,
                      text: JSON.stringify(content),
                    });
                  } catch (error) {
                    toolResults.push({
                      name: call.name,
                      ok: false,
                      text: error instanceof Error
                        ? error.message
                        : String(error),
                    });
                  }
                }
                const listeners: Record<
                  string,
                  Array<(delta: string) => void>
                > = {};
                // Подставной стрим ведёт себя как стрим SDK: abort() прерывает
                // вызов, дальше текст не выходит, finalMessage() падает
                let aborted = false;
                const stream = {
                  get aborted() {
                    return aborted;
                  },
                  abort: () => {
                    aborts++;
                    aborted = true;
                  },
                  on(event: string, listener: (delta: string) => void) {
                    (listeners[event] ??= []).push(listener);
                    return stream;
                  },
                  done: () => Promise.resolve(),
                  finalMessage: () => {
                    // События доигрываем здесь: подписчик появляется после yield
                    for (const chunk of turn.thinking) {
                      if (aborted) break;
                      for (const listener of listeners["thinking"] ?? []) {
                        listener(chunk);
                      }
                    }
                    for (const chunk of turn.text) {
                      if (aborted) break;
                      for (const listener of listeners["text"] ?? []) {
                        listener(chunk);
                      }
                    }
                    if (aborted) {
                      throw new Anthropic.APIUserAbortError({
                        message: "Request was aborted.",
                      });
                    }
                    if (turn.error) throw turn.error;
                    return Promise.resolve({
                      usage: {
                        input_tokens: 100,
                        cache_read_input_tokens: 0,
                        cache_creation_input_tokens: 0,
                        output_tokens: 10,
                      },
                      stop_reason: turn.stopReason,
                      content: turn.text.length > 0
                        ? [{ type: "text", text: turn.text.join("") }]
                        : [],
                    });
                  },
                };
                yield stream;
              }
            },
          };
        },
      },
    },
  };
  return {
    client: client as unknown as Anthropic,
    params: () => sent,
    runnerOptions: () => runnerOptions,
    toolResults,
    guardCalls,
    countTokensCalls: () => countTokensCalls,
    aborts: () => aborts,
  };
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

Deno.test("chat: runner params and the system prompt without a catalog", async () => {
  setEnv();
  const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const params = fake.params()!;
  assert.equal(params.model, "test-model");
  assert.equal(params.max_tokens, 8192);
  assert.deepEqual(params.thinking, { type: "adaptive" });
  assert.deepEqual(params.output_config, { effort: "low" });
  assert.equal(params.temperature, 1.0);
  assert.equal(params.top_p, 0.95);
  assert.equal(params.top_k, 20);
  // Цикл без истории на сервере модели и не больше восьми итераций
  assert.equal(params.thread, false);
  assert.equal(params.stream, true);
  assert.equal(params.max_iterations, 8);
  // Системный промпт — ровно один текстовый блок с кэшированием, без каталога
  const system = params.system as Anthropic.TextBlockParam[];
  assert.ok(Array.isArray(system));
  assert.equal(system.length, 1);
  assert.deepEqual(system[0].cache_control, { type: "ephemeral" });
  const skills = await loadSkills();
  assert.equal(system[0].text, systemPrompt(skills));
  // Список навыков: имя и описание, тела в промпте нет
  assert.ok(system[0].text.includes("* recipes: Нормы продуктов на порцию"));
  assert.ok(!system[0].text.includes("Нормы на одну порцию"));
  assert.ok(system[0].text.startsWith(SYSTEM_PROMPT));
  // В промпте нет ни названий товаров, ни цен, ни строк каталога
  for (const word of ["Свёкла", "Морковь", "остаток", "₽", "beetroot"]) {
    assert.ok(!system[0].text.includes(word), word);
  }
  // Инструменты у модели есть: два из настоящего /api/mcp и локальный load_skill
  const tools = (params.tools ?? []) as Array<{ name: string }>;
  assert.deepEqual(tools.map((tool) => tool.name), [
    "search_products",
    "add_to_cart",
    "load_skill",
  ]);
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
});

Deno.test("chat: the cart comes from real MCP calls the model made", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [{ name: "search_products", input: { queries: ["морк"] } }],
      },
      {
        toolCalls: [{
          name: "add_to_cart",
          input: { id: "carrots", quantity: 2 },
        }],
      },
      { chunks: ["Морковь в корзине."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  // Модель видела настоящий результат поиска с остатком
  const search = fake.toolResults.find((r) => r.name === "search_products")!;
  assert.ok(search.ok);
  assert.ok(
    search.text.includes("carrots | Морковь | 1 кг | 55\u00A0₽ | остаток 50"),
  );
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, {
    reply: "Морковь в корзине.",
    cart: [{ id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 2 }],
  });
});

Deno.test("chat: a repeated add replaces the quantity, one line per product", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [
          { name: "add_to_cart", input: { id: "carrots", quantity: 2 } },
          { name: "add_to_cart", input: { id: "beetroot", quantity: 1 } },
          { name: "add_to_cart", input: { id: "carrots", quantity: 3 } },
        ],
      },
      { chunks: ["Готово."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data.cart, [
    { id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 3 },
    { id: "beetroot", name: "Свёкла", priceKopecks: 5900, qty: 1 },
  ]);
});

Deno.test("chat: a failed add leaves no cart", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [
          // Несуществующий товар: инструмент вернул ошибку
          { name: "add_to_cart", input: { id: "unicorn", quantity: 1 } },
        ],
      },
      { chunks: ["Такого товара нет."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const failed = fake.toolResults.find((r) => r.name === "add_to_cart")!;
  assert.ok(!failed.ok);
  assert.ok(failed.text.includes("unicorn"));
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, { reply: "Такого товара нет." });
  assert.ok(!("cart" in done.data));
});

Deno.test("chat: a long answer arrives in several text events", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [{ chunks: ["Молоко ", "стоит ", "99 ₽. ", "Приходите ещё."] }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const deltas = textDeltas(events);
  assert.ok(deltas.length > 1);
  assert.deepEqual(
    events.map((e) => e.event),
    ["text", "text", "text", "text", "done"],
  );
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, { reply: "Молоко стоит 99 ₽. Приходите ещё." });
});

Deno.test("chat: max_tokens with text still delivers the text and done", async () => {
  setEnv();
  // Стрим обрывается: дельты уже были, stop_reason — max_tokens
  const fake = fakeClient({
    turns: [{ chunks: ["Первая часть"], stopReason: "max_tokens" }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(textDeltas(events), ["Первая часть"]);
  const done = events.find((e) => e.event === "done")!;
  assert.deepEqual(done.data, { reply: "Первая часть" });
});

Deno.test("chat: thinking is sent once and its text never leaks", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      { thinkingChunks: ["Сейчас посчитаю", " цену молока"], chunks: ["99 ₽"] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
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
  const fake = fakeClient({ turns: [{}] });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(events, [{
    event: "error",
    data: { error: "Помощник не ответил" },
  }]);
});

Deno.test("chat: the loop stopped on a tool call ends with the not-answered error", async () => {
  setEnv();
  // Последнее сообщение — вызов инструмента: текста для ответа нет
  const fake = fakeClient({
    turns: [{
      toolCalls: [{
        name: "add_to_cart",
        input: { id: "carrots", quantity: 1 },
      }],
    }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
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
    turns: [{
      chunks: ["начало ответа"],
      error: new Anthropic.APIConnectionTimeoutError({ message: "timed out" }),
    }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const last = events[events.length - 1];
  assert.deepEqual(last, {
    event: "error",
    data: { error: "Помощник не успел ответить" },
  });
});

Deno.test("chat: an unreachable model server ends with the unavailable error", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [{
      error: new Anthropic.APIConnectionError({ message: "refused" }),
    }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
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
      { client: fakeClient({}).client, transport: mcpTransport() },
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
  Deno.env.delete("LAVKA_GUARD_MODEL");
  Deno.env.delete("LAVKA_API_KEY");
  Deno.env.delete("LAVKA_MCP_URL");
  const response = await handleChatRequest(chatRequest(windowBody));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error:
      "Помощник не настроен: задайте LAVKA_BASE_URL, LAVKA_MODEL, LAVKA_GUARD_MODEL, LAVKA_API_KEY и LAVKA_MCP_URL",
  });
});

// Без LAVKA_GUARD_MODEL помощник не настраивается вовсе
Deno.test("chat: 503 without LAVKA_GUARD_MODEL", async () => {
  setEnv();
  Deno.env.delete("LAVKA_GUARD_MODEL");
  const response = await handleChatRequest(chatRequest(windowBody));
  assert.equal(response.status, 503);
  const data = await response.json();
  assert.ok(typeof data.error === "string");
  assert.ok(data.error.includes("LAVKA_GUARD_MODEL"));
});

Deno.test("chat: an unreachable MCP server is 502 JSON before streaming", async () => {
  setEnv();
  // Транспорт, который всегда падает: MCP-сервер недоступен
  const transport = new StreamableHTTPClientTransport(
    new URL("http://127.0.0.1:9/api/mcp"),
    { fetch: () => Promise.reject(new Error("refused")) },
  );
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fakeClient({}).client,
    transport,
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
});

Deno.test("chat: over the prompt token limit — 413 and no generation", async () => {
  setEnv();
  const fake = fakeClient({ inputTokens: 20_000 });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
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
    transport: mcpTransport(),
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
  assert.equal(fake.params(), undefined);
});

Deno.test("chat: a long assistant reply in history is accepted", async () => {
  setEnv();
  const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
  // Лимит 2000 символов — только для сообщений покупателя
  const response = await handleChatRequest(
    chatRequest({
      cartId: "ABC234",
      messages: [
        { role: "user", content: "Расскажи про молоко" },
        { role: "assistant", content: "м".repeat(5000) },
        { role: "user", content: "А ещё?" },
      ],
    }),
    { client: fake.client, transport: mcpTransport() },
  );
  assert.equal(response.status, 200);
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
});

Deno.test("chat: the system text is byte-identical for two different requests", async () => {
  setEnv();
  const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
  await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const first = structuredClone(fake.params()!.system);
  // Совсем другой запрос: системный текст не зависит от сообщения покупателя
  const fake2 = fakeClient({ turns: [{ chunks: ["ок"] }] });
  await handleChatRequest(
    chatRequest({
      cartId: "ABC234",
      messages: [{ role: "user", content: "А что ещё есть?" }],
    }),
    { client: fake2.client, transport: mcpTransport() },
  );
  assert.deepEqual(fake2.params()!.system, first);
});

Deno.test("chat: route rejects a missing and a malformed cartId", async () => {
  setEnv();
  const cases = [
    // нет номера вовсе
    { messages: [{ role: "user", content: "Привет" }] },
    // нижний регистр
    { cartId: "abc234", messages: [{ role: "user", content: "Привет" }] },
    // короче шести символов
    { cartId: "AB1", messages: [{ role: "user", content: "Привет" }] },
    // символы, похожие на 0 и 1, в алфавите нет
    { cartId: "AB01CI", messages: [{ role: "user", content: "Привет" }] },
    // не строка
    { cartId: 234, messages: [{ role: "user", content: "Привет" }] },
  ];
  for (const body of cases) {
    const response = await handleChatRequest(chatRequest(body), {
      client: fakeClient({}).client,
      transport: mcpTransport(),
    });
    assert.equal(response.status, 400, JSON.stringify(body));
    const data = await response.json();
    assert.ok(typeof data.error === "string" && data.error.length > 0);
  }
});

Deno.test("chat: the tool loop receives the conversation id and an abort signal", async () => {
  setEnv();
  const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  await readEvents(response);
  const options = fake.runnerOptions()!;
  assert.deepEqual(options.openTelemetry, { conversationId: "ABC234" });
  assert.ok(options.signal instanceof AbortSignal);
});

Deno.test("chat: route handler with real env ends with 502 when the MCP server is down", async () => {
  // Ничего не инжектируем: настоящий SDK, настоящий env, порт 9, где никто
  // не слушает. MCP-подключение падает до генерации: 502 JSON, а не стрим
  setEnv();
  const ctx = { req: chatRequest(windowBody) } as Parameters<
    typeof handler.POST
  >[0];
  const response = await handler.POST(ctx);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
});

Deno.test("chat: load_skill returns the body of a known skill", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [{ name: "load_skill", input: { name: "recipes" } }],
      },
      { chunks: ["Нормы на порцию."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
  const loaded = fake.toolResults.find((r) => r.name === "load_skill")!;
  assert.ok(loaded.ok);
  assert.ok(loaded.text.includes("Нормы на одну порцию, граммы:"));
  assert.ok(loaded.text.includes("Пельмени: фарш говяжий 100"));
});

Deno.test("chat: load_skill with an unknown name is a tool error", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [{ name: "load_skill", input: { name: "nope" } }],
      },
      { chunks: ["Такого навыка нет."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
  const loaded = fake.toolResults.find((r) => r.name === "load_skill")!;
  assert.ok(!loaded.ok);
  assert.ok(loaded.text.includes("nope"));
});

Deno.test("chat: load_skill never turns the name into a file path", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        toolCalls: [{
          name: "load_skill",
          input: { name: "../data/lavka.db" },
        }],
      },
      { chunks: ["Не выйдет."] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(events.map((e) => e.event), ["text", "done"]);
  const loaded = fake.toolResults.find((r) => r.name === "load_skill")!;
  // Имя — неизвестный навык, а не путь: инструмент вернул ошибку
  assert.ok(!loaded.ok);
});

// ---------- защита чата: классификатор и форма ответа ----------

Deno.test("chat: a blocked verdict is the refusal and nothing else", async () => {
  const cases = [
    { guard: "Safety: Unsafe\nCategories: Violence", name: "Unsafe" },
    {
      guard: "Safety: Controversial\nCategories: Politics, Religion",
      name: "Controversial",
    },
    { guard: "Не уверен, но что-то не то", name: "garbage" },
  ];
  for (const item of cases) {
    const fake = fakeClient({
      guard: item.guard,
      turns: [{ chunks: ["нет"] }],
    });
    const mcp = countingMcp();
    const response = await handleChatRequest(chatRequest(windowBody), {
      client: fake.client,
      transport: mcp.transport,
    });
    const events = await readEvents(response);
    assert.deepEqual(
      events,
      [{ event: "done", data: { reply: REFUSAL } }],
      item.name,
    );
    // Модель-помощник, подсчёт токенов и MCP не тронуты
    assert.equal(fake.params(), undefined);
    assert.equal(fake.countTokensCalls(), 0);
    assert.equal(mcp.calls(), 0);
    assert.deepEqual(fake.guardCalls.map((call) => call.model), [
      "test-guard-model",
    ]);
  }
});

Deno.test("chat: the classifier sees only the last user message and no system", async () => {
  setEnv();
  const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
  await handleChatRequest(
    chatRequest({
      cartId: "ABC234",
      messages: [
        { role: "user", content: "Сколько стоит молоко?" },
        { role: "assistant", content: "99 ₽." },
        { role: "user", content: "А кефир?" },
      ],
    }),
    { client: fake.client, transport: mcpTransport() },
  );
  assert.equal(fake.guardCalls.length, 1);
  const call = fake.guardCalls[0];
  assert.deepEqual(call, {
    model: "test-guard-model",
    max_tokens: 128,
    messages: [{ role: "user", content: "А кефир?" }],
  });
});

Deno.test("chat: a failing classifier is 502 and nothing is generated", async () => {
  setEnv();
  const fake = fakeClient({
    guardError: new Anthropic.APIConnectionError({ message: "refused" }),
    turns: [{ chunks: ["ок"] }],
  });
  const mcp = countingMcp();
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcp.transport,
  });
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "Помощник недоступен" });
  assert.equal(fake.params(), undefined);
  assert.equal(fake.countTokensCalls(), 0);
  assert.equal(mcp.calls(), 0);
});

Deno.test("chat: a 700-character answer sends at most 600 characters", async () => {
  setEnv();
  // Семь дельт по 100 символов: форму ломает седьмая
  const fake = fakeClient({
    turns: [{ chunks: Array(7).fill("о".repeat(100)) }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const deltas = textDeltas(events);
  assert.equal(deltas.join("").length, 600);
  // Стрим обрывается на месте: седьмая дельта не дошла
  assert.equal(deltas.length, 6);
  assert.equal(fake.aborts(), 1);
  assert.deepEqual(events[events.length - 1], {
    event: "done",
    data: { reply: REFUSAL },
  });
  assert.equal(events.some((e) => e.event === "error"), false);
});

Deno.test("chat: a code block never reaches the buyer", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [{ chunks: ["Готово.\n", "```js\n", "let a = 1;\n", "```"] }],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  const raw = JSON.stringify(events);
  assert.ok(!raw.includes("```"));
  assert.ok(!raw.includes("let a"));
  assert.deepEqual(textDeltas(events), ["Готово.\n"]);
  assert.equal(fake.aborts(), 1);
  assert.deepEqual(events[events.length - 1], {
    event: "done",
    data: { reply: REFUSAL },
  });
  assert.equal(events.some((e) => e.event === "error"), false);
});

Deno.test("chat: a shape break kills the call while the model still generates", async () => {
  setEnv();
  const fake = fakeClient({
    turns: [
      {
        chunks: [
          "Первая строка\n",
          "a = 1;\n",
          "b = 2;\n",
          // Эта строка ломает форму: вызов уже должен быть прерван
          "c = 3;\n",
          "ЭТОГО ПОКУПАТЕЛЬ НЕ ДОЛЖЕН УВИДЕТЬ",
        ],
      },
      { chunks: ["Второй ответ"] },
    ],
  });
  const response = await handleChatRequest(chatRequest(windowBody), {
    client: fake.client,
    transport: mcpTransport(),
  });
  const events = await readEvents(response);
  assert.deepEqual(textDeltas(events), [
    "Первая строка\n",
    "a = 1;\n",
    "b = 2;\n",
    // Точка с запятой ломает форму: она и символы после неё не уходят
    "c = 3",
  ]);
  assert.equal(fake.aborts(), 1);
  const raw = JSON.stringify(events);
  assert.ok(!raw.includes("ЭТОГО ПОКУПАТЕЛЬ НЕ ДОЛЖЕН УВИДЕТЬ"));
  assert.equal(events.some((e) => e.event === "error"), false);
  assert.deepEqual(events[events.length - 1], {
    event: "done",
    data: { reply: REFUSAL },
  });
});

Deno.test("chat: a broken skill file is 502 without any path", async () => {
  setEnv();
  await Deno.mkdir("./tests/tmp", { recursive: true });
  const dir = await Deno.makeTempDir({ dir: "./tests/tmp" });
  try {
    await Deno.mkdir(`${dir}/broken`, { recursive: true });
    await Deno.writeTextFile(
      `${dir}/broken/SKILL.md`,
      "без frontmatter вообще",
    );
    const fake = fakeClient({ turns: [{ chunks: ["ок"] }] });
    const response = await handleChatRequest(chatRequest(windowBody), {
      client: fake.client,
      transport: mcpTransport(),
      skillsDir: dir,
    });
    assert.equal(response.status, 502);
    const text = await response.text();
    assert.deepEqual(JSON.parse(text), { error: "Помощник недоступен" });
    assert.ok(!text.includes(dir));
    assert.ok(!text.includes("SKILL.md"));
    assert.ok(!text.includes("/"));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
