// Чистые функции для работы с корзиной
// Возвращают новый массив, не мутируя исходный

export interface CartItem {
  productId: string;
  name: string;
  priceKopecks: number;
  quantity: number;
}

// Добавить товар в корзину (увеличить количество на 1)
export function addToCart(
  cart: CartItem[],
  productId: string,
  name: string,
  priceKopecks: number,
): CartItem[] {
  const existing = cart.find((item) => item.productId === productId);
  if (existing) {
    return cart.map((item) =>
      item.productId === productId
        ? { ...item, quantity: item.quantity + 1 }
        : item
    );
  }
  return [...cart, { productId, name, priceKopecks, quantity: 1 }];
}

// Установить количество товара
export function setQuantity(
  cart: CartItem[],
  productId: string,
  quantity: number,
): CartItem[] {
  if (quantity <= 0) {
    return cart.filter((item) => item.productId !== productId);
  }
  return cart.map((item) =>
    item.productId === productId ? { ...item, quantity } : item
  );
}

// Уменьшить количество на 1 (если > 0, иначе удалить)
export function decrementQuantity(
  cart: CartItem[],
  productId: string,
): CartItem[] {
  const item = cart.find((i) => i.productId === productId);
  if (!item) return cart;
  if (item.quantity <= 1) {
    return cart.filter((i) => i.productId !== productId);
  }
  return cart.map((i) =>
    i.productId === productId ? { ...i, quantity: i.quantity - 1 } : i
  );
}

// Общая сумма в копееках
export function totalKopecks(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.priceKopecks * item.quantity, 0);
}

// Общее количество товаров
export function totalItems(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}
