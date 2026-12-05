import { define } from "../../utils.ts";
import { handleChatRequest } from "../../lib/chat.ts";

export const handler = define.handlers({
  POST(ctx) {
    return handleChatRequest(ctx.req);
  },
});
