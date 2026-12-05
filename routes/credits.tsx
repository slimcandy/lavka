import { Head } from "fresh/runtime";
import { define } from "../utils.ts";
import { getProducts } from "../lib/db.ts";

export default define.page(function Credits() {
  const products = getProducts();
  return (
    <>
      <Head>
        <title>Авторы и лицензии — Лавка</title>
      </Head>
      <main class="mx-auto max-w-4xl px-4 py-8">
        <h1 class="mb-2 text-2xl font-bold">Авторы и лицензии</h1>
        <p class="mb-6 text-gray-600 dark:text-gray-400">
          Фото: Wikimedia Commons. Авторы и лицензии каждого снимка:
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead>
              <tr class="border-b border-gray-200 dark:border-gray-800">
                <th class="py-2 pr-4 font-medium">Товар</th>
                <th class="py-2 pr-4 font-medium">Автор</th>
                <th class="py-2 pr-4 font-medium">Лицензия</th>
                <th class="py-2 font-medium">Источник</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr
                  key={product.id}
                  class="border-b border-gray-200 dark:border-gray-800"
                >
                  <td class="py-2 pr-4">{product.name}</td>
                  <td class="py-2 pr-4">{product.image_author}</td>
                  <td class="py-2 pr-4">{product.image_license}</td>
                  <td class="py-2">
                    <a
                      href={product.image_source}
                      class="underline hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      Ссылка на источник
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
});
