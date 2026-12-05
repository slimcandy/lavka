import { Head } from "fresh/runtime";
import { define } from "../utils.ts";
import { getProducts, type Product } from "../lib/db.ts";
import { formatPrice } from "../lib/format.ts";
import HeaderCounter from "../islands/HeaderCounter.tsx";
import CartPanel from "../islands/CartPanel.tsx";
import AddToCart from "../islands/AddToCart.tsx";
import ChatWindow from "../islands/ChatWindow.tsx";

const CATEGORIES = [
  { key: "vegetables", emoji: "🥕", title: "Овощи" },
  { key: "meat", emoji: "🥩", title: "Мясо" },
  { key: "dairy", emoji: "🥛", title: "Молочное" },
  { key: "grocery", emoji: "🌾", title: "Бакалея" },
  { key: "bakery", emoji: "🍞", title: "Хлеб" },
];

function ProductCard({ product }: { product: Product }) {
  return (
    <article
      data-testid="product-card"
      data-product-id={product.id}
      class="flex h-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
    >
      <img
        src={product.image}
        alt={product.name}
        class="aspect-square w-full object-cover"
        loading="lazy"
      />
      <div class="flex flex-1 flex-col gap-1 p-3">
        <h3 class="font-medium leading-snug">{product.name}</h3>
        <p class="text-sm text-gray-600 dark:text-gray-400">{product.unit}</p>
        <p class="mb-2 font-bold">{formatPrice(product.price_kopecks)}</p>
        <AddToCart
          id={product.id}
          name={product.name}
          priceKopecks={product.price_kopecks}
        />
      </div>
    </article>
  );
}

export default define.page(function Home() {
  const products = getProducts();
  return (
    <>
      <Head>
        <title>Лавка — продукты с доставкой</title>
      </Head>
      <header class="border-b border-gray-200 dark:border-gray-800">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <h1 class="text-2xl font-bold">
            <span aria-hidden="true">🧺</span> Лавка
          </h1>
          <HeaderCounter />
        </div>
      </header>

      <div class="mx-auto max-w-6xl px-4 pb-28 pt-6">
        {
          /* От 1024 px каталог слева, корзина прилипающей колонкой справа;
            на телефоне корзина идёт после каталога */
        }
        <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <main>
            {CATEGORIES.map((category) => {
              const items = products.filter((p) => p.category === category.key);
              if (items.length === 0) return null;
              return (
                <section key={category.key} class="mb-8">
                  <h2 class="mb-4 text-xl font-bold">
                    <span aria-hidden="true">{category.emoji}</span>{" "}
                    {category.title}
                  </h2>
                  {/* 2 колонки на телефоне, 3 от 768 px */}
                  <div class="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
                    {items.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                </section>
              );
            })}
          </main>
          <aside class="lg:sticky lg:top-4">
            <CartPanel />
          </aside>
        </div>
      </div>

      <ChatWindow />
    </>
  );
});
