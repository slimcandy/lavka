import Anthropic from "@anthropic-ai/sdk";
import { loadProducts } from "./catalog.ts";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

// Лимит токенов в промпте: ограничен временем ожидания покупателя,
// а не размерами окна модели; при пустом кэше 10 000 токенов читаются
// за ~13 секунд.
export const MAX_PROMPT_TOKENS = 16_000;

// Фабрика клиента Anthropic для удобной замены в тестах
export function createClient(baseURL: string, apiKey: string): Anthropic {
  return new Anthropic({ baseURL, apiKey, timeout: 120_000, maxRetries: 0 });
}

export async function connectMcp(url: string): Promise<Client> {
  const client = new Client(
    { name: "lavka-site", version: "1.0.0" },
    // Without pin the client starts with the initialize handshake of older revisions
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(url)));
  return client;
}

// Экспорт для замены в тестах
export const chatDeps = { createClient, loadProducts, connectMcp };
