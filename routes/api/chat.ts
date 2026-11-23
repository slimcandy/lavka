import { define } from "../../utils.ts";
import { z } from "zod";
import { chatDeps, MAX_PROMPT_TOKENS } from "../../lib/chat.ts";
import { catalogText } from "../../lib/catalog.ts";
import { parseCartReply } from "../../lib/cart-reply.ts";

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

    const system = [
      "Вы помощник магазина продуктов «Лавка».",
      "Собирайте ответ только из товаров каталога ниже. Если подходящего товара нет, скажите об этом.",
      "",
      "Сначала коротко ответьте покупателю по-русски простым текстом, без Markdown: без звёздочек, решёток и списков.",
      'Затем с новой строки напишите КОРЗИНА: и JSON-массив, например [{"id": "carrots", "количество": 2}].',
      "",
      "Каталог (id | название | фасовка | цена | остаток):",
      "",
      catalogText(chatDeps.loadProducts()),
    ].join("\n");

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

        const stream = client.messages.stream({
          model,
          max_tokens: 8192,
          thinking: { type: "adaptive" },
          system,
          messages: parsed.data.messages,
        });

        let full = "";
        let sent = 0;
        let thinkingSent = false;

        stream.on("thinking", () => {
          if (!thinkingSent) {
            send("thinking", {});
            thinkingSent = true;
          }
        });

        stream.on("text", (piece: string) => {
          full += piece;
          const marker = full.indexOf("КОРЗИНА:");
          const end = marker === -1 ? full.length - 7 : marker;
          if (end > sent) {
            send("text", { delta: full.slice(sent, end) });
            sent = end;
          }
        });

        try {
          const message = await stream.finalMessage();
          const textBlocks = message.content
            .filter((block: { type: string }) => block.type === "text")
            .map(
              (block) => (block as { type: "text"; text: string }).text,
            );
          const joinedText = textBlocks.join("\n");

          if (!joinedText) {
            send("error", {
              error: "Помощник не ответил",
            });
          } else {
            const products = chatDeps.loadProducts();
            const cartResult = parseCartReply(joinedText, products);
            if ("cart" in cartResult) {
              send("done", {
                reply: cartResult.reply,
                cart: cartResult.cart,
              });
            } else {
              send("done", {
                reply: cartResult.reply,
                cartError: cartResult.cartError,
              });
            }
          }
        } catch (err) {
          let errorMsg: string;
          if (
            err instanceof Error &&
            err.message.includes("timeout")
          ) {
            errorMsg = "Помощник не успел ответить";
          } else {
            errorMsg = "Помощник недоступен";
          }
          send("error", { error: errorMsg });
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
