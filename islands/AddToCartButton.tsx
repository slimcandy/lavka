import { addToCart } from "../lib/cart.ts";
import { cartSignal } from "./cart-store.ts";
import { PlusIcon } from "../components/icons.tsx";

interface Props {
  productId: string;
  name: string;
  priceKopecks: number;
}

export default function AddToCartButton(
  { productId, name, priceKopecks }: Props,
) {
  function handleClick() {
    cartSignal.value = addToCart(
      cartSignal.value,
      productId,
      name,
      priceKopecks,
    );
  }

  return (
    <button
      type="button"
      data-testid="add-to-cart"
      class="w-full mt-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
      onClick={handleClick}
    >
      <PlusIcon aria-hidden="true" />
      В корзину
    </button>
  );
}
