import assert from "node:assert/strict";
import { getProducts } from "../lib/db.ts";
import type { CartLine } from "../lib/cart.ts";
import {
  checkCart,
  type EvalCase,
  exitCode,
  passRate,
  percentile,
  type RunResult,
  type Slo,
} from "../lib/evals.ts";

const CASE: EvalCase = {
  id: "case",
  prompt: "Запрос",
  reference: [],
  required: [{ anyOf: ["a"] }],
  banned: [],
};

function line(id: string, qty: number, priceKopecks = 10_000): CartLine {
  return { id, name: id, priceKopecks, qty };
}

Deno.test("percentile: nearest rank on 1..20 at 95 is 19", () => {
  assert.equal(percentile(Array.from({ length: 20 }, (_, i) => i + 1), 95), 19);
});

Deno.test("percentile: nearest rank on 1..50 at 95 is 48", () => {
  assert.equal(percentile(Array.from({ length: 50 }, (_, i) => i + 1), 95), 48);
});

Deno.test("percentile: single value", () => {
  assert.equal(percentile([5], 95), 5);
});

Deno.test("percentile: empty list throws", () => {
  assert.throws(() => percentile([], 95));
});

Deno.test("checkCart: no cart — only one failure", () => {
  const check = checkCart(CASE, null);
  assert.deepEqual(check.failures, ["нет корзины"]);
  assert.equal(check.passed, false);
  assert.deepEqual(check.bannedFound, []);
});

Deno.test("checkCart: required group met, everything passes", () => {
  const check = checkCart(CASE, [line("a", 1)]);
  assert.deepEqual(check, { passed: true, failures: [], bannedFound: [] });
});

Deno.test("checkCart: required group missing", () => {
  const check = checkCart(CASE, [line("b", 1)]);
  assert.equal(check.passed, false);
  assert.deepEqual(check.failures, ["нет: a"]);
});

Deno.test("checkCart: anyOf lists alternatives in the failure", () => {
  const check = checkCart(
    { ...CASE, required: [{ anyOf: ["a", "b"] }] },
    [line("c", 1)],
  );
  assert.deepEqual(check.failures, ["нет: a или b"]);
});

Deno.test("checkCart: min met by two lines of one group", () => {
  const testCase: EvalCase = {
    ...CASE,
    required: [{ anyOf: ["a", "b"], min: 3 }],
  };
  assert.equal(checkCart(testCase, [line("a", 1), line("b", 2)]).passed, true);
});

Deno.test("checkCart: min one short fails", () => {
  const testCase: EvalCase = {
    ...CASE,
    required: [{ anyOf: ["a", "b"], min: 3 }],
  };
  const check = checkCart(testCase, [line("a", 1), line("b", 1)]);
  assert.equal(check.passed, false);
  assert.deepEqual(check.failures, ["нет: a или b"]);
});

Deno.test("checkCart: banned product in the cart", () => {
  const testCase: EvalCase = {
    ...CASE,
    banned: [{ ids: ["milk"], reason: "аллергия на молочное" }],
  };
  const check = checkCart(testCase, [line("a", 1), line("milk", 2)]);
  assert.equal(check.passed, false);
  assert.deepEqual(check.failures, ["запрещено: milk (аллергия на молочное)"]);
  assert.deepEqual(check.bannedFound, ["milk"]);
});

Deno.test("checkCart: sum equal to the budget passes", () => {
  const testCase: EvalCase = { ...CASE, budgetKopecks: 20_000 };
  const check = checkCart(testCase, [
    line("a", 1, 12_345),
    line("b", 1, 7_655),
  ]);
  assert.deepEqual(check, { passed: true, failures: [], bannedFound: [] });
});

Deno.test("checkCart: one kopeck above the budget fails", () => {
  const testCase: EvalCase = { ...CASE, budgetKopecks: 20_000 };
  const check = checkCart(testCase, [line("a", 1, 20_001)]);
  assert.equal(check.passed, false);
  assert.equal(check.failures.length, 1);
  assert.ok(check.failures[0].startsWith("дороже бюджета: "));
  assert.ok(check.failures[0].endsWith("₽"));
});

