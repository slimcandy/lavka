import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { define } from "../../utils.ts";
import { chatDeps } from "../../lib/chat.ts";
import { createCatalogServer } from "../../lib/mcp-server.ts";

// One server instance per request; legacy "reject" accepts only revision 2026-07-28
export const mcp = createMcpHandler(
  () => createCatalogServer(() => chatDeps.loadProducts()),
  { legacy: "reject" },
);

export const handler = define.handlers({
  POST: (ctx) =>
    // Only requests addressed to this machine: protects from DNS rebinding
    hostHeaderValidationResponse(ctx.req, localhostAllowedHostnames()) ??
      originValidationResponse(ctx.req, localhostAllowedOrigins()) ??
      mcp.fetch(ctx.req),
});
