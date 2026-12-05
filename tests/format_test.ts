import assert from "node:assert/strict";
import { formatPrice, plural, pluralWord } from "../lib/format.ts";

Deno.test("plural: ru categories for 0, 1, 2, 5, 11, 21, 22, 25, 111", () => {
  assert.equal(plural(0), "many");
  assert.equal(plural(1), "one");
  assert.equal(plural(2), "few");
  assert.equal(plural(5), "many");
  assert.equal(plural(11), "many");
  assert.equal(plural(21), "one");
  assert.equal(plural(22), "few");
  assert.equal(plural(25), "many");
  assert.equal(plural(111), "many");
});

Deno.test("pluralWord: товар, товара, товаров", () => {
  const forms: [string, string, string] = ["товар", "товара", "товаров"];
  assert.equal(pluralWord(1, forms), "товар");
  assert.equal(pluralWord(2, forms), "товара");
  assert.equal(pluralWord(5, forms), "товаров");
  assert.equal(pluralWord(11, forms), "товаров");
  assert.equal(pluralWord(21, forms), "товар");
  assert.equal(pluralWord(0, forms), "товаров");
});

Deno.test("formatPrice: whole rubles without kopecks", () => {
  // Intl ставит неразрывный пробел (U+00A0) в разрядах и перед символом валюты
  assert.equal(formatPrice(14900), "149\u00A0₽");
  assert.equal(formatPrice(129000), "1\u00A0290\u00A0₽");
});

Deno.test("formatPrice: kopecks shown only when present", () => {
  assert.equal(formatPrice(129050), "1\u00A0290,50\u00A0₽");
});
