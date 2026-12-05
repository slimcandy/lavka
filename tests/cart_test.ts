import assert from "node:assert/strict";
import {
  addToCart,
  CART_ID_ALPHABET,
  cartCount,
  type CartLine,
  cartTotalKopecks,
  changeQty,
  isCartId,
  newCartId,
  nextCartId,
  setQty,
} from "../lib/cart.ts";

const MILK: CartLine = {
  id: "milk",
  name: "Молоко 3,2%",
  priceKopecks: 9900,
  qty: 1,
};

Deno.test("cart: add creates a line with qty 1", () => {
  const lines = addToCart([], "milk", "Молоко 3,2%", 9900);
  assert.deepEqual(lines, [MILK]);
});

Deno.test("cart: add again increases qty of the same line", () => {
  const lines = addToCart([MILK], "milk", "Молоко 3,2%", 9900);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 2);
});

Deno.test("cart: add another product adds a second line", () => {
  const lines = addToCart([MILK], "bread", "Батон нарезной", 5900);
  assert.equal(lines.length, 2);
  assert.equal(cartCount(lines), 2);
});

Deno.test("cart: set quantity 0 removes the line", () => {
  const lines = setQty([MILK], "milk", 0);
  assert.deepEqual(lines, []);
});

Deno.test("cart: decrease to 0 removes the line", () => {
  const lines = changeQty([MILK], "milk", -1);
  assert.deepEqual(lines, []);
});

Deno.test("cart: set quantity keeps other lines", () => {
  const lines = setQty(
    [MILK, { id: "bread", name: "Батон", priceKopecks: 5900, qty: 1 }],
    "milk",
    3,
  );
  assert.equal(lines[0].qty, 3);
  assert.equal(lines[1].qty, 1);
});

Deno.test("cart: total sums price times qty", () => {
  const lines = [
    { id: "milk", name: "Молоко 3,2%", priceKopecks: 9900, qty: 2 },
    { id: "bread", name: "Батон нарезной", priceKopecks: 5900, qty: 1 },
  ];
  assert.equal(cartTotalKopecks(lines), 9900 * 2 + 5900);
});

// ---------- номер корзины ----------

Deno.test("cart id: new numbers match the alphabet and the length", () => {
  for (let i = 0; i < 200; i++) {
    const id = newCartId();
    assert.equal(id.length, 6);
    assert.ok(isCartId(id), id);
    for (const char of id) {
      assert.ok(CART_ID_ALPHABET.includes(char), char);
    }
  }
});

Deno.test("cart id: a seeded random picks from the alphabet", () => {
  // random всегда даёт ноль: номер из первых символов алфавита
  assert.equal(newCartId(() => 0), "AAAAAA");
  // random всегда даёт почти единицу: последний символ алфавита
  assert.equal(newCartId(() => 0.999999), "999999");
});

Deno.test("cart id: malformed numbers are rejected", () => {
  for (
    const bad of [
      "",
      "ABCDE",
      "ABCDEFG",
      "abc234",
      "AB01CI",
      "AB C34",
      234,
      null,
      undefined,
    ]
  ) {
    assert.ok(!isCartId(bad), JSON.stringify(bad));
  }
  assert.ok(isCartId("ABC234"));
  assert.ok(isCartId("999999"));
});

Deno.test("cart id: a saved number survives a load with an empty cart", () => {
  // пустая корзина при загрузке: номер остаётся прежним
  assert.equal(nextCartId("ABC234", false), "ABC234");
});

Deno.test("cart id: items becoming empty replaces the number", () => {
  const replaced = nextCartId("ABC234", true, () => 0);
  assert.notEqual(replaced, "ABC234");
  assert.ok(isCartId(replaced));
});

Deno.test("cart id: an empty cart staying empty keeps the number", () => {
  // корзина пуста и до, и после: justEmptied ложен, номер тот же
  assert.equal(nextCartId("ABC234", false), "ABC234");
});

Deno.test("cart id: a missing number is created even with items in the cart", () => {
  const id = nextCartId(null, false, () => 0.5);
  assert.ok(isCartId(id));
  // испорченный номер тоже заменяется
  assert.ok(isCartId(nextCartId("oops", true)));
});
