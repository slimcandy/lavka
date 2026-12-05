import { PlusIcon } from "../components/icons.tsx";
import { addItem } from "./cart-store.ts";

interface Props {
  id: string;
  name: string;
  priceKopecks: number;
}

export default function AddToCart({ id, name, priceKopecks }: Props) {
  return (
    <button
      type="button"
      data-testid="add-to-cart"
      class="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900"
      onClick={() => addItem(id, name, priceKopecks)}
    >
      <PlusIcon />
      В корзину
    </button>
  );
}
