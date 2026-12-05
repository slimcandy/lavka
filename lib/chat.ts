// Вся логика помощника. Маршрут routes/api/chat.ts только вызывает handleChatRequest.
// Клиент SDK можно подменить через второй аргумент — так тесты не ходят в модель.

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { catalogText, systemPrompt } from "./catalog.ts";
import { getProducts } from "./db.ts";
import { parseCartReply } from "./cart-reply.ts";

const MESSAGE_LIMIT = 40;
const CONTENT_MAX = 2000;

const requestBody = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"], {
          error: "Роль сообщения должна быть user или assistant",
        }),
        content: z.string().refine(
          (text) => {
            const trimmed = text.trim();
            return trimmed.length > 0 && trimmed.length <= CONTENT_MAX;
          },
          {
            error:
              `Текст сообщения должен быть от 1 до ${CONTENT_MAX} символов`,
          },
        ),
      }),
    )
    .min(1, { error: "Нужно хотя бы одно сообщение" })
    .max(MESSAGE_LIMIT, {
      error: `Сообщений должно быть не больше ${MESSAGE_LIMIT}`,
    })
    .refine(
      (messages) =>
        messages.length > 0 && messages[messages.length - 1].role === "user",
      { error: "Последнее сообщение должно быть от пользователя" },
    ),
});

export type ChatMessage = { role: "user" | "assistant"; content: string };

export interface ChatDeps {
  // Подставной клиент для тестов; в проде создаётся из переменных окружения
  client?: Anthropic;
  // Подставной каталог для тестов; в проде базы и читается на каждый запрос
  catalog?: () => string;
}

function json(
  status: number,
  body: {
    error?: string;
    reply?: string;
    cart?: unknown;
    cartError?: string;
  },
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function handleChatRequest(
  request: Request,
  deps: ChatDeps = {},
): Promise<Response> {
  let unknown: unknown;
  try {
    unknown = await request.json();
  } catch {
    return json(400, { error: "Тело запроса должно быть корректным JSON" });
  }

  const parsed = requestBody.safeParse(unknown);
  if (!parsed.success) {
    const reason = parsed.error.issues[0]?.message ?? "Неверный запрос";
    return json(400, { error: reason });
  }
  const messages = parsed.data.messages;

  // Настройки только из окружения, значений по умолчанию в коде нет
  const baseUrl = Deno.env.get("LAVKA_BASE_URL");
  const model = Deno.env.get("LAVKA_MODEL");
  const apiKey = Deno.env.get("LAVKA_API_KEY");
  if (!baseUrl || !model || !apiKey) {
    return json(
      503,
      {
        error:
          "Помощник не настроен: задайте LAVKA_BASE_URL, LAVKA_MODEL и LAVKA_API_KEY",
      },
    );
  }

  const client = deps.client ??
    new Anthropic({ baseURL: baseUrl, apiKey, timeout: 60_000, maxRetries: 0 });

  // SDK ещё не знает про temperature/top_p/top_k в этой перегрузке,
  // но эти поля нужны модели: кладём их в объект и передаём как есть
  const params = {
    model,
    max_tokens: 4096,
    thinking: { type: "disabled" as const },
    system: systemPrompt((deps.catalog ?? catalogText)()),
    messages,
    temperature: 0.7,
    top_p: 0.8,
    top_k: 20,
  };

  try {
    const result = await client.messages.create(params);
    const reply = result.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("\n");
    // Пустой ответ — 502, даже если причина в stop_reason "max_tokens"
    if (reply.trim() === "") return json(502, { error: "Помощник не ответил" });
    const parsed = parseCartReply(reply, getProducts());
    return json(
      200,
      "cart" in parsed ? { reply: parsed.reply, cart: parsed.cart } : parsed,
    );
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) {
      return json(504, { error: "Помощник не успел ответить" });
    }
    // Сюда же APIConnectionError (сервер не отвечает) и любые прочие ошибки SDK
    return json(502, { error: "Помощник недоступен" });
  }
}
