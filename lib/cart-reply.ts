import { z } from "zod";
import type { Product } from "./catalog.ts";
import type { CartItem } from "./cart.ts";

const cartSchema = z.array(
  z.object({
    id: z.string(),
    "количество": z.number().int().positive(),
  }),
);

export function parseCartReply(
  text: string,
  products: Product[],
): { reply: string; cart: CartItem[] } | { reply: string; cartError: string } {
  const marker = "КОРЗИНА:";
  const idx = text.indexOf(marker);

  if (idx === -1) {
    return { reply: text.trim(), cartError: "нет корзины" };
  }

  const reply = text.slice(0, idx).trim();
  const jsonRaw = text.slice(idx + marker.length).trimStart();
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonRaw);
  } catch {
    return { reply, cartError: "ошибка разбора JSON" };
  }

  const parseResult = cartSchema.safeParse(parsed);
  if (!parseResult.success) {
    return { reply, cartError: "неверный формат корзины" };
  }

  const items = parseResult.data;
  const productMap = new Map(products.map((p) => [p.id, p]));

  for (const item of items) {
    if (!productMap.has(item.id)) {
      return { reply, cartError: `нет в каталоге: ${item.id}` };
    }
    const stock = productMap.get(item.id)!.stock;
    if (item.количество > stock) {
      return { reply, cartError: `не хватает на складе: ${item.id}` };
    }
  }

  const cart: CartItem[] = items.map((item) => {
    const product = productMap.get(item.id)!;
    return {
      productId: item.id,
      name: product.name,
      priceKopecks: product.priceKopecks,
      quantity: item.количество,
    };
  });

  return { reply, cart };
}
