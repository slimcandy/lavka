import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { chatDeps } from "../lib/chat.ts";
import { handler } from "../routes/api/chat.ts";
import { mcp } from "../routes/api/mcp.ts";

type Turn = {
  text?: string;
  calls?: { name: string; input: unknown }[];
  fail?: string;
};
type FakeTool = {
  name: string;
  run: (args: unknown) => unknown;
};

function fakeClient(
  turns: Turn[],
  seen: Record<string, unknown>[] = [],
  countTokens = () => Promise.resolve({ input_tokens: 100 }),
) {
  return {
    messages: { countTokens },
    beta: {
      messages: {
        toolRunner: (params: { tools: FakeTool[] }) => {
          seen.push(params);
          return (async function* () {
            for (const turn of turns) {
              const handlers: Record<string, (piece: string) => void> = {};
              yield {
                on(event: string, handler: (piece: string) => void) {
                  handlers[event] = handler;
                  return this;
                },
                async finalMessage() {
                  if (turn.fail) throw new Error(turn.fail);
                  handlers.thinking?.("…");
                  if (turn.text) handlers.text?.(turn.text);
                  for (const call of turn.calls ?? []) {
                    const tool = params.tools.find((t) =>
                      t.name === call.name
                    )!;
                    // The real runner turns a thrown error into a tool_result and goes on
                    await Promise.resolve(tool.run(call.input)).catch(() => {});
                  }
                  return {
                    content: turn.text
                      ? [{ type: "text", text: turn.text }]
                      : [],
                    stop_reason: turn.calls ? "tool_use" : "end_turn",
                    usage: { input_tokens: 0, output_tokens: 10 },
                  };
                },
              };
            }
          })();
        },
      },
    },
  } as never;
}

const PRODUCTS = [
  {
    id: "beetroot",
    name: "Свёкла",
    unit: "1 кг",
    priceKopecks: 5900,
    stock: 40,
  },
];

async function callChat(
  client: never,
  options: {
    body?: unknown;
    env?: Record<string, string | undefined>;
    connectMcp?: typeof chatDeps.connectMcp;
  } = {},
) {
  const env: Record<string, string | undefined> = {
    LAVKA_BASE_URL: "http://127.0.0.1:1",
    LAVKA_MODEL: "test-model",
    LAVKA_API_KEY: "test-key",
    LAVKA_MCP_URL: "http://localhost/api/mcp",
    ...options.env,
  };
  const savedDeps = { ...chatDeps };
  const savedEnv = Object.keys(env).map((key) =>
    [key, Deno.env.get(key)] as const
  );
  const setEnv = (key: string, value: string | undefined) =>
    value === undefined ? Deno.env.delete(key) : Deno.env.set(key, value);
  try {
    for (const [key, value] of Object.entries(env)) setEnv(key, value);
    chatDeps.createClient = () => client;
    chatDeps.loadProducts = () => PRODUCTS;
    chatDeps.connectMcp = options.connectMcp ?? (async () => {
      const mcpClient = new Client(
        { name: "test", version: "1.0.0" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      await mcpClient.connect(
        new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
          fetch: (url, init) => mcp.fetch(new Request(url, init)),
        }),
      );
      return mcpClient;
    });
    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        options.body ?? { messages: [{ role: "user", content: "Тест" }] },
      ),
    });
    const post = handler.POST as (ctx: unknown) => Promise<Response>;
    const res = await post({ req });
    const text = await res.text();
    const isStream = res.headers.get("Content-Type") === "text/event-stream";
    const events = isStream
      ? text.split("\n\n").filter(Boolean).map((part) => {
        const [event, data] = part.split("\n");
        return {
          event: event.slice("event: ".length),
          data: JSON.parse(data.slice("data: ".length)),
        };
      })
      : [];
    return {
      status: res.status,
      events,
      json: isStream ? undefined : JSON.parse(text),
    };
  } finally {
    Object.assign(chatDeps, savedDeps);
    for (const [key, value] of savedEnv) setEnv(key, value);
  }
}

