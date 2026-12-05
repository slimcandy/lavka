// Наблюдение «Лавки»: имена, исходы и запись метрик и traces.
// По RULE наблюдение никогда не несёт текст покупателя или модели: ни
// сообщений, ни ответа, ни рассуждений, ни строки поиска, ни системного
// промпта. Только номер корзины, id, числа, длительности и фиксированные
// строки-перечисления.

import {
  context,
  metrics,
  type Span,
  SpanStatusCode,
  trace,
} from "@opentelemetry/api";

// Исход одного запроса помощника: ровно эти строки
export const OUTCOMES = [
  "cart",
  "no-cart",
  "refused-input",
  "refused-output",
  "max_tokens",
  "error",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

// Границы гистограмм в секундах: от полсекунды до минуты
export const SECONDS_BUCKETS = [0.5, 1, 2.5, 5, 10, 30, 60];

// Жёсткий предел цикла инструментов: зависший вызов кончит свои spans
export const TOOL_LOOP_TIMEOUT_MS = 120_000;

const meter = metrics.getMeter("lavka");

const timeToFirstToken = meter.createHistogram(
  "lavka.chat.time_to_first_token",
  {
    unit: "s",
    description:
      "Секунды от момента перед проверкой безопасности до первого отправленного текста",
    advice: { explicitBucketBoundaries: SECONDS_BUCKETS },
  },
);

const timeToCart = meter.createHistogram("lavka.chat.time_to_cart", {
  unit: "s",
  description:
    "Секунды от момента перед проверкой безопасности до done или error",
  advice: { explicitBucketBoundaries: SECONDS_BUCKETS },
});

export interface ChatTelemetry {
  span: Span;
  setCartId(cartId: string): void;
  setGuard(safety: string, categories: string[]): void;
  setOutputCut(reason: string): void;
  // Отсчёт начинается до проверки безопасности
  markGuardStart(): void;
  // Первый отправленный текст; записывается один раз
  noteFirstToken(): void;
  // Кончит span ровно один раз и пишет обе гистограммы
  finish(outcome: Outcome): void;
}

export function beginChat(): ChatTelemetry {
  const span = trace.getTracer("lavka").startSpan("lavka.chat");
  let guardStartMs: number | null = null;
  let firstTokenMs: number | null = null;
  let ended = false;
  return {
    span,
    setCartId(cartId) {
      span.setAttribute("lavka.cart.id", cartId);
    },
    setGuard(safety, categories) {
      span.setAttribute("lavka.guard.safety", safety);
      span.setAttribute("lavka.guard.categories", categories.join(","));
    },
    setOutputCut(reason) {
      span.setAttribute("lavka.output.cut", reason);
    },
    markGuardStart() {
      if (guardStartMs === null) guardStartMs = performance.now();
    },
    noteFirstToken() {
      if (firstTokenMs === null && guardStartMs !== null) {
        firstTokenMs = performance.now();
      }
    },
    finish(outcome) {
      if (ended) return;
      ended = true;
      span.setAttribute("lavka.outcome", outcome);
      if (outcome === "error") {
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      span.end();
      if (guardStartMs === null) return;
      const attributes = { "lavka.outcome": outcome };
      timeToCart.record(
        (performance.now() - guardStartMs) / 1000,
        attributes,
      );
      if (firstTokenMs !== null) {
        timeToFirstToken.record(
          (firstTokenMs - guardStartMs) / 1000,
          attributes,
        );
      }
    },
  };
}

// Весь запрос исполняется в контексте своего span: spans, которые заводит
// SDK (вызов классификатора, подсчёт токенов, цикл инструментов, инструменты),
// становятся его детьми
export function runInChatSpan<T>(
  tel: ChatTelemetry,
  fn: () => Promise<T>,
): Promise<T> {
  return context.with(trace.setSpan(context.active(), tel.span), fn);
}

// Span инструмента, который создал SDK: он активен в контексте во время
// вызова инструмента. Атрибуты инструмента пишем на него
export function currentToolSpan(): Span | undefined {
  return trace.getSpan(context.active());
}

// Вызовы SDK несут номер корзины как OpenTelemetry conversation id.
// contentMode не задаём: по умолчанию SDK пишет только метаданные, не текст
export function sdkCallOptions(cartId: string): {
  openTelemetry: { conversationId: string };
} {
  return { openTelemetry: { conversationId: cartId } };
}

// Опции цикла инструментов: conversation id и сигнал с пределом 120 с
export function toolLoopOptions(cartId: string): {
  signal: AbortSignal;
  openTelemetry: { conversationId: string };
} {
  return {
    signal: AbortSignal.timeout(TOOL_LOOP_TIMEOUT_MS),
    openTelemetry: { conversationId: cartId },
  };
}
