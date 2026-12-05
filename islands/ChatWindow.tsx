import { useEffect, useRef, useState } from "preact/hooks";
import { BubbleIcon, CrossIcon, PlaneIcon } from "../components/icons.tsx";

// Клиент сдаётся через 65 с: чуть больше, чем 60 с таймаут внутри SDK
const TIMEOUT_MS = 65_000;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// Ошибки показываем в окне, но в историю для модели не отправляем
interface DisplayEntry extends ChatMessage {
  isError?: boolean;
}

export default function ChatWindow() {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<DisplayEntry[]>([]);
  const [input, setInput] = useState("");
  const [waiting, setWaiting] = useState(false);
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
      const data = await response.json();
      if (!response.ok) {
        showError(
          typeof data?.error === "string" ? data.error : "Неизвестная ошибка",
        );
      } else {
        const reply: string = data.reply;
        setHistory((prev) => [...prev, { role: "assistant", content: reply }]);
      }
    } catch {
      // Сюда приходит и abort по таймауту, и обрыв соединения
      showError("Помощник не успел ответить");
    } finally {
      clearTimeout(timer);
      setWaiting(false);
    }
  }

  function showError(text: string) {
    setHistory((
      prev,
    ) => [...prev, { role: "assistant", content: text, isError: true }]);
  }

  // История для модели: без ошибок, только user/assistant
  function historyToModel(): ChatMessage[] {
    return history
      .filter((entry) => !entry.isError)
      .map((entry) => ({ role: entry.role, content: entry.content }));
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
                class={entry.role === "user"
                  ? "ml-8 rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white"
                  : entry.isError
                  ? "mr-8 rounded-lg border border-red-600 px-3 py-2 text-sm text-red-600 dark:text-red-400"
                  : "mr-8 rounded-lg bg-gray-200 px-3 py-2 text-sm dark:bg-gray-800"}
              >
                {entry.content}
              </div>
            ))}
            {waiting && (
              <p class="text-sm text-gray-600 dark:text-gray-400">
                Помощник печатает…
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
