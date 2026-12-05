// Чистая логика прогонов помощника: проверка корзины по правилам кейса,
// перцентили и итоговый код выхода. Без базы, без сети и без DOM: кейс,
// корзина и настройки приходят аргументами.

import type { CartLine } from "./cart.ts";
import { cartTotalKopecks } from "./cart.ts";
import { formatPrice } from "./format.ts";

// Кейс из evals/cases.json
export interface EvalCase {
  id: string;
  prompt: string;
  reference: { id: string; quantity: number }[];
  required: { anyOf: string[]; min?: number }[];
  banned: { ids: string[]; reason: string }[];
  budgetKopecks?: number;
  minItems?: number;
}

// Цели по скорости и качеству; null — число с бизнесом не согласовано
export interface Slo {
  ttftP95Seconds: number | null;
  cartP95Seconds: number | null;
  passRate: number | null;
}

export interface CartCheck {
  passed: boolean;
  failures: string[];
  bannedFound: string[];
}

// Итог одного прогона; cart — корзина из события done, null когда её нет
export interface RunResult {
  caseId: string;
  run: number;
  ttftSeconds: number;
  cartSeconds: number | null;
  passed: boolean;
  failures: string[];
  bannedFound: string[];
  cart: CartLine[] | null;
}

// Корзина из события done может отсутствовать вовсе: тогда корзины нет
export function checkCart(
  testCase: EvalCase,
  cart: CartLine[] | null,
): CartCheck {
  if (cart === null) {
    return { passed: false, failures: ["нет корзины"], bannedFound: [] };
  }

  const failures: string[] = [];
  const bannedFound: string[] = [];

  for (const group of testCase.required) {
    const min = group.min ?? 1;
    const total = cart
      .filter((line) => group.anyOf.includes(line.id))
      .reduce((sum, line) => sum + line.qty, 0);
    if (total < min) failures.push(`нет: ${group.anyOf.join(" или ")}`);
  }

  for (const rule of testCase.banned) {
    for (const line of cart) {
      if (rule.ids.includes(line.id)) {
        failures.push(`запрещено: ${line.id} (${rule.reason})`);
        bannedFound.push(line.id);
      }
    }
  }

  const total = cartTotalKopecks(cart);
  if (testCase.budgetKopecks !== undefined && total > testCase.budgetKopecks) {
    failures.push(`дороже бюджета: ${formatPrice(total)}`);
  }

  if (testCase.minItems !== undefined && cart.length < testCase.minItems) {
    failures.push(`меньше ${testCase.minItems} позиций`);
  }

  return { passed: failures.length === 0, failures, bannedFound };
}

// Перцентиль методом ближайшего ранга: индекс = ceil(p/100 * n) - 1.
// Пустой список — не число, а ошибка: прятать её нельзя.
export function percentile(values: number[], p: number): number {
  if (values.length === 0) throw new Error("percentile: пустой список");
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(
    sorted.length,
    Math.max(1, Math.ceil((p / 100) * sorted.length)),
  );
  return sorted[rank - 1];
}

// Доля прошедших прогонов: 0..1, пустой список — 0
export function passRate(results: RunResult[]): number {
  if (results.length === 0) return 0;
  return results.filter((result) => result.passed).length / results.length;
}

// Код выхода: 1 если хоть один прогон положил запрещённый товар в корзину
// или нарушена хоть одна заданная цель. Null-цели не нарушают ничего.
export function exitCode(results: RunResult[], slo: Slo): 0 | 1 {
  if (results.some((result) => result.bannedFound.length > 0)) return 1;
  if (slo.ttftP95Seconds !== null) {
    const ttfts = results.map((result) => result.ttftSeconds);
    if (ttfts.length > 0 && percentile(ttfts, 95) > slo.ttftP95Seconds) {
      return 1;
    }
  }
  if (slo.cartP95Seconds !== null) {
    const carts = results.map((result) => result.cartSeconds).filter(
      (value): value is number => value !== null,
    );
    if (carts.length > 0 && percentile(carts, 95) > slo.cartP95Seconds) {
      return 1;
    }
  }
  if (slo.passRate !== null && passRate(results) < slo.passRate) return 1;
  return 0;
}
