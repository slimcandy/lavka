import { define } from "../../utils.ts";
import { mcpFetch } from "../../lib/mcp.ts";

export const handler = define.handlers({
  POST(ctx) {
    return mcpFetch(ctx.req);
  },
});
