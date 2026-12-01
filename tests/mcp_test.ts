import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { mcp } from "../routes/api/mcp.ts";
import { chatDeps } from "../lib/chat.ts";

async function connect(): Promise<Client> {
  const client = new Client(
    { name: "test", version: "1.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
      fetch: (url, init) => mcp.fetch(new Request(url, init)),
    }),
  );
  return client;
}

const PRODUCTS = [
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
    unit: "1 шт",
    priceKopecks: 3500,
    stock: 25,
  },
];

describe("MCP server", () => {
  it("listTools returns search_products and add_to_cart with object schemas", async () => {
    const client = await connect();
    try {
      const result = await client.listTools();
      const tools = result.tools;
      assert.strictEqual(tools.length, 2);
      const names = tools.map((t) => t.name).sort();
      assert.deepStrictEqual(names, ["add_to_cart", "search_products"]);
      for (const tool of tools) {
        assert.strictEqual(tool.inputSchema.type, "object");
      }
    } finally {
      await client.close();
    }
  });

  it("search_products with queries [свёкл] returns text containing Свёкла", async () => {
    const client = await connect();
    try {
      const savedLoad = chatDeps.loadProducts;
      chatDeps.loadProducts = () => PRODUCTS;
      try {
        const result = await client.callTool({
          name: "search_products",
          arguments: { queries: ["свёкл"] },
        });
        assert.notStrictEqual(result.isError, true);
        const [block] = result.content;
        assert.strictEqual(block.type, "text");
        assert.ok((block as { text: string }).text.includes("Свёкла"));
      } finally {
        chatDeps.loadProducts = savedLoad;
      }
    } finally {
      await client.close();
    }
  });

  it("add_to_cart with valid id returns JSON with productId and quantity", async () => {
    const client = await connect();
    try {
      const savedLoad = chatDeps.loadProducts;
      chatDeps.loadProducts = () => PRODUCTS;
      try {
        const result = await client.callTool({
          name: "add_to_cart",
          arguments: { id: "beetroot", quantity: 2 },
        });
        assert.notStrictEqual(result.isError, true);
        const [block] = result.content;
        assert.strictEqual(block.type, "text");
        const item = JSON.parse((block as { text: string }).text);
        assert.strictEqual(item.productId, "beetroot");
        assert.strictEqual(item.quantity, 2);
      } finally {
        chatDeps.loadProducts = savedLoad;
      }
    } finally {
      await client.close();
    }
  });

  it("add_to_cart with id kohlrabi returns isError true", async () => {
    const client = await connect();
    try {
      const savedLoad = chatDeps.loadProducts;
      chatDeps.loadProducts = () => PRODUCTS;
      try {
        const result = await client.callTool({
          name: "add_to_cart",
          arguments: { id: "kohlrabi", quantity: 1 },
        });
        assert.strictEqual(result.isError, true);
      } finally {
        chatDeps.loadProducts = savedLoad;
      }
    } finally {
      await client.close();
    }
  });

  it("add_to_cart with quantity above stock returns isError true", async () => {
    const client = await connect();
    try {
      const savedLoad = chatDeps.loadProducts;
      chatDeps.loadProducts = () => PRODUCTS;
      try {
        const result = await client.callTool({
          name: "add_to_cart",
          arguments: { id: "beetroot", quantity: 100 },
        });
        assert.strictEqual(result.isError, true);
      } finally {
        chatDeps.loadProducts = savedLoad;
      }
    } finally {
      await client.close();
    }
  });

  it("add_to_cart with quantity 0 returns isError true", async () => {
    const client = await connect();
    try {
      const savedLoad = chatDeps.loadProducts;
      chatDeps.loadProducts = () => PRODUCTS;
      try {
        const result = await client.callTool({
          name: "add_to_cart",
          arguments: { id: "beetroot", quantity: 0 },
        });
        assert.strictEqual(result.isError, true);
      } finally {
        chatDeps.loadProducts = savedLoad;
      }
    } finally {
      await client.close();
    }
  });

  it("route: host evil.example gives status 403", async () => {
    const { handler } = await import("../routes/api/mcp.ts");
    const req = new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        host: "evil.example",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2026-07-28",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }),
    });
    const post = handler.POST as (ctx: unknown) => Promise<Response>;
    const res = await post({ req });
    assert.strictEqual(res.status, 403);
  });
});
