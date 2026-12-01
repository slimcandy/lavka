import { define } from "../../utils.ts";
import { z } from "zod";
import type { Anthropic } from "@anthropic-ai/sdk";
import { chatDeps, MAX_PROMPT_TOKENS } from "../../lib/chat.ts";
import {
  ADD_DESCRIPTION,
  AddArgs,
  pickItem,
  SEARCH_DESCRIPTION,
  SearchArgs,
  searchText,
} from "../../lib/tools.ts";
import type { CartItem } from "../../lib/cart.ts";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";

const SYSTEM_TEXT = [
  "Вы помощник магазина продуктов «Лавка».",
  "Каталога у вас нет: товары ищите инструментом search_products. Не называйте товары, цены и остатки, которых не вернул поиск.",
  "Каждый нужный покупателю товар положите в корзину инструментом add_to_cart. Количество — целое число упаковок: нужные граммы делите на вес упаковки и округляйте вверх.",
  "Если подходящего товара нет, скажите об этом.",
  "Корзину покупатель подтверждает кнопкой на сайте.",
  "Отвечайте по-русски простым текстом, без Markdown: без звёздочек, решёшек и списков.",
].join("\n");

// Валидация тела запроса
const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      }),
    )
    .min(1)
    .max(40),
});

export const handler = define.handlers({
  POST: async (ctx) => {
    // Проверка переменных окружения
    const baseUrl = Deno.env.get("LAVKA_BASE_URL");
    const model = Deno.env.get("LAVKA_MODEL");
    const apiKey = Deno.env.get("LAVKA_API_KEY");

    if (!baseUrl || !model || !apiKey) {
      return new Response(
        JSON.stringify({
          error:
            "Помощник не настроен: задайте LAVKA_BASE_URL, LAVKA_MODEL и LAVKA_API_KEY",
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }

    // Парсинг и валидация тела
    let body: unknown;
    try {
      body = await ctx.req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: "Неверный формат запроса" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0];
      const reason = firstError
        ? `${firstError.path.join(".")}: ${firstError.message}`
        : "Неверный формат";
      return new Response(
        JSON.stringify({ error: reason }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    // Создание клиента и запрос
    const client = chatDeps.createClient(baseUrl, apiKey);

    const system: Anthropic.TextBlockParam[] = [{
      type: "text",
      text: SYSTEM_TEXT,
      cache_control: { type: "ephemeral" },
    }];

    try {
      const tokenCount = await client.messages.countTokens({
        model,
        system,
        messages: parsed.data.messages,
      });
      if (tokenCount.input_tokens > MAX_PROMPT_TOKENS) {
        return new Response(
          JSON.stringify({
            error: "Разговор слишком длинный. Начните новый.",
          }),
          { status: 413, headers: { "Content-Type": "application/json" } },
        );
      }
    } catch {
      return new Response(
        JSON.stringify({ error: "Помощник недоступен" }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      );
    }

    const encoder = new TextEncoder();
    const bodyStream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) =>
          controller.enqueue(
            encoder.encode(
              `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
            ),
          );

        try {
          const cart = new Map<string, CartItem>();
          const tools = [
            betaZodTool({
              name: "search_products",
              description: SEARCH_DESCRIPTION,
              inputSchema: SearchArgs,
              run: (args) => searchText(chatDeps.loadProducts(), args),
            }),
            betaZodTool({
              name: "add_to_cart",
              description: ADD_DESCRIPTION,
              inputSchema: AddArgs,
              run: (args) => {
                const item = pickItem(chatDeps.loadProducts(), args);
                cart.set(item.productId, item);
                return JSON.stringify(item);
              },
            }),
          ];

          const runner = client.beta.messages.toolRunner({
            model,
            max_tokens: 8192,
            thinking: { type: "adaptive" },
            system,
            messages: parsed.data.messages,
            tools,
            stream: true,
            // The server keeps no history, so the SDK must send all of it every turn
            thread: false,
            max_iterations: 8,
          });

          let last;
          let thinkingSent = false;
          for await (const stream of runner) {
            stream.on("thinking", () => {
              if (!thinkingSent) send("thinking", {});
              thinkingSent = true;
            });
            stream.on("text", (delta) => send("text", { delta }));
            last = await stream.finalMessage();
            const { usage } = last;
            const cached = usage.cache_read_input_tokens ?? 0;
            const prompt = usage.input_tokens +
              (usage.cache_creation_input_tokens ?? 0) + cached;
            console.log(
              `[chat] prompt=${prompt} cached=${cached} output=${usage.output_tokens} stop=${last.stop_reason}`,
            );
          }

          const reply = (last?.content ?? [])
            .flatMap((block) => block.type === "text" ? [block.text] : [])
            .join("\n")
            .trim();
          if (last?.stop_reason === "tool_use" || !reply) {
            send("error", { error: "Помощник не ответил" });
          } else if (cart.size > 0) {
            send("done", { reply, cart: [...cart.values()] });
          } else {
            send("done", { reply });
          }
        } catch (err) {
          const timeout = err instanceof Error &&
            err.message.includes("timeout");
          send("error", {
            error: timeout
              ? "Помощник не успел ответить"
              : "Помощник недоступен",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(bodyStream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      },
    });
  },
});
