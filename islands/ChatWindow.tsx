import { useEffect, useRef, useState } from "preact/hooks";
import { BubbleIcon, CrossIcon, PlaneIcon } from "../components/icons.tsx";
import { cartLineText } from "../lib/cart-reply.ts";
import type { CartLine } from "../lib/cart.ts";
import { addMany } from "../lib/cart.ts";
import { cart } from "./cart-store.ts";

// Клиент сдаётся через 130 с: чуть больше, чем 120 с таймаут внутри SDK
const TIMEOUT_MS = 130_000;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// Ошибки показываем в окне, но в историю для модели не отправляем
interface DisplayEntry extends ChatMessage {
  isError?: boolean;
  cart?: CartLine[];
  // Показываем покупателю только серую строку, причина остаётся в ответе сервера
  cartFailed?: boolean;
  // Корзина уже добавлена на витрину: кнопка выключена и надписана
  cartAdded?: boolean;
  // Разговор стал слишком длинным (413): показываем кнопку «Начать заново»
  canRestart?: boolean;
}

export default function ChatWindow() {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<DisplayEntry[]>([]);
  const [input, setInput] = useState("");
  const [waiting, setWaiting] = useState(false);
  // Модель задумалась: строка ожидания меняется, это статус, а не сообщение
  const [thinking, setThinking] = useState(false);
  // Неотправленный ответ, который растёт по мере генерации; null — его нет
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function close() {
    abortRef.current?.abort();
    setOpen(false);
    openButtonRef.current?.focus();
  }

  async function send() {
    const text = input.trim();
    if (!text || waiting) return;
    // В историю уходят только успешные сообщения пользователя и помощника
    const sent: ChatMessage[] = [...historyToModel(), {
      role: "user",
      content: text,
    }];
    setHistory((prev) => [...prev, { role: "user", content: text }]);
    setInput("");
    setWaiting(true);
    setThinking(false);
    setDraft("");

    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: sent }),
        signal: controller.signal,
      });
      // Ошибки запроса (400, 413, 502, 503) приходят всё так же обычным JSON
      if (!response.ok || !response.body) {
        const data = await response.json();
        setDraft(null);
        showError(
          typeof data?.error === "string" ? data.error : "Неизвестная ошибка",
          // Только при слишком длинном разговоре есть смысл начинать заново
          response.status === 413,
        );
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let gap: number;
        while ((gap = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, gap);
          buffer = buffer.slice(gap + 2);
          handleSseEvent(block);
        }
      }
    } catch {
      // Сюда приходит и abort по таймауту, и обрыв соединения
      setDraft(null);
      showError("Помощник не успел ответить");
    } finally {
      clearTimeout(timer);
      setWaiting(false);
      setDraft(null);
    }
  }

  // Разбор одного события SSE вида «event: …\ndata: …»: состояние окна меняем здесь
  function handleSseEvent(block: string) {
    let name = "";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event: ")) name = line.slice("event: ".length);
      else if (line.startsWith("data: ")) data = line.slice("data: ".length);
    }
    const payload = data === "" ? {} : JSON.parse(data);
    if (name === "thinking") {
      setThinking(true);
    } else if (name === "text") {
      setDraft((prev) => (prev ?? "") + payload.delta);
    } else if (name === "done") {
      const entry: DisplayEntry = { role: "assistant", content: payload.reply };
      if (Array.isArray(payload.cart)) {
        entry.cart = payload.cart;
      } else if (typeof payload.cartError === "string") {
        entry.cartFailed = true;
      }
      setDraft(null);
      setHistory((prev) => [...prev, entry]);
    } else if (name === "error") {
      // Незаконченный ответ убираем, показываем ошибку
      setDraft(null);
      showError(typeof payload.error === "string" ? payload.error : "Ошибка");
    }
  }

  function showError(text: string, canRestart = false) {
    setHistory((
      prev,
    ) => [...prev, {
      role: "assistant",
      content: text,
      isError: true,
      canRestart,
    }]);
  }

  // История для модели: без ошибок и корзин, только роль и текст ответа
  function historyToModel(): ChatMessage[] {
    return history
      .filter((entry) => !entry.isError)
      .map((entry) => ({ role: entry.role, content: entry.content }));
  }

  function addSuggestedCart(entry: DisplayEntry, index: number) {
    cart.value = addMany(cart.value, entry.cart ?? []);
    setHistory((prev) =>
      prev.map((item, i) => i === index ? { ...item, cartAdded: true } : item)
    );
  }

  return (
    <>
      <button
        ref={openButtonRef}
        type="button"
        data-testid="chat-open"
        class="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-3 font-medium text-white shadow-lg hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950"
        onClick={() => setOpen(true)}
      >
        <BubbleIcon />
        Спросить помощника
      </button>

      {/* Окно всегда в разметке, но скрыто, пока не открыто */}
      <div
        hidden={!open}
        class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="chat-title"
          data-testid="chat-dialog"
          class="flex w-full max-w-lg flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-xl dark:border-gray-800 dark:bg-gray-900"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
        >
          <div class="mb-2 flex items-center justify-between">
            <h2 id="chat-title" class="text-lg font-bold">Помощник</h2>
            <button
              type="button"
              data-testid="chat-close"
              aria-label="Закрыть"
              class="rounded-md border border-gray-200 p-1.5 hover:bg-gray-200 focus-visible:ring-2 focus-visible:ring-emerald-700 dark:border-gray-800 dark:hover:bg-gray-800"
              onClick={close}
            >
              <CrossIcon />
            </button>
          </div>

          <div
            class="mb-3 max-h-72 min-h-24 space-y-2 overflow-y-auto"
            aria-live="polite"
          >
            {history.length === 0 && (
              <p class="text-sm text-gray-600 dark:text-gray-400">
                Задайте вопрос о товарах магазина
              </p>
            )}
            {history.map((entry, index) => (
              <div
                key={index}
                class={`${
                  entry.role === "user"
                    ? "ml-8 rounded-lg bg-emerald-700 px-3 py-2 text-white"
                    : entry.isError
                    ? "mr-8 rounded-lg border border-red-600 px-3 py-2 text-red-600 dark:text-red-400"
                    : "mr-8 rounded-lg bg-gray-200 px-3 py-2 dark:bg-gray-800"
                } whitespace-pre-line text-sm`}
              >
                {entry.content}
                {entry.isError && entry.canRestart && (
                  <button
                    type="button"
                    data-testid="chat-restart"
                    class="mt-2 rounded-lg border border-red-600 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-600 hover:text-white focus-visible:ring-2 focus-visible:ring-red-600 dark:text-red-400"
                    onClick={() => setHistory([])}
                  >
                    Начать заново
                  </button>
                )}
                {entry.cartFailed && (
                  <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    Корзину собрать не получилось, уточните запрос.
                  </p>
                )}
                {entry.cart && (
                  <div class="mt-2 space-y-1">
                    <ul class="text-sm">
                      {entry.cart.map((line) => (
                        <li key={line.id}>{cartLineText(line)}</li>
                      ))}
                    </ul>
                    {entry.cartAdded
                      ? (
                        <button
                          type="button"
                          disabled
                          class="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-70"
                        >
                          В корзине ✓
                        </button>
                      )
                      : (
                        <button
                          type="button"
                          data-testid="chat-add-cart"
                          class="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700"
                          onClick={() => addSuggestedCart(entry, index)}
                        >
                          Положить в корзину
                        </button>
                      )}
                  </div>
                )}
              </div>
            ))}
            {draft !== null && draft !== "" && (
              <div class="mr-8 whitespace-pre-line rounded-lg bg-gray-200 px-3 py-2 text-sm dark:bg-gray-800">
                {draft}
              </div>
            )}
            {waiting && (
              <p class="text-sm text-gray-600 dark:text-gray-400">
                {thinking ? "Собираю корзину…" : "Помощник печатает…"}
              </p>
            )}
          </div>

          <form
            class="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <input
              ref={inputRef}
              data-testid="chat-input"
              type="text"
              value={input}
              placeholder="Ваш вопрос"
              aria-label="Ваш вопрос"
              class="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-emerald-700 dark:border-gray-800 dark:bg-gray-950"
              onInput={(event) =>
                setInput((event.target as HTMLInputElement).value)}
            />
            <button
              type="submit"
              data-testid="chat-send"
              disabled={waiting}
              class="inline-flex shrink-0 items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50"
            >
              <PlaneIcon />
              Отправить
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
