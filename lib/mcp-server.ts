import { McpServer } from "@modelcontextprotocol/server";
import type { Product } from "./catalog.ts";
import {
  ADD_DESCRIPTION,
  AddArgs,
  pickItem,
  SEARCH_DESCRIPTION,
  SearchArgs,
  searchText,
} from "./tools.ts";

export function createCatalogServer(loadProducts: () => Product[]): McpServer {
  const server = new McpServer({ name: "lavka-catalog", version: "1.0.0" });

  server.registerTool(
    "search_products",
    {
      description: SEARCH_DESCRIPTION,
      inputSchema: SearchArgs,
    },
    (args) => ({
      content: [{ type: "text", text: searchText(loadProducts(), args) }],
    }),
  );

  server.registerTool(
    "add_to_cart",
    {
      description: ADD_DESCRIPTION,
      inputSchema: AddArgs,
    },
    (args) => ({
      content: [{
        type: "text",
        text: JSON.stringify(pickItem(loadProducts(), args)),
      }],
    }),
  );

  return server;
}
