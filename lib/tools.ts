import { z } from "zod";
import type { Product } from "./catalog.ts";
import type { CartItem } from "./cart.ts";
import { catalogText } from "./catalog.ts";

export const SearchArgs = z.object({
  queries: z.array(z.string().min(1)).min(1).max(10),
});

export const AddArgs = z.object({
  id: z.string().min(1),
  quantity: z.number().int().positive(),
});

export const SEARCH_DESCRIPTION =
  "Ищет товары в каталоге «Лавки». Ищите продукты, а не блюда. Передайте несколько вариантов написания: часть слова, с «е» и «ё», например «свекл» и «свёкл». Возвращает строки: id | название | фасовка | цена | остаток.";

export const ADD_DESCRIPTION =
  "Кладёт товар в корзину. quantity — итоговое число упаковок этого товара, повторный вызов заменяет прежнее число. Больше остатка положить нельзя.";

export function searchText(
  products: Product[],
  args: z.infer<typeof SearchArgs>,
): string {
  const found = products.filter((p) =>
    args.queries.some((q) => p.name.toLowerCase().includes(q.toLowerCase()))
  );

  if (found.length === 0) {
    return "Ничего не найдено. Попробуйте другие варианты написания.";
  }

  return catalogText(found.slice(0, 20));
}

export function pickItem(
  products: Product[],
  args: z.infer<typeof AddArgs>,
): CartItem {
  const product = products.find((p) => p.id === args.id);
  if (!product) {
    throw new Error(
      `Нет товара с id: ${args.id}. Найдите товар через search_products.`,
    );
  }
  if (args.quantity > product.stock) {
    throw new Error(
      `Не хватает на складе: ${product.id}, остаток ${product.stock}.`,
    );
  }
  return {
    productId: product.id,
    name: product.name,
    priceKopecks: product.priceKopecks,
    quantity: args.quantity,
  };
}
