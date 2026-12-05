// Корзина на клиенте: сигналы + localStorage. На сервере localStorage нет,
// поэтому при SSR корзина пустая и подтянется при гидрации.

import { effect, signal } from "@preact/signals";
import { addToCart, type CartLine, changeQty } from "../lib/cart.ts";

const STORAGE_KEY = "lavka.cart";

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((line) =>
      line && typeof line.id === "string" && typeof line.qty === "number"
    );
  } catch {
    return [];
  }
}

export const cart = signal<CartLine[]>(
  typeof localStorage !== "undefined" ? load() : [],
);

if (typeof localStorage !== "undefined") {
  effect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart.value));
  });
}

export function addItem(
  id: string,
  name: string,
  priceKopecks: number,
): void {
  cart.value = addToCart(cart.value, id, name, priceKopecks);
}

export function incItem(id: string): void {
  cart.value = changeQty(cart.value, id, 1);
}

export function decItem(id: string): void {
  cart.value = changeQty(cart.value, id, -1);
}
