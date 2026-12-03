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
    priceKopecks: 32000,
    stock: 0,
  },
];

describe("searchText", () => {
  it("queries ['свекл', 'свёкл'] contains beetroot line", () => {
    const result = searchText(PRODUCTS, { queries: ["свекл", "свёкл"] });
    assert.ok(result.includes("beetroot | Свёкла"));
    assert.ok(result.includes("остаток 40"));
  });

  it("queries ['КУРИН'] contains both chicken ids", () => {
    const result = searchText(PRODUCTS, { queries: ["КУРИН"] });
    assert.ok(result.includes("chicken-breast"));
    assert.ok(result.includes("chicken-thighs"));
  });

  it("queries ['свекл'] (with е, name has ё) starts with 'Ничего не найдено'", () => {
    const result = searchText(PRODUCTS, { queries: ["свекл"] });
    assert.ok(result.startsWith("Ничего не найдено"));
  });

  it("queries ['борщ'] starts with 'Ничего не найдено'", () => {
    const result = searchText(PRODUCTS, { queries: ["борщ"] });
    assert.ok(result.startsWith("Ничего не найдено"));
  });
});

describe("pickItem", () => {
  it("beetroot quantity 2 returns correct item", () => {
    const item = pickItem(PRODUCTS, { id: "beetroot", quantity: 2 });
    assert.strictEqual(item.productId, "beetroot");
    assert.strictEqual(item.name, "Свёкла");
    assert.strictEqual(item.priceKopecks, 5900);
    assert.strictEqual(item.quantity, 2);
  });

  it("chicken-breast quantity 6 throws 'Не хватает на складе'", () => {
    assert.throws(
      () => pickItem(PRODUCTS, { id: "chicken-breast", quantity: 6 }),
      (err: unknown) =>
        err instanceof Error &&
        err.message === "Не хватает на складе: chicken-breast, остаток 5.",
    );
  });

  it("id 'kohlrabi' throws and message contains 'kohlrabi'", () => {
    assert.throws(
      () => pickItem(PRODUCTS, { id: "kohlrabi", quantity: 1 }),
      (err: unknown) =>
        err instanceof Error && err.message.includes("kohlrabi"),
    );
  });
});

describe("SearchArgs", () => {
  it("rejects { queries: [] }", () => {
    assert.throws(() => SearchArgs.parse({ queries: [] }));
  });

  it("rejects 11 queries", () => {
    assert.throws(() => SearchArgs.parse({ queries: Array(11).fill("x") }));
  });
});

describe("AddArgs", () => {
  it("rejects quantity 0", () => {
    assert.throws(() => AddArgs.parse({ id: "x", quantity: 0 }));
  });

  it("rejects quantity 1.5", () => {
    assert.throws(() => AddArgs.parse({ id: "x", quantity: 1.5 }));
  });
});
