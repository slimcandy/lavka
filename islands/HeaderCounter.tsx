import { cartSignal } from "./cart-store.ts";
import { totalItems } from "../lib/cart.ts";
import { pluralize } from "../lib/utils.ts";
import { CartIcon } from "../components/icons.tsx";

export default function HeaderCounter() {
  return (
    <span class="inline-flex items-center gap-1 text-sm font-medium text-gray-600 dark:text-gray-400">
      <CartIcon aria-hidden="true" class="w-5 h-5" />
      <span data-testid="cart-count">
        В корзине: {totalItems(cartSignal.value)}{" "}
        {pluralize(totalItems(cartSignal.value), [
          "товар",
          "товара",
          "товаров",
        ])}
      </span>
    </span>
  );
}
