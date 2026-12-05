import assert from "node:assert/strict";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import {
  ADD_TO_CART_DESCRIPTION,
  formatSearchLine,
  mcpFetch,
  NOT_FOUND_MESSAGE,
  SEARCH_DESCRIPTION,
} from "../lib/mcp.ts";
import type { Product } from "../lib/db.ts";

// Настоящий MCP-клиент говорит с настоящим обработчиком /api/mcp:
// транспорт ходит не в сеть, а прямо в mcpFetch. Host header дописываем:
// клиентский fetch не несёт его, а обработчик его проверяет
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

async function mcpClient(): Promise<Client> {
  const client = new Client(
    { name: "test", version: "0.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(mcpTransport());
  return client;
}

// Один клиент на несколько вызовов: соединение одно
async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = await mcpClient();
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

Deno.test("mcp: listTools returns exactly the two tools with their descriptions", async () => {
  await withClient(async (client) => {
    const listed = await client.listTools();
    assert.deepEqual(listed.tools.map((tool) => tool.name), [
      "search_products",
      "add_to_cart",
    ]);
    assert.equal(listed.tools[0].description, SEARCH_DESCRIPTION);
    assert.equal(listed.tools[1].description, ADD_TO_CART_DESCRIPTION);
  });
});

Deno.test("mcp: search matches by lowercase substring, ё and е are different", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "search_products",
      arguments: { queries: ["свёкл"] },
    });
    assert.ok(!result.isError);
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.ok(
      text.startsWith("beetroot | Свёкла | 1 кг | 59\u00A0₽ | остаток "),
    );
    // Без ё не ищем: нормализации только нижний регистр
    const other = await client.callTool({
      name: "search_products",
      arguments: { queries: ["свекл"] },
    });
    const otherText = (other.content[0] as { type: "text"; text: string }).text;
    assert.equal(otherText, NOT_FOUND_MESSAGE);
  });
});

Deno.test("mcp: search takes any of up to ten queries", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "search_products",
      arguments: { queries: ["лук", "морк", "чеснок"] },
    });
    const text = (result.content[0] as { type: "text"; text: string }).text;
    const ids = text.split("\n").map((line) => line.split(" | ")[0]);
    assert.ok(ids.includes("carrots"));
    assert.ok(ids.includes("onions"));
    assert.ok(ids.includes("garlic"));
  });
});

Deno.test("mcp: search never returns more than twenty lines", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "search_products",
      arguments: { queries: ["о", "а", "е", "и"] },
    });
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.notEqual(text, NOT_FOUND_MESSAGE);
    assert.ok(text.split("\n").length <= 20);
  });
});

Deno.test("mcp: search without a match says so verbatim", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "search_products",
      arguments: { queries: ["носок"] },
    });
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.equal(text, NOT_FOUND_MESSAGE);
  });
});

Deno.test("mcp: search rejects empty query lists and empty queries", async () => {
  await withClient(async (client) => {
    for (const queries of [[], [""], ["а", ""]]) {
      const result = await client.callTool({
        name: "search_products",
        arguments: { queries },
      });
      assert.ok(result.isError, JSON.stringify(queries));
    }
  });
});

Deno.test("mcp: add_to_cart returns the catalog item as JSON", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "add_to_cart",
      arguments: { id: "carrots", quantity: 2 },
    });
    assert.ok(!result.isError);
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.deepEqual(JSON.parse(text), {
      id: "carrots",
      name: "Морковь",
      priceKopecks: 5500,
      qty: 2,
    });
  });
});

Deno.test("mcp: add_to_cart of an unknown id is an error naming the id", async () => {
  await withClient(async (client) => {
    const result = await client.callTool({
      name: "add_to_cart",
      arguments: { id: "unicorn", quantity: 1 },
    });
    assert.ok(result.isError);
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.ok(text.includes("unicorn"));
  });
});

Deno.test("mcp: add_to_cart above stock is an error naming the id", async () => {
  await withClient(async (client) => {
    // У моркови остаток 50
    const result = await client.callTool({
      name: "add_to_cart",
      arguments: { id: "carrots", quantity: 500 },
    });
    assert.ok(result.isError);
    const text = (result.content[0] as { type: "text"; text: string }).text;
    assert.ok(text.includes("carrots"));
    assert.ok(text.includes("50"));
  });
});

Deno.test("mcp: add_to_cart quantity must be a positive integer", async () => {
  await withClient(async (client) => {
    for (const quantity of [0, -1, 1.5, "2"]) {
      const result = await client.callTool({
        name: "add_to_cart",
        arguments: { id: "carrots", quantity },
      });
      assert.ok(result.isError, String(quantity));
    }
  });
});

Deno.test("mcp: formatSearchLine joins id, name, unit, price and stock", () => {
  const product = {
    id: "beetroot",
    name: "Свёкла",
    category: "vegetables",
    unit: "1 кг",
    price_kopecks: 5900,
    stock: 40,
    image: "x",
    image_author: "x",
    image_license: "x",
    image_source: "x",
  } satisfies Product;
  assert.equal(
    formatSearchLine(product),
    "beetroot | Свёкла | 1 кг | 59\u00A0₽ | остаток 40",
  );
});

Deno.test("mcp: a foreign Host gets 403", async () => {
  const response = await mcpFetch(
    new Request("http://evil.example.com/api/mcp", { method: "POST" }),
  );
  assert.equal(response.status, 403);
});

Deno.test("mcp: a foreign Origin gets 403", async () => {
  const response = await mcpFetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { origin: "http://evil.example.com" },
    }),
  );
  assert.equal(response.status, 403);
});

Deno.test("mcp: the 2025-era handshake is rejected, only 2026-07-28 is served", async () => {
  // Запрос без modern-конверта относится к Era 2025 и получает отказ
  const response = await mcpFetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "old", version: "0" },
        },
      }),
    }),
  );
  const body = await response.json();
  assert.ok(response.status >= 400, String(response.status));
  assert.ok(
    JSON.stringify(body).includes("2026-07-28"),
    JSON.stringify(body),
  );
});
