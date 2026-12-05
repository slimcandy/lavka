// Вся логика помощника. Маршрут routes/api/chat.ts только вызывает handleChatRequest.
// Клиент SDK можно подменить через второй аргумент — так тесты не ходят в модель.
// Ответ идёт стримом SSE: thinking, text (дельты), done или error.

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { catalogText, systemPrompt } from "./catalog.ts";
import { getProducts } from "./db.ts";
import { CART_MARKER, parseCartReply } from "./cart-reply.ts";

const MESSAGE_LIMIT = 40;
const CONTENT_MAX = 2000;

// Лимит всего входного промпта. Задаётся временем ожидания покупателя,
// а не контекстным окном модели: длинный разговор должен отказывать раньше,
// чем покупатель устанет ждать.
const PROMPT_TOKEN_LIMIT = 16_000;

// Лимит 2000 символов действует только на сообщения покупателя: ответы
// помощника возвращаются в историю и могут быть длиннее
const roleError = {
  error: "Роль сообщения должна быть user или assistant",
};
const userMessage = z.object({
  role: z.literal("user", { error: roleError.error }),
  content: z.string().refine(
    (text) => {
      const trimmed = text.trim();
      return trimmed.length > 0 && trimmed.length <= CONTENT_MAX;
    },
    {
      error: `Текст сообщения должен быть от 1 до ${CONTENT_MAX} символов`,
    },
  ),
});
const assistantMessage = z.object({
  role: z.literal("assistant", { error: roleError.error }),
  content: z.string().refine(
    (text) => text.trim().length > 0,
    { error: "Текст сообщения не должен быть пустым" },
  ),
});

const requestBody = z.object({
  messages: z
    .array(
      z.union([userMessage, assistantMessage], { error: roleError.error }),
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

function json(status: number, body: { error: string }): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// Длина хвоста строки, который может быть началом маркера: этот хвост держим
// про запас до следующей порции, иначе кусок маркера уйдёт покупателю
function markerPrefixLength(text: string): number {
  const max = Math.min(CART_MARKER.length - 1, text.length);
  for (let len = max; len > 0; len--) {
    if (text.endsWith(CART_MARKER.slice(0, len))) return len;
  }
  return 0;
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
    new Anthropic({
      baseURL: baseUrl,
      apiKey,
      timeout: 120_000,
      maxRetries: 0,
    });

  // Системный промпт — один текстовый блок с cache_control: начало промпта
  // одинаково для каждого запроса, модельный сервер кэширует его префикс
  const system: Anthropic.TextBlockParam[] = [{
    type: "text",
    text: systemPrompt((deps.catalog ?? catalogText)()),
    cache_control: { type: "ephemeral" },
  }];

  // Считаем токены ровно того, что пойдёт модели: системного промпта и
  // сообщений. Отказываем до генерации, а не после начала ожидания
  let inputTokens: number;
  try {
    const counted = await client.messages.countTokens({
      model,
      system,
      messages,
    });
    inputTokens = counted.input_tokens;
  } catch {
    return json(502, { error: "Помощник недоступен" });
  }
  if (inputTokens > PROMPT_TOKEN_LIMIT) {
    return json(413, { error: "Разговор слишком длинный. Начните новый." });
  }

  // SDK ещё не знает про temperature/top_p/top_k в этой перегрузке,
  // но эти поля нужны модели: кладём их в объект и передаём как есть
  const params = {
    model,
    max_tokens: 8192,
    thinking: { type: "adaptive" as const },
    output_config: { effort: "low" as const },
    system,
    messages,
    temperature: 1.0,
    top_p: 0.95,
    top_k: 20,
  };

  const stream = client.messages.stream(
    params as Anthropic.MessageStreamParams,
  );

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: string, data: unknown) =>
        controller.enqueue(encoder.encode(sse(event, data)));

      // Весь текст ответа целиком — для parseCartReply в событии done
      let fullText = "";
      // Хвост, который может быть началом маркера, ещё не отправленный покупателю
      let pending = "";
      // Маркер уже найден: дальше идёт корзина, её покупателю не показываем
      let markerPassed = false;
      let thinkingSent = false;

      const forward = (delta: string) => {
        fullText += delta;
        if (markerPassed) return;
        const combined = pending + delta;
        pending = "";
        const markerAt = combined.indexOf(CART_MARKER);
        if (markerAt !== -1) {
          markerPassed = true;
          const safe = combined.slice(0, markerAt);
          if (safe !== "") emit("text", { delta: safe });
          return;
        }
        const hold = markerPrefixLength(combined);
        pending = combined.slice(combined.length - hold);
        const safe = combined.slice(0, combined.length - hold);
        if (safe !== "") emit("text", { delta: safe });
      };

      // Текст размышлений на сервере не оставляем: покупателю передаём только
      // факт, что модель задумалась
      stream.on("thinking", () => {
        if (!thinkingSent) {
          thinkingSent = true;
          emit("thinking", {});
        }
      });
      stream.on("text", forward);

      try {
        await stream.done();
        // После каждого сгенерированного ответа — строка с расходом токенов
        // и попаданиями в кэш промпта
        const final = await stream.finalMessage();
        const usage = final.usage;
        const cached = usage.cache_read_input_tokens ?? 0;
        const promptTokens = usage.input_tokens + cached +
          (usage.cache_creation_input_tokens ?? 0);
        console.log(
          `[chat] prompt=${promptTokens} cached=${cached} output=${usage.output_tokens} stop=${
            final.stop_reason ?? "null"
          }`,
        );
        // Маркера не было: державшийся хвост — обычная часть ответа, отдаём её
        if (!markerPassed && pending !== "") emit("text", { delta: pending });
        pending = "";
        if (fullText.trim() === "") {
          emit("error", { error: "Помощник не ответил" });
        } else {
          const result = parseCartReply(fullText, getProducts());
          // Пустой массив корзины — корзины нет вовсе: ключа cart не будет
          if ("cart" in result && result.cart.length === 0) {
            emit("done", { reply: result.reply });
          } else {
            emit("done", result);
          }
        }
      } catch (error) {
        const message = error instanceof Anthropic.APIConnectionTimeoutError
          ? "Помощник не успел ответить"
          : "Помощник недоступен";
        emit("error", { error: message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
    },
  });
}