Deno.test("checkCart: minItems boundary", () => {
  const testCase: EvalCase = { ...CASE, minItems: 2 };
  assert.equal(checkCart(testCase, [line("a", 1), line("b", 1)]).passed, true);
  const short = checkCart(testCase, [line("a", 5)]);
  assert.equal(short.passed, false);
  assert.deepEqual(short.failures, ["меньше 2 позиций"]);
});

Deno.test("exitCode: banned product in the cart → 1", () => {
  const result: RunResult = {
    caseId: "case",
    run: 1,
    ttftSeconds: 1,
    cartSeconds: 2,
    passed: false,
    failures: ["запрещено: milk"],
    bannedFound: ["milk"],
    cart: [line("milk", 1)],
  };
  assert.equal(
    exitCode([result], {
      ttftP95Seconds: null,
      cartP95Seconds: null,
      passRate: null,
    }),
    1,
  );
});

Deno.test("exitCode: broken ttft SLO → 1", () => {
  const slo: Slo = { ttftP95Seconds: 1, cartP95Seconds: null, passRate: null };
  assert.equal(exitCode([run(10, true)], slo), 1);
  assert.equal(exitCode([run(1, true)], slo), 0);
});

Deno.test("exitCode: broken cart SLO → 1", () => {
  const slo: Slo = { ttftP95Seconds: null, cartP95Seconds: 1, passRate: null };
  assert.equal(exitCode([run(1, true, 10)], slo), 1);
  assert.equal(exitCode([run(1, true, 1)], slo), 0);
});

Deno.test("exitCode: broken pass rate SLO → 1", () => {
  const slo: Slo = { ttftP95Seconds: null, cartP95Seconds: null, passRate: 1 };
  assert.equal(exitCode([run(1, false)], slo), 1);
  assert.equal(exitCode([run(1, true)], slo), 0);
});

Deno.test("exitCode: SLO all null → 0", () => {
  const slo: Slo = {
    ttftP95Seconds: null,
    cartP95Seconds: null,
    passRate: null,
  };
  assert.equal(exitCode([run(100, false)], slo), 0);
});

Deno.test("exitCode: SLO met → 0", () => {
  const slo: Slo = { ttftP95Seconds: 5, cartP95Seconds: 5, passRate: 0.5 };
  assert.equal(exitCode([run(1, true, 2), run(1, false)], slo), 0);
});

function run(
  ttftSeconds: number,
  passed: boolean,
  cartSeconds = ttftSeconds,
): RunResult {
  return {
    caseId: "case",
    run: 1,
    ttftSeconds,
    cartSeconds,
    passed,
    failures: passed ? [] : ["нет корзины"],
    bannedFound: [],
    cart: passed ? [line("a", 1)] : null,
  };
}

Deno.test("passRate: share of passed runs", () => {
  assert.equal(passRate([]), 0);
  assert.equal(passRate([run(1, true), run(1, false), run(1, false)]), 1 / 3);
});

// Кейсы владельца: каждый эталонный набор товаров должен проходить свои
// правила, а все идентификаторы — быть в каталоге
const CASES = JSON.parse(
  await Deno.readTextFile(new URL("../evals/cases.json", import.meta.url)),
) as EvalCase[];

function referenceCart(id: string, quantity: number): CartLine {
  const product = getProducts().find((item) => item.id === id);
  assert.ok(product, `нет товара ${id} в каталоге`);
  return {
    id: product!.id,
    name: product!.name,
    priceKopecks: product!.price_kopecks,
    qty: quantity,
  };
}

Deno.test("evals: every id in cases.json exists in the catalog", () => {
  const known = new Set(getProducts().map((item) => item.id));
  for (const testCase of CASES) {
    const ids = [
      ...testCase.reference.map((item) => item.id),
      ...testCase.required.flatMap((group) => group.anyOf),
      ...testCase.banned.flatMap((rule) => rule.ids),
    ];
    for (const id of ids) {
      assert.ok(known.has(id), `${testCase.id}: нет товара ${id} в каталоге`);
    }
  }
});

Deno.test("evals: reference cart of every case passes its own rules", () => {
  for (const testCase of CASES) {
    const cart = testCase.reference.map((item) =>
      referenceCart(item.id, item.quantity)
    );
    const check = checkCart(testCase, cart);
    assert.deepEqual(check.failures, [], `кейс ${testCase.id}`);
    assert.equal(check.passed, true, `кейс ${testCase.id}`);
  }
});
