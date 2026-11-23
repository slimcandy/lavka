import { define } from "../utils.ts";
import AddToCartButton from "../islands/AddToCartButton.tsx";
import HeaderCounter from "../islands/HeaderCounter.tsx";
import CartPanel from "../islands/CartPanel.tsx";
import ChatWindow from "../islands/ChatWindow.tsx";
import { formatPrice } from "../lib/utils.ts";
import { DatabaseSync } from "node:sqlite";

// Порядок категорий
const categories = [
  { key: "vegetables", heading: "Овощи", emoji: "🥕" },
  { key: "meat", heading: "Мясо", emoji: "🥩" },
  { key: "dairy", heading: "Молочное", emoji: "🥛" },
  { key: "grocery", heading: "Бакалея", emoji: "🌾" },
  { key: "bakery", heading: "Хлеб", emoji: "🍞" },
] as const;

// Тип продукта из базы данных
interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  price_kopecks: number;
  image: string;
}

// Преобразование строки из SQLite в строку JS
function sqlStr(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Uint8Array) return new TextDecoder().decode(val);
  return String(val ?? "");
}

export default define.page(function Home(_ctx) {
  const db = new DatabaseSync("data/lavka.db");
  const rawProducts = db
    .prepare(
      `SELECT id, name, category, unit, price_kopecks, image FROM products ORDER BY
      CASE category
        WHEN 'vegetables' THEN 1
        WHEN 'meat' THEN 2
        WHEN 'dairy' THEN 3
        WHEN 'grocery' THEN 4
        WHEN 'bakery' THEN 5
      END, name`,
    )
    .all();
  db.close();

  // Преобразование типов
  const products: Product[] = rawProducts.map((row) => ({
    id: sqlStr(row.id),
    name: sqlStr(row.name),
    category: sqlStr(row.category),
    unit: sqlStr(row.unit),
    price_kopecks: Number(row.price_kopecks),
    image: sqlStr(row.image),
  }));

  // Группировка по категориям
  const grouped: Record<string, Product[]> = {};
  for (const p of products) {
    const cat = p.category;
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(p);
  }

  return (
    <div class="min-h-screen bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      {/* Шапка */}
      <header class="sticky top-0 z-30 bg-white/90 dark:bg-gray-950/90 backdrop-blur-sm border-b border-gray-200 dark:border-gray-800">
        <div class="max-w-screen-xl mx-auto px-4 py-3 flex items-center justify-between">
          <h1 class="text-xl font-bold">
            <span aria-hidden="true">🧺</span>Лавка
          </h1>
          <HeaderCounter />
        </div>
      </header>

      {/* Основной контент */}
      <div class="max-w-screen-xl mx-auto px-4 py-6">
        <div class="flex flex-col lg:flex-row gap-8">
          {/* Каталог */}
          <main class="flex-1">
            {categories.map((cat) => {
              const items = grouped[cat.key] ?? [];
              if (items.length === 0) return null;
              return (
                <section key={cat.key} class="mb-8">
                  <h2 class="text-lg font-semibold mb-4">
                    <span aria-hidden="true">{cat.emoji}</span>
                    {cat.heading}
                  </h2>
                  <div class="grid grid-cols-2 md:grid-cols-3 gap-4">
                    {items.map((product) => (
                      <div
                        key={product.id}
                        data-testid="product-card"
                        data-product-id={product.id}
                        class="flex flex-col bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden"
                      >
                        <div class="aspect-square overflow-hidden bg-gray-100 dark:bg-gray-800">
                          <img
                            src={product.image}
                            alt={product.name}
                            class="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                        <div class="flex flex-col p-3 flex-1">
                          <h3 class="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">
                            {product.name}
                          </h3>
                          <p class="text-xs text-gray-500 dark:text-gray-400 mb-2">
                            {product.unit}
                          </p>
                          <p class="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-3">
                            {formatPrice(product.price_kopecks)}
                          </p>
                          <div class="mt-auto">
                            <AddToCartButton
                              productId={product.id}
                              name={product.name}
                              priceKopecks={product.price_kopecks}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </main>

          {/* Корзина (sidebar на широких экранах) */}
          <aside class="hidden lg:block w-72 flex-shrink-0">
            <div class="sticky top-20 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
              <CartPanel />
            </div>
          </aside>
        </div>
      </div>

      {/* Мобильная корзина под каталогом */}
      <div class="lg:hidden px-4 pb-24">
        <div class="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
          <CartPanel />
        </div>
      </div>

      {/* Подвал */}
      <footer class="px-4 py-4 text-center text-xs text-gray-500 dark:text-gray-400 border-t border-gray-200 dark:border-gray-800">
        Фото: Wikimedia Commons{" "}
        <a
          href="/credits"
          class="underline hover:text-gray-700 dark:hover:text-gray-300"
        >
          авторы и лицензии
        </a>
      </footer>

      {/* Окно чата */}
      <ChatWindow />
    </div>
  );
});
