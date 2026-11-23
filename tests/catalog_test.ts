import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { catalogText } from "../lib/catalog.ts";

describe("catalogText", () => {
  it("two products → two lines", () => {
    const products = [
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
    const text = catalogText(products);
    const lines = text.split("\n");
    assert.strictEqual(lines.length, 2);
    assert.strictEqual(
      lines[0],
      "beetroot | Свёкла | 1 кг | 59 ₽ | остаток 40",
    );
    assert.strictEqual(
      lines[1],
      "cabbage | Капуста | 1 кг | 39 ₽ | остаток 30",
    );
  });

  it("5900 kopecks → 59 ₽", () => {
    const products = [
      { id: "x", name: "Y", unit: "1 кг", priceKopecks: 5900, stock: 10 },
    ];
    const text = catalogText(products);
    assert.ok(text.includes("59 ₽"));
  });
});
