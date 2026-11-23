import Anthropic from "@anthropic-ai/sdk";

// Фабрика клиента Anthropic для удобной замены в тестах
export function createClient(baseURL: string, apiKey: string): Anthropic {
  return new Anthropic({ baseURL, apiKey, timeout: 60_000, maxRetries: 0 });
}

// Экспорт для замены в тестах
export const chatDeps = { createClient };
