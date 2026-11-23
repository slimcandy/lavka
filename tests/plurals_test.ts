import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pluralize } from "../lib/utils.ts";

describe("plurals", () => {
  const forms: [string, string, string] = ["товар", "товара", "товаров"];

  it("0 товаров", () => assert.strictEqual(pluralize(0, forms), "товаров"));
  it("1 товар", () => assert.strictEqual(pluralize(1, forms), "товар"));
  it("2 товара", () => assert.strictEqual(pluralize(2, forms), "товара"));
  it("5 товаров", () => assert.strictEqual(pluralize(5, forms), "товаров"));
  it("11 товаров", () => assert.strictEqual(pluralize(11, forms), "товаров"));
  it("21 товар", () => assert.strictEqual(pluralize(21, forms), "товар"));
  it("22 товара", () => assert.strictEqual(pluralize(22, forms), "товара"));
  it("25 товаров", () => assert.strictEqual(pluralize(25, forms), "товаров"));
  it("111 товаров", () => assert.strictEqual(pluralize(111, forms), "товаров"));
});
