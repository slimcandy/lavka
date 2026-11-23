import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatPrice } from "../lib/utils.ts";

describe("price format", () => {
  it("14900 копеек → 149 ₽", () => {
    const result = formatPrice(14900);
    // Intl.NumberFormat с currency=RUB использует неразрывный пробел между цифрами и символом валюты
    assert.strictEqual(result, "149\u00A0₽");
  });

  it("129000 копеек → 1 290 ₽", () => {
    const result = formatPrice(129000);
    // Intl.NumberFormat использует неразрывный пробел (non-breaking space)
    assert.strictEqual(result, "1\u00A0290\u00A0₽");
  });
});
