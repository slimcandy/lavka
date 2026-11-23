import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseCartReply } from "../lib/cart-reply.ts";

const products = [
  {
    id: "carrots",
    name: "Морковь",
    unit: "1 кг",
    priceKopecks: 8900,
    stock: 50,
  },
  {
    id: "beetroot",
    name: "Свёкла",
    unit: "1 кг",
    priceKopecks: 5900,
    stock: 40,
  },
  {
    id: "cabbage",
    name: "Капуста",
    unit: "1 кг",
    priceKopecks: 3900,
    stock: 30,
  },
];

describe("cart reply", () => {
  it("valid reply gives CartItems with catalog names and prices", () => {
    const text =
      'Возьмите морковь и свёклу.\nКОРЗИНА:\n[{"id":"carrots","количество":2},{"id":"beetroot","количество":1}]';
    const result = parseCartReply(text, products);
    assert.ok("cart" in result);
    assert.strictEqual(result.cart!.length, 2);
    assert.strictEqual(result.cart![0].productId, "carrots");
    assert.strictEqual(result.cart![0].name, "Морковь");
    assert.strictEqual(result.cart![0].priceKopecks, 8900);
    assert.strictEqual(result.cart![0].quantity, 2);
    assert.strictEqual(result.cart![1].productId, "beetroot");
    assert.strictEqual(result.cart![1].name, "Свёкла");
    assert.strictEqual(result.cart![1].priceKopecks, 5900);
    assert.strictEqual(result.cart![1].quantity, 1);
    assert.strictEqual(result.reply, "Возьмите морковь и свёклу.");
  });

  it("unknown id → cartError", () => {
    const text = 'КОРЗИНА:\n[{"id":"unknown","количество":1}]';
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "нет в каталоге: unknown");
  });

  it("no marker → cartError", () => {
    const text = "Просто текст без корзины";
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "нет корзины");
    assert.strictEqual(result.reply, "Просто текст без корзины");
  });

  it("broken JSON → cartError", () => {
    const text = "КОРЗИНА:\n{not json}";
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "ошибка разбора JSON");
  });

  it("количество 0 → cartError", () => {
    const text = 'КОРЗИНА:\n[{"id":"carrots","количество":0}]';
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "неверный формат корзины");
  });

  it("количество 1.5 → cartError", () => {
    const text = 'КОРЗИНА:\n[{"id":"carrots","количество":1.5}]';
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "неверный формат корзины");
  });

  it("above stock → cartError", () => {
    const text = 'КОРЗИНА:\n[{"id":"carrots","количество":999}]';
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.cartError, "не хватает на складе: carrots");
  });

  it("without marker reply is the whole text", () => {
    const text = "Что у вас есть?";
    const result = parseCartReply(text, products);
    assert.ok("cartError" in result);
    assert.strictEqual(result.reply, "Что у вас есть?");
  });

  it("text before marker comes back trimmed", () => {
    const text = '  Вот ответ.\n\nКОРЗИНА:\n[{"id":"carrots","количество":1}]';
    const result = parseCartReply(text, products);
    assert.ok("cart" in result);
    assert.strictEqual(result.reply, "Вот ответ.");
  });
});
