import { define } from "../../utils.ts";
import { z } from "zod";
import { chatDeps } from "../../lib/chat.ts";
import { catalogText } from "../../lib/catalog.ts";
import { parseCartReply } from "../../lib/cart-reply.ts";
import type { CartItem } from "../../lib/cart.ts";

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
    try {
      const client = chatDeps.createClient(baseUrl, apiKey);

      const result = await client.messages.create({
        model,
        max_tokens: 4096,
        thinking: { type: "disabled" },
        system: [
          "Вы помощник магазина продуктов «Лавка».",
          "Собирайте ответ только из товаров каталога ниже. Если подходящего товара нет, скажите об этом.",
          "",
          "Сначала коротко ответьте покупателю по-русски простым текстом, без Markdown: без звёздочек, решёток и списков.",
          'Затем с новой строки напишите КОРЗИНА: и JSON-массив, например [{"id": "carrots", "количество": 2}].',
          "",
          "Каталог (id | название | фасовка | цена | остаток):",
          "",
          catalogText(chatDeps.loadProducts()),
        ].join("\n"),
        messages: parsed.data.messages,
      });

      const textBlocks = result.content
        .filter((block: { type: string }) => block.type === "text")
        .map((block) => (block as { type: "text"; text: string }).text);
      const joinedText = textBlocks.join("\n");

      if (!joinedText) {
        return new Response(
          JSON.stringify({ error: "Помощник не ответил" }),
          { status: 502, headers: { "Content-Type": "application/json" } },
        );
      }

      const products = chatDeps.loadProducts();
      const cartResult = parseCartReply(joinedText, products);
      const response:
        & { reply: string }
        & ({ cart: CartItem[] } | { cartError: string }) = "cart" in cartResult
          ? { reply: cartResult.reply, cart: cartResult.cart }
          : { reply: cartResult.reply, cartError: cartResult.cartError };

      return new Response(
        JSON.stringify(response),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    } catch (err) {
      if (
        err instanceof Error && err.name === "AbortError" ||
        err instanceof Error && err.message.includes("timeout")
      ) {
        return new Response(
          JSON.stringify({ error: "Помощник не успел ответить" }),
          { status: 504, headers: { "Content-Type": "application/json" } },
        );
      }
      if (
        err instanceof Error && err.message.includes("504") ||
        err instanceof Error && err.message.includes("ETIMEDOUT")
      ) {
        return new Response(
          JSON.stringify({ error: "Помощник не успел ответить" }),
          { status: 504, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ error: "Помощник недоступен" }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      );
    }
  },
});
