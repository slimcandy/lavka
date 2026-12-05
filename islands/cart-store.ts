// Корзина на клиенте: сигналы + localStorage. На сервере localStorage нет,
// поэтому при SSR корзина пустая и подтянется при гидрации.

import { effect, signal } from "@preact/signals";
import {
  addToCart,
  type CartLine,
  changeQty,
  isCartId,
  newCartId,
  nextCartId,
} from "../lib/cart.ts";

const STORAGE_KEY = "lavka.cart";
const CART_ID_KEY = "lavka.cart.id";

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

// Номер корзины: при загрузке нет его или он испорчен — создаём и сохраняем
// сразу, даже если корзина уже с товарами. Перезагрузка страницу номер не
// меняет: покупатель называет его поддержке
function loadCartId(): string {
  try {
    const stored = localStorage.getItem(CART_ID_KEY);
    if (isCartId(stored)) return stored;
  } catch {
    // localStorage недоступен: создадим номер ниже
  }
  const id = newCartId();
  try {
    localStorage.setItem(CART_ID_KEY, id);
  } catch {
    // хранилище недоступно: номер живёт до конца вкладки
  }
  return id;
}

export const cartId = signal<string>(
  typeof localStorage !== "undefined" ? loadCartId() : "",
);

// Была ли корзина с товарами: номер заменяется только в момент, когда
// корзина с товарами становится пустой
let hadItems = typeof localStorage !== "undefined" && cart.value.length > 0;

if (typeof localStorage !== "undefined") {
  effect(() => {
    const lines = cart.value;
    const hasItems = lines.length > 0;
    const id = nextCartId(cartId.value, hadItems && !hasItems);
    hadItems = hasItems;
    if (id !== cartId.value) cartId.value = id;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    localStorage.setItem(CART_ID_KEY, cartId.value);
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
