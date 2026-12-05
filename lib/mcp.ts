// MCP-сервер «Лавки»: поиск товаров и корзина. Протокол 2026-07-28,
// состояние между запросами не хранится: база читается на каждый вызов.
// Рядом с Host/Origin-проверкой — защита от DNS-rebinding: принимаем
// только запросы к этой машине.

import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  McpServer,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { getProducts, type Product } from "./db.ts";
import { formatPrice } from "./format.ts";

// Строки поиска: id | название | фасовка | цена | остаток N
export function formatSearchLine(product: Product): string {
  return [
    product.id,
    product.name,
    product.unit,
    formatPrice(product.price_kopecks),
    `остаток ${product.stock}`,
  ].join(" | ");
}

export const SEARCH_DESCRIPTION =
  "Ищет товары в каталоге «Лавки». Ищите продукты, а не блюда. " +
  "Передайте несколько вариантов написания: часть слова, с «е» и «ё», " +
  "например «свекл» и «свёкл». Возвращает строки: id | название | фасовка | цена | остаток.";

export const ADD_TO_CART_DESCRIPTION =
  "Кладёт товар в корзину. quantity — итоговое число упаковок этого товара, " +
  "повторный вызов заменяет прежнее число. Больше остатка положить нельзя.";

export const NOT_FOUND_MESSAGE =
  "Ничего не найдено. Попробуйте другие варианты написания.";

// Строк поиска не больше двадцати: ответ модели не должен разрастаться
const SEARCH_LIMIT = 20;

function createServer(): McpServer {
  const server = new McpServer({ name: "lavka", version: "1.0.0" });

  server.registerTool(
    "search_products",
    {
      description: SEARCH_DESCRIPTION,
      inputSchema: {
        queries: z.array(z.string().min(1)).min(1).max(10),
      },
    },
    ({ queries }) => {
      // Единственная нормализация — нижний регистр: «свекл» и «свёкл»
      // разные запросы, и модель передаёт оба варианта
      const needles = queries.map((query) => query.toLowerCase());
      const matches = getProducts().filter((product) =>
        needles.some((needle) => product.name.toLowerCase().includes(needle))
      );
      const text = matches.length === 0
        ? NOT_FOUND_MESSAGE
        : matches.slice(0, SEARCH_LIMIT).map(formatSearchLine).join("\n");
      return { content: [{ type: "text", text }] };
    },
  );

  server.registerTool(
    "add_to_cart",
    {
      description: ADD_TO_CART_DESCRIPTION,
      inputSchema: {
        id: z.string().min(1),
        quantity: z.number().int().positive(),
      },
    },
    ({ id, quantity }) => {
      const product = getProducts().find((item) => item.id === id);
      if (!product) {
        return {
          isError: true,
          content: [{
            type: "text",
            text: `Нет товара с идентификатором ${id}`,
          }],
        };
      }
      if (quantity > product.stock) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text:
                `Товара ${product.name} (идентификатор ${id}) осталось ${product.stock}`,
            },
          ],
        };
      }
      const item = {
        id: product.id,
        name: product.name,
        priceKopecks: product.price_kopecks,
        qty: quantity,
      };
      return { content: [{ type: "text", text: JSON.stringify(item) }] };
    },
  );

  return server;
}

// Строгий режим: принимаем только ревизию 2026-07-28, трафику 2025-era — отказ
const mcpHandler = createMcpHandler(() => createServer(), { legacy: "reject" });

export async function mcpFetch(request: Request): Promise<Response> {
  const rejected =
    hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
      originValidationResponse(request, localhostAllowedOrigins());
  return rejected ?? await mcpHandler.fetch(request);
}
