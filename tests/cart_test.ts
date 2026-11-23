import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addItems,
  addToCart,
  CartItem,
  setQuantity,
  totalKopecks,
} from "../lib/cart.ts";

describe("cart", () => {
  it("добавляет товар в пустую корзину", () => {
    const cart: CartItem[] = [];
    const result = addToCart(cart, "a", "Товар", 1000);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].productId, "a");
    assert.strictEqual(result[0].quantity, 1);
  });

  it("увеличивает количество при повторном добавлении", () => {
    const cart: CartItem[] = [{
      productId: "a",
      name: "Товар",
      priceKopecks: 1000,
      quantity: 2,
    }];
    const result = addToCart(cart, "a", "Товар", 1000);
    assert.strictEqual(result[0].quantity, 3);
  });

  it("устанавливает количество в 0 (удаляет товар)", () => {
    const cart: CartItem[] = [{
      productId: "a",
      name: "Товар",
      priceKopecks: 1000,
      quantity: 2,
    }];
    const result = setQuantity(cart, "a", 0);
    assert.strictEqual(result.length, 0);
  });

  it("считает общую сумму в копеек", () => {
    const cart: CartItem[] = [
      { productId: "a", name: "А", priceKopecks: 1000, quantity: 2 },
      { productId: "b", name: "Б", priceKopecks: 500, quantity: 3 },
    ];
    assert.strictEqual(totalKopecks(cart), 1000 * 2 + 500 * 3);
  });

  it("addItems adds to an existing line", () => {
    const cart: CartItem[] = [{
      productId: "a",
      name: "А",
      priceKopecks: 1000,
      quantity: 2,
    }];
    const items: CartItem[] = [{
      productId: "a",
      name: "А",
      priceKopecks: 1000,
      quantity: 3,
    }];
    const result = addItems(cart, items);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].quantity, 5);
  });

  it("addItems appends a new one", () => {
    const cart: CartItem[] = [{
      productId: "a",
      name: "А",
      priceKopecks: 1000,
      quantity: 2,
    }];
    const items: CartItem[] = [{
      productId: "b",
      name: "Б",
      priceKopecks: 500,
      quantity: 1,
    }];
    const result = addItems(cart, items);
    assert.strictEqual(result.length, 2);
    assert.strictEqual(result.find((i) => i.productId === "a")!.quantity, 2);
    assert.strictEqual(result.find((i) => i.productId === "b")!.quantity, 1);
  });
});
