import { useEffect, useRef, useState } from "preact/hooks";
import { ChatBubbleIcon, PaperPlaneIcon, XIcon } from "../components/icons.tsx";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function ChatWindow() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Focus input when dialog opens
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  // Escape key closes the dialog
  useEffect(() => {
    if (!open) return;

    function handleKeydown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        handleClose();
      }
    }
    document.addEventListener("keydown", handleKeydown);
    return () => document.removeEventListener("keydown", handleKeydown);
  }, [open]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function handleClose() {
    setOpen(false);
    setTimeout(
      () =>
        (document.querySelector('[data-testid="chat-open"]') as
          | HTMLButtonElement
          | null)?.focus(),
      0,
    );
  }

  async function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const userMsg: Message = { role: "user", content: trimmed };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setLoading(true);
    setError("");

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 65_000);

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Ошибка помощника");
        return;
      }

      const assistantMsg: Message = { role: "assistant", content: data.reply };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setError("Помощник не успел ответить");
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <>
      {/* Кнопка открытия чата */}
      <button
        type="button"
        data-testid="chat-open"
        class="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-white bg-emerald-700 rounded-full shadow-lg hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950"
        onClick={() => setOpen(true)}
      >
        <ChatBubbleIcon aria-hidden="true" />
        <span class="hidden sm:inline">Спросить помощника</span>
      </button>

      {/* Модальное окно */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="chat-dialog"
          class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/50"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <div class="w-full max-w-lg flex flex-col bg-white dark:bg-gray-950 rounded-xl shadow-xl border border-gray-200 dark:border-gray-800 max-h-[80vh]">
            {/* Заголовок */}
            <div class="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
              <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
                Помощник
              </h2>
              <button
                type="button"
                data-testid="chat-close"
                aria-label="Закрыть"
                class="p-2 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 focus-visible:ring-2 focus-visible:ring-emerald-500"
                onClick={handleClose}
              >
                <XIcon aria-hidden="true" />
              </button>
            </div>

            {/* Сообщения */}
            <div class="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  class={`text-sm ${
                    msg.role === "user" ? "text-right" : "text-left"
                  }`}
                >
                  <span
                    class={`inline-block max-w-[80%] px-3 py-2 rounded-lg ${
                      msg.role === "user"
                        ? "bg-emerald-700 text-white"
                        : "bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100"
                    }`}
                  >
                    {msg.content}
                  </span>
                </div>
              ))}
              {loading && (
                <div class="text-left text-sm text-gray-500 dark:text-gray-400">
                  Помощник печатает…
                </div>
              )}
              {error && (
                <div class="text-left text-sm text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Ввод */}
            <div class="p-4 border-t border-gray-200 dark:border-gray-800">
              <div class="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  data-testid="chat-input"
                  value={input}
                  onInput={(e) =>
                    setInput((e.target as HTMLInputElement).value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Спросите о продуктах…"
                  class="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white text-gray-900 placeholder-gray-400 dark:bg-gray-900 dark:text-gray-100 dark:border-gray-800 dark:placeholder-gray-500 focus-visible:ring-2 focus-visible:ring-emerald-500"
                  disabled={loading}
                />
                <button
                  type="button"
                  data-testid="chat-send"
                  class="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-emerald-500"
                  onClick={handleSend}
                  disabled={loading || !input.trim()}
                >
                  <PaperPlaneIcon aria-hidden="true" />
                  Отправить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
