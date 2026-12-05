import { MinusIcon, PlusIcon } from "../components/icons.tsx";
import { cart, cartId, decItem, incItem } from "./cart-store.ts";
import { cartTotalKopecks } from "../lib/cart.ts";
import { formatPrice } from "../lib/format.ts";

export default function CartPanel() {
  const lines = cart.value;
  // Номер появляется после гидрации: на сервере localStorage нет
  const id = cartId.value;
  return (
    <section
      data-testid="cart-panel"
      class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
      aria-label="Корзина"
    >
      <h2 class="mb-3 text-lg font-bold">Корзина</h2>
      {id !== "" && (
        <p
          data-testid="cart-id"
          class="mb-2 text-sm text-gray-600 dark:text-gray-400"
        >
          Корзина № {id}
        </p>
      )}
      {lines.length === 0
        ? <p class="text-gray-600 dark:text-gray-400">Корзина пуста</p>
        : (
          <ul class="divide-y divide-gray-200 dark:divide-gray-800">
            {lines.map((line) => (
              <li
                key={line.id}
                data-testid="cart-line"
                data-product-id={line.id}
                class="flex items-center justify-between gap-2 py-3"
              >
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">{line.name}</p>
                  <p class="text-sm text-gray-600 dark:text-gray-400">
                    {formatPrice(line.priceKopecks * line.qty)}
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    data-testid="cart-dec"
                    aria-label={`Уменьшить количество: ${line.name}`}
                    class="rounded-md border border-gray-200 p-1.5 hover:bg-gray-200 focus-visible:ring-2 focus-visible:ring-emerald-700 dark:border-gray-800 dark:hover:bg-gray-800"
                    onClick={() => decItem(line.id)}
                  >
                    <MinusIcon />
                  </button>
                  <span class="w-8 text-center text-sm font-medium">
                    {line.qty}
                  </span>
                  <button
                    type="button"
                    data-testid="cart-inc"
                    aria-label={`Увеличить количество: ${line.name}`}
                    class="rounded-md border border-gray-200 p-1.5 hover:bg-gray-200 focus-visible:ring-2 focus-visible:ring-emerald-700 dark:border-gray-800 dark:hover:bg-gray-800"
                    onClick={() => incItem(line.id)}
                  >
                    <PlusIcon />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      <div
        data-testid="cart-total"
        class="mt-3 flex items-center justify-between border-t border-gray-200 pt-3 font-bold dark:border-gray-800"
      >
        <span>Итого</span>
        <span>{formatPrice(cartTotalKopecks(lines))}</span>
      </div>
    </section>
  );
}
