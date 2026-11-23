import { signal } from "@preact/signals";
import { type CartItem } from "../lib/cart.ts";

// Восстановление корзины из localStorage
function loadCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("lavka.cart");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

// Сигнал корзины
export const cartSignal = signal<CartItem[]>(loadCart());

// Сохранение в localStorage при изменении
cartSignal.subscribe((cart) => {
  if (typeof window !== "undefined") {
    localStorage.setItem("lavka.cart", JSON.stringify(cart));
  }
});