describe("chat API", () => {
  it("add_to_cart then text → done with reply and cart", async () => {
    const client = fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 1 },
        }],
      },
      { text: "Положил свёклу." },
    ]);
    const res = await callChat(client);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    assert.strictEqual(
      (doneEvent!.data as { reply: string }).reply,
      "Положил свёклу.",
    );
    const cartItems =
      (doneEvent!.data as { cart: { name: string; priceKopecks: number }[] })
        .cart;
    assert.strictEqual(cartItems.length, 1);
    assert.strictEqual(cartItems[0].name, "Свёкла");
    assert.strictEqual(cartItems[0].priceKopecks, 5900);
  });

  it("single text turn → done without cart key", async () => {
    const client = fakeClient([{ text: "Ответ." }]);
    const res = await callChat(client);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    assert.strictEqual((doneEvent!.data as { reply: string }).reply, "Ответ.");
    assert.strictEqual("cart" in (doneEvent!.data as object), false);
  });

  it("add_to_cart twice → one item with last quantity", async () => {
    const client = fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 1 },
        }],
      },
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 3 },
        }],
      },
      { text: "Готово." },
    ]);
    const res = await callChat(client);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    const cartItems = (doneEvent!.data as { cart: unknown[] }).cart;
    assert.strictEqual(cartItems.length, 1);
    assert.strictEqual((cartItems[0] as { quantity: number }).quantity, 3);
  });

  it("only calls, no text → error", async () => {
    const client = fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 1 },
        }],
      },
    ]);
    const res = await callChat(client);
    const errorEvent = res.events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не ответил",
    );
  });

  it("toolRunner params: thread false, three tools, system contains * recipes: and без звёздочек, system not contains Нормы", async () => {
    const seen: Record<string, unknown>[] = [];
    const client = fakeClient([{ text: "Ответ." }], seen);
    await callChat(client);
    const params = seen[0] as Record<string, unknown>;
    assert.strictEqual(params.thread, false);
    assert.strictEqual((params.tools as unknown[]).length, 3);
    const toolNames = (params.tools as { name: string }[]).map((t) => t.name);
    assert.ok(toolNames.includes("search_products"));
    assert.ok(toolNames.includes("add_to_cart"));
    assert.ok(toolNames.includes("load_skill"));
    const sysText = (params.system as { text: string }[])[0].text;
    assert.ok(sysText.includes("* recipes:"));
    assert.ok(sysText.includes("без звёздочек, решёток и списков."));
    assert.ok(!sysText.includes("Нормы на одну порцию"));
  });

  it("400: empty messages", async () => {
    const res = await callChat(fakeClient([]), { body: { messages: [] } });
    assert.strictEqual(res.status, 400);
  });

  it("503: missing LAVKA_MODEL", async () => {
    const res = await callChat(fakeClient([]), {
      env: { LAVKA_MODEL: undefined },
    });
    assert.strictEqual(res.status, 503);
  });

  it("413: too many tokens", async () => {
    const seen: Record<string, unknown>[] = [];
    const client = fakeClient(
      [],
      seen,
      () => Promise.resolve({ input_tokens: 20_000 }),
    );
    const res = await callChat(client);
    assert.strictEqual(res.status, 413);
    assert.strictEqual(seen.length, 0);
  });

  it("502: countTokens rejects", async () => {
    const client = fakeClient([], [], () => Promise.reject(new Error("fail")));
    const res = await callChat(client);
    assert.strictEqual(res.status, 502);
  });

  it("timeout: fail with timeout message", async () => {
    const client = fakeClient([{ fail: "timeout" }]);
    const res = await callChat(client);
    const errorEvent = res.events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не успел ответить",
    );
  });

  it("502: connectMcp rejects", async () => {
    const res = await callChat(fakeClient([]), {
      connectMcp: () => Promise.reject(new Error("no server")),
    });
    assert.strictEqual(res.status, 502);
  });

  it("add_to_cart with invalid id → done without cart", async () => {
    const client = fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "kohlrabi", quantity: 1 },
        }],
      },
      { text: "Не нашёл такой товар." },
    ]);
    const res = await callChat(client);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    assert.strictEqual("cart" in (doneEvent!.data as object), false);
  });
});
