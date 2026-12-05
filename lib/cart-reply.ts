// Разбор ответа помощника: текст для покупателя и корзина. Функция чистая,
// без базы и DOM; каталог приходит аргументом.

import { z } from "zod";
import type { Product } from "./db.ts";
import { formatPrice } from "./format.ts";
import type { CartLine } from "./cart.ts";

export const CART_MARKER = "КОРЗИНА:";

const cartEntry = z.object({ id: z.string(), количество: z.number() });

export interface CartReplyOk {
  reply: string;
  cart: CartLine[];
}

export interface CartReplyError {
  reply: string;
  cartError: string;
}

export type CartReply = CartReplyOk | CartReplyError;

// Название и цену берём из каталога, а не из ответа модели.
export function parseCartReply(text: string, products: Product[]): CartReply {
  const markerAt = text.indexOf(CART_MARKER);
  if (markerAt === -1) {
    return { reply: text.trim(), cartError: "Нет строки КОРЗИНА:" };
  }
  const reply = text.slice(0, markerAt).trim();
  const jsonText = text.slice(markerAt + CART_MARKER.length).trim();

  let unknown: unknown;
  try {
    unknown = JSON.parse(jsonText);
  } catch {
    return { reply, cartError: "JSON корзины повреждён" };
  }
  const parsed = z.array(cartEntry).safeParse(unknown);
  if (!parsed.success) {
    return {
      reply,
      cartError: "Корзина должна быть массивом вида {id, количество}",
    };
  }

  const cart: CartLine[] = [];
  for (const entry of parsed.data) {
    if (!Number.isInteger(entry.количество) || entry.количество <= 0) {
      return {
        reply,
        cartError: "Количество должно быть целым числом больше нуля",
      };
    }
    const product = products.find((item) => item.id === entry.id);
    if (!product) {
      return { reply, cartError: `Нет товара с идентификатором ${entry.id}` };
    }
    if (entry.количество > product.stock) {
      return {
        reply,
        cartError: `Товара ${product.name} осталось ${product.stock}`,
      };
    }
    cart.push({
      id: product.id,
      name: product.name,
      priceKopecks: product.price_kopecks,
      qty: entry.количество,
    });
  }
  return { reply, cart };
}

// Строка списка под ответом: «Морковь × 2 — 110 ₽» (пробел перед ₽ неразрывный).
export function cartLineText(line: CartLine): string {
  return `${line.name} × ${line.qty} — ${
    formatPrice(line.priceKopecks * line.qty)
  }`;
}
