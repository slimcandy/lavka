import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chatDeps } from "../lib/chat.ts";
import { handler } from "../routes/api/chat.ts";
import { mcp } from "../routes/api/mcp.ts";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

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
    // The body is read here, while the fakes are still in place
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

describe("chat API with MCP", () => {
  it("add_to_cart then text → done with reply and cart", async () => {
    const res = await callChat(fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 1 },
        }],
      },
      { text: "Положил свёклу." },
    ]));
    assert.strictEqual(res.status, 200);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    const data = doneEvent!.data as {
      reply: string;
      cart: {
        productId: string;
        name: string;
        priceKopecks: number;
        quantity: number;
      }[];
    };
    assert.strictEqual(data.reply, "Положил свёклу.");
    assert.strictEqual(data.cart.length, 1);
    assert.strictEqual(data.cart[0].name, "Свёкла");
    assert.strictEqual(data.cart[0].priceKopecks, 5900);
  });

  it("single text turn → done without cart key", async () => {
    const res = await callChat(fakeClient([
      { text: "Привет!" },
    ]));
    assert.strictEqual(res.status, 200);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    const data = doneEvent!.data as { reply: string };
    assert.strictEqual(data.reply, "Привет!");
    assert.strictEqual("cart" in data, false);
  });

  it("add_to_cart twice (1 then 3) → one item with quantity 3", async () => {
    const res = await callChat(fakeClient([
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
    ]));
    assert.strictEqual(res.status, 200);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    const data = doneEvent!.data as { cart: { quantity: number }[] };
    assert.strictEqual(data.cart.length, 1);
    assert.strictEqual(data.cart[0].quantity, 3);
  });

  it("add_to_cart with unknown id → done without cart", async () => {
    const res = await callChat(fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "kohlrabi", quantity: 1 },
        }],
      },
      { text: "Готово." },
    ]));
    assert.strictEqual(res.status, 200);
    const doneEvent = res.events.find((e) => e.event === "done");
    assert.ok(doneEvent);
    const data = doneEvent!.data as { cart?: unknown };
    assert.strictEqual("cart" in data, false);
  });

  it("turn with only calls and no text → error 'Помощник не ответил'", async () => {
    const res = await callChat(fakeClient([
      {
        calls: [{
          name: "add_to_cart",
          input: { id: "beetroot", quantity: 1 },
        }],
      },
    ]));
    assert.strictEqual(res.status, 200);
    const errorEvent = res.events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не ответил",
    );
  });

  it("toolRunner params: thread false, three tools, system text checks", async () => {
    const seen: Record<string, unknown>[] = [];
    const res = await callChat(fakeClient([{ text: "Ответ." }], seen));
    assert.strictEqual(res.status, 200);
    // The seen is populated by the fakeClient, check its last entry
    const lastSeen = seen[seen.length - 1] as Record<string, unknown>;
    assert.strictEqual(lastSeen.thread, false);
    assert.strictEqual((lastSeen.tools as FakeTool[]).length, 3);
    assert.ok(
      (lastSeen.tools as FakeTool[]).some(
        (t: FakeTool) => t.name === "search_products",
      ),
    );
    assert.ok(
      (lastSeen.tools as FakeTool[]).some(
        (t: FakeTool) => t.name === "add_to_cart",
      ),
    );
    assert.ok(
      (lastSeen.tools as FakeTool[]).some(
        (t: FakeTool) => t.name === "load_skill",
      ),
    );
    const systemText = (lastSeen.system as { text: string }[])[0].text;
    assert.ok(systemText.includes("search_products"));
    assert.ok(systemText.includes("без звёздочек, решёток и списков."));
    assert.ok(systemText.includes("* recipes:"));
    assert.ok(!systemText.includes("Свёкла"));
    assert.ok(!systemText.includes("Нормы на одну порцию"));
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

  it("503: missing LAVKA_MCP_URL", async () => {
    const res = await callChat(fakeClient([]), {
      env: { LAVKA_MCP_URL: undefined },
    });
    assert.strictEqual(res.status, 503);
  });

  it("413: too many tokens", async () => {
    const seen: Record<string, unknown>[] = [];
    const res = await callChat(
      fakeClient([], seen, () => Promise.resolve({ input_tokens: 20_000 })),
    );
    assert.strictEqual(res.status, 413);
    assert.strictEqual(seen.length, 0);
  });

  it("502 from countTokens", async () => {
    const res = await callChat(
      fakeClient([], [], () => Promise.reject(new Error("fail"))),
    );
    assert.strictEqual(res.status, 502);
  });

  it("502 from MCP", async () => {
    const res = await callChat(fakeClient([]), {
      connectMcp: () => Promise.reject(new Error("no server")),
    });
    assert.strictEqual(res.status, 502);
  });

  it("timeout: error event is 'Помощник не успел ответить'", async () => {
    const res = await callChat(fakeClient([{ fail: "timeout" }]));
    assert.strictEqual(res.status, 200);
    const errorEvent = res.events.find((e) => e.event === "error");
    assert.ok(errorEvent);
    assert.strictEqual(
      (errorEvent!.data as { error: string }).error,
      "Помощник не успел ответить",
    );
  });
});
