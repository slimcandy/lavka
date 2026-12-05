import assert from "node:assert/strict";
import type { Product } from "../lib/db.ts";
import { getProducts } from "../lib/db.ts";
import {
  CATALOG_HEADER,
  catalogText,
  formatProductLine,
  sortProducts,
  systemPrompt,
} from "../lib/catalog.ts";

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "beetroot",
    name: "Свёкла",
    category: "vegetables",
    unit: "1 кг",
    price_kopecks: 5900,
    stock: 40,
    image: "/products/beetroot.jpg",
    image_author: "x",
    image_license: "x",
    image_source: "x",
    ...overrides,
  };
}

Deno.test("catalog: 5900 kopecks format as «59 ₽»", () => {
  // Intl ставит неразрывный пробел (U+00A0) перед символом валюты
  assert.equal(
    formatProductLine(product()),
    "beetroot | Свёкла | 1 кг | 59\u00A0₽",
  );
});

Deno.test("catalog: stable order — category, then id", () => {
  const sorted = sortProducts([
    product({ id: "zucchini", category: "vegetables" }),
    product({ id: "milk", category: "dairy" }),
    product({ id: "beetroot", category: "vegetables" }),
    product({ id: "kefir", category: "dairy" }),
  ]);
  assert.deepEqual(
    sorted.map((p) => p.id),
    ["kefir", "milk", "beetroot", "zucchini"],
  );
});

Deno.test("catalog: catalogText has one line per product, sorted", () => {
  const lines = catalogText().split("\n");
  assert.equal(lines.length, 30);
  assert.ok(
    lines.includes("beetroot | Свёкла | 1 кг | 59\u00A0₽"),
  );
  // Остатков в каталоге промпта нет: они ломают кэш префикса
  for (const line of lines) assert.ok(!line.includes("остаток"));
  // Сортировка устойчивая: категория, затем id (см. sortProducts)
  const expected = sortProducts(getProducts()).map(formatProductLine);
  assert.deepEqual(lines, expected);
});

Deno.test("catalog: systemPrompt has the fixed header and the catalog", () => {
  const prompt = systemPrompt("beetroot | Свёкла | 1 кг | 59\u00A0₽");
  assert.equal(
    prompt,
    [
      "Вы помощник магазина продуктов «Лавка».",
      "Собирайте ответ только из товаров каталога ниже. Если подходящего товара нет, скажите об этом.",
      "Сначала коротко ответьте покупателю по-русски простым текстом, без Markdown: без звёздочек, решёток и списков.",
      'Затем с новой строки напишите КОРЗИНА: и JSON-массив, например [{"id": "carrots", "количество": 2}].',
      "",
      CATALOG_HEADER,
      "beetroot | Свёкла | 1 кг | 59\u00A0₽",
    ].join("\n"),
  );
});
