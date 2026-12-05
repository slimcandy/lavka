import assert from "node:assert/strict";
import { cartLineText, parseCartReply } from "../lib/cart-reply.ts";
import type { Product } from "../lib/db.ts";
import { addMany, type CartLine } from "../lib/cart.ts";

const CARROTS: Product = {
  id: "carrots",
  name: "Морковь",
  category: "vegetables",
  unit: "1 кг",
  price_kopecks: 5500,
  stock: 50,
  image: "carrots.jpg",
  image_author: "",
  image_license: "",
  image_source: "",
};

const PRODUCTS = [CARROTS];

Deno.test("cart-reply: valid reply splits text and cart from the catalog", () => {
  const result = parseCartReply(
    '  Возьмите морковь.\nКОРЗИНА: [{"id": "carrots", "количество": 2}]',
    PRODUCTS,
  );
  assert.deepEqual(result, {
    reply: "Возьмите морковь.",
    cart: [{ id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 2 }],
  });
});

Deno.test("cart-reply: name and price come from the catalog, not the model", () => {
  const result = parseCartReply(
    'КОРЗИНА: [{"id": "carrots", "количество": 1, "name": "Фейк", "цена": 1}]',
    PRODUCTS,
  );
  assert.ok("cart" in result);
  assert.equal(result.cart[0].name, "Морковь");
  assert.equal(result.cart[0].priceKopecks, 5500);
});

Deno.test("cart-reply: without marker the whole text is the reply and it is a cartError", () => {
  const result = parseCartReply("  Морковь по 55 ₽ за кг  ", PRODUCTS);
  assert.deepEqual(result, {
    reply: "Морковь по 55 ₽ за кг",
    cartError: "Нет строки КОРЗИНА:",
  });
});

Deno.test("cart-reply: broken JSON rejects the cart", () => {
  const result = parseCartReply("Ок\nКОРЗИНА: [{id: carrots}]", PRODUCTS);
  assert.equal(result.reply, "Ок");
  assert.ok("cartError" in result);
});

Deno.test("cart-reply: wrong shape rejects the cart", () => {
  for (
    const json of [
      '{"id": "carrots"}',
      '"carrots"',
      "null",
      '[{"id": 1}]',
      '[{"количество": 2}]',
    ]
  ) {
    const result = parseCartReply(`Ок\nКОРЗИНА: ${json}`, PRODUCTS);
    assert.ok("cartError" in result, json);
  }
});

Deno.test("cart-reply: quantity must be a positive integer", () => {
  for (const qty of [0, -1, 1.5, "2"]) {
    const result = parseCartReply(
      `КОРЗИНА: [{"id": "carrots", "количество": ${JSON.stringify(qty)} }]`,
      PRODUCTS,
    );
    assert.ok("cartError" in result, String(qty));
  }
});

Deno.test("cart-reply: unknown id rejects the cart", () => {
  const result = parseCartReply(
    'КОРЗИНА: [{"id": "unicorn", "количество": 1}]',
    PRODUCTS,
  );
  assert.ok("cartError" in result);
});

Deno.test("cart-reply: quantity above stock rejects the cart", () => {
  const result = parseCartReply(
    'КОРЗИНА: [{"id": "carrots", "количество": 51}]',
    PRODUCTS,
  );
  assert.ok("cartError" in result);
});

Deno.test("cart-reply: one bad line rejects the whole cart, nothing is dropped", () => {
  const result = parseCartReply(
    'Ок\nКОРЗИНА: [{"id": "carrots", "количество": 2}, {"id": "unicorn", "количество": 1}]',
    PRODUCTS,
  );
  assert.ok("cartError" in result);
  assert.ok(!("cart" in result));
});

Deno.test("cart-line: exactly «Морковь × 2 — 110 ₽» with a non-breaking space before ₽", () => {
  const line: CartLine = {
    id: "carrots",
    name: "Морковь",
    priceKopecks: 5500,
    qty: 2,
  };
  assert.equal(cartLineText(line), "Морковь × 2 — 110\u00A0₽");
});

Deno.test("cart: addMany grows existing lines and appends new ones", () => {
  const existing: CartLine = {
    id: "milk",
    name: "Молоко",
    priceKopecks: 9900,
    qty: 1,
  };
  const items: CartLine[] = [
    { id: "milk", name: "Молоко", priceKopecks: 9900, qty: 2 },
    { id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 3 },
  ];
  assert.deepEqual(addMany([existing], items), [
    { id: "milk", name: "Молоко", priceKopecks: 9900, qty: 3 },
    { id: "carrots", name: "Морковь", priceKopecks: 5500, qty: 3 },
  ]);
});
