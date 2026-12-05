import assert from "node:assert/strict";
import {
  addToCart,
  cartCount,
  type CartLine,
  cartTotalKopecks,
  changeQty,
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
