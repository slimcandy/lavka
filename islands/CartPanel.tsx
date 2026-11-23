import { cartSignal } from "./cart-store.ts";
import { setQuantity, totalKopecks } from "../lib/cart.ts";
import { formatPrice } from "../lib/utils.ts";
import { MinusIcon, PlusIcon } from "../components/icons.tsx";

export default function CartPanel() {
  const cart = cartSignal.value;

  if (cart.length === 0) {
    return (
      <div
        data-testid="cart-panel"
        class="p-4 text-center text-gray-500 dark:text-gray-400"
      >
        Корзина пуста
      </div>
    );
  }

  return (
    <div
      data-testid="cart-panel"
      class="p-4 space-y-3"
    >
      {cart.map((item) => (
        <div
          key={item.productId}
          data-testid="cart-line"
          data-product-id={item.productId}
          class="flex flex-col gap-2"
        >
          <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
            {item.name}
          </span>
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <button
                type="button"
                data-testid="cart-dec"
                aria-label={`Уменьшить количество: ${item.name}`}
                class="w-7 h-7 flex items-center justify-center rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 focus-visible:ring-2 focus-visible:ring-emerald-500"
                onClick={() => {
                  cartSignal.value = setQuantity(
                    cartSignal.value,
                    item.productId,
                    item.quantity - 1,
                  );
                }}
              >
                <MinusIcon aria-hidden="true" class="w-4 h-4" />
              </button>
              <span class="w-6 text-center text-sm text-gray-900 dark:text-gray-100">
                {item.quantity}
              </span>
              <button
                type="button"
                data-testid="cart-inc"
                aria-label={`Увеличить количество: ${item.name}`}
                class="w-7 h-7 flex items-center justify-center rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 focus-visible:ring-2 focus-visible:ring-emerald-500"
                onClick={() => {
                  cartSignal.value = setQuantity(
                    cartSignal.value,
                    item.productId,
                    item.quantity + 1,
                  );
                }}
              >
                <PlusIcon aria-hidden="true" class="w-4 h-4" />
              </button>
            </div>
            <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
              {formatPrice(item.priceKopecks * item.quantity)}
            </span>
          </div>
        </div>
      ))}
      <hr class="border-gray-200 dark:border-gray-800" />
      <div class="flex justify-between items-center">
        <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
          Итого
        </span>
        <span
          data-testid="cart-total"
          class="text-lg font-bold text-gray-900 dark:text-gray-100"
        >
          {formatPrice(totalKopecks(cart))}
        </span>
      </div>
    </div>
  );
}
