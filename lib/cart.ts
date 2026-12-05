// Чистая логика корзины: без DOM, без localStorage, легко тестировать.

import { formatPrice } from "./format.ts";

export interface CartLine {
  id: string;
  name: string;
  priceKopecks: number;
  qty: number;
}

export function addToCart(
  lines: CartLine[],
  id: string,
  name: string,
  priceKopecks: number,
): CartLine[] {
  const existing = lines.find((line) => line.id === id);
  if (existing) {
    return lines.map((line) =>
      line.id === id ? { ...line, qty: line.qty + 1 } : line
    );
  }
  return [...lines, { id, name, priceKopecks, qty: 1 }];
}

// Количество 0 удаляет позицию из корзины
// Складывает сразу несколько позиций: существующая строка растёт на qty, новая добавляется
export function addMany(
  lines: CartLine[],
  items: CartLine[],
): CartLine[] {
  let next = lines;
  for (const item of items) {
    const existing = next.find((line) => line.id === item.id);
    if (existing) {
      next = next.map((line) =>
        line.id === item.id ? { ...line, qty: line.qty + item.qty } : line
      );
    } else {
      next = [...next, item];
    }
  }
  return next;
}

export function setQty(lines: CartLine[], id: string, qty: number): CartLine[] {
  const next = qty < 0 ? 0 : qty;
  if (next === 0) return lines.filter((line) => line.id !== id);
  return lines.map((line) => line.id === id ? { ...line, qty: next } : line);
}

export function changeQty(
  lines: CartLine[],
  id: string,
  delta: number,
): CartLine[] {
  const line = lines.find((line) => line.id === id);
  if (!line) return lines;
  return setQty(lines, id, line.qty + delta);
}

// Сумма количеств: заголовок «В корзине: N товаров»
export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.qty, 0);
}

// Строка списка под ответом: «Морковь × 2 — 110 ₽» (пробел перед ₽ неразрывный).
export function cartLineText(line: CartLine): string {
  return `${line.name} × ${line.qty} — ${
    formatPrice(line.priceKopecks * line.qty)
  }`;
}

export function cartTotalKopecks(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.priceKopecks * line.qty, 0);
}

// ---------- номер корзины ----------
// Шесть символов без похожих друг на друга (нет I, O, 0, 1): номер диктуют
// телефону поддержки
export const CART_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CART_ID_LENGTH = 6;

export function isCartId(value: unknown): value is string {
  return typeof value === "string" && value.length === CART_ID_LENGTH &&
    [...value].every((char) => CART_ID_ALPHABET.includes(char));
}

// Новый номер; random подменяют тесты, в проде это Math.random
export function newCartId(random: () => number = Math.random): string {
  let id = "";
  for (let i = 0; i < CART_ID_LENGTH; i++) {
    id += CART_ID_ALPHABET[Math.floor(random() * CART_ID_ALPHABET.length)];
  }
  return id;
}

// Правило номера: текущий сохраняется, но только пока он верен и корзина не
// опустела из непустого (justEmptied). Нет номера или он испорчен — новый.
// Пустая корзина, оставшаяся пустой, номер сохраняет
export function nextCartId(
  current: string | null,
  justEmptied: boolean,
  random: () => number = Math.random,
): string {
  if (current !== null && isCartId(current) && !justEmptied) return current;
  return newCartId(random);
}
