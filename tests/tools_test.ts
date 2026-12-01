import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AddArgs, pickItem, SearchArgs, searchText } from "../lib/tools.ts";

const PRODUCTS = [
  {
    id: "beetroot",
    name: "Свёкла",
    unit: "1 кг",
    priceKopecks: 5900,
    stock: 40,
  },
  {
    id: "chicken-breast",
    name: "Куриное филе",
    unit: "500 г",
    priceKopecks: 45000,
    stock: 5,
  },
  {
    id: "chicken-thighs",
    name: "Куриные бёдра",
    unit: "1 кг",
    priceKopecks: 35000,
    stock: 0,
  },
];

describe("searchText", () => {
  it('queries ["свекл", "свёкл"] contains beetroot line', () => {
    const result = searchText(PRODUCTS, { queries: ["свекл", "свёкл"] });
    assert.ok(result.includes("beetroot | Свёкла"));
    assert.ok(result.includes("остаток 40"));
  });

  it('queries ["КУРИН"] contains both chicken ids', () => {
    const result = searchText(PRODUCTS, { queries: ["КУРИН"] });
    assert.ok(result.includes("chicken-breast"));
    assert.ok(result.includes("chicken-thighs"));
  });

  it('queries ["свекл"] only (no ё replacement) → nothing found', () => {
    const result = searchText(PRODUCTS, { queries: ["свекл"] });
    assert.ok(result.startsWith("Ничего не найдено"));
  });

  it('queries ["борщ"] → nothing found', () => {
    const result = searchText(PRODUCTS, { queries: ["борщ"] });
    assert.ok(result.startsWith("Ничего не найдено"));
  });
});

describe("pickItem", () => {
  it("beetroot, quantity 2 → correct CartItem", () => {
    const item = pickItem(PRODUCTS, { id: "beetroot", quantity: 2 });
    assert.strictEqual(item.productId, "beetroot");
    assert.strictEqual(item.name, "Свёкла");
    assert.strictEqual(item.priceKopecks, 5900);
    assert.strictEqual(item.quantity, 2);
  });

  it("chicken-breast, quantity 6 → throws stock error", () => {
    assert.throws(
      () => pickItem(PRODUCTS, { id: "chicken-breast", quantity: 6 }),
      /Не хватает на складе: chicken-breast, остаток 5\./,
    );
  });

  it('id "kohlrabi" → throws not found error', () => {
    let caught: Error | undefined;
    try {
      pickItem(PRODUCTS, { id: "kohlrabi", quantity: 1 });
    } catch (e) {
      caught = e as Error;
    }
    assert.ok(caught instanceof Error);
    assert.ok(caught!.message.includes("kohlrabi"));
  });
});

describe("SearchArgs validation", () => {
  it("rejects empty queries", () => {
    const result = SearchArgs.safeParse({ queries: [] });
    assert.strictEqual(result.success, false);
  });

  it("rejects 11 queries", () => {
    const result = SearchArgs.safeParse({
      queries: Array.from({ length: 11 }, (_, i) => `q${i}`),
    });
    assert.strictEqual(result.success, false);
  });
});

describe("AddArgs validation", () => {
  it("rejects quantity 0", () => {
    const result = AddArgs.safeParse({ id: "x", quantity: 0 });
    assert.strictEqual(result.success, false);
  });

  it("rejects quantity 1.5", () => {
    const result = AddArgs.safeParse({ id: "x", quantity: 1.5 });
    assert.strictEqual(result.success, false);
  });
});
