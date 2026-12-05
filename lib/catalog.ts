// Чтение каталога из базы и форматирование строк для системного промпта
// помощника. Тесты подменяют эту функцию так же, как SDK-клиент в lib/chat.ts.

import { formatPrice } from "./format.ts";
import { getProducts, type Product } from "./db.ts";

// Строка товара в промпте: id | название | фасовка | цена. Остатка тут нет:
// он меняется с каждой покупкой и ломает кэш префикса промпта.
// Цена — через тот же formatPrice, что и на витрине (U+00A0 перед ₽).
export function formatProductLine(product: Product): string {
  return [
    product.id,
    product.name,
    product.unit,
    formatPrice(product.price_kopecks),
  ].join(" | ");
}

// Порядок строк устойчивый: сначала категория, потом id.
export function sortProducts(products: Product[]): Product[] {
  return [...products].sort((a, b) =>
    a.category.localeCompare(b.category) || a.id.localeCompare(b.id)
  );
}

// Каталог построчно, база читается при каждом вызове (см. lib/db.ts).
export function catalogText(): string {
  return sortProducts(getProducts()).map(formatProductLine).join("\n");
}

export const CATALOG_HEADER = "Каталог (id | название | фасовка | цена):";

export function systemPrompt(catalog: string): string {
  return [
    "Вы помощник магазина продуктов «Лавка».",
    "Собирайте ответ только из товаров каталога ниже. Если подходящего товара нет, скажите об этом.",
    "Сначала коротко ответьте покупателю по-русски простым текстом, без Markdown: без звёздочек, решёток и списков.",
    'Затем с новой строки напишите КОРЗИНА: и JSON-массив, например [{"id": "carrots", "количество": 2}].',
    "",
    CATALOG_HEADER,
    catalog,
  ].join("\n");
}
