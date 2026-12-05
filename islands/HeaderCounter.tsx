import { CartIcon } from "../components/icons.tsx";
import { cart } from "./cart-store.ts";
import { cartCount } from "../lib/cart.ts";
import { pluralWord } from "../lib/format.ts";

export default function HeaderCounter() {
  const count = cartCount(cart.value);
  const word = pluralWord(count, ["товар", "товара", "товаров"]);
  return (
    <div class="flex items-center gap-2 text-sm font-medium">
      <CartIcon />
      <span data-testid="cart-count">В корзине: {count} {word}</span>
    </div>
  );
}
