import { define } from "../utils.ts";
import { DatabaseSync } from "node:sqlite";

interface PhotoInfo {
  author: string;
  license: string;
  source: string;
  title: string;
}

interface ProductRow {
  id: string;
  name: string;
}

// Преобразование строки из SQLite в строку JS
function sqlStr(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Uint8Array) return new TextDecoder().decode(val);
  return String(val ?? "");
}

export default define.page(async function Credits(_ctx) {
  const photosRaw = await Deno.readTextFile("static/products/photos.json");
  const photos: Record<string, PhotoInfo> = JSON.parse(photosRaw);

  const db = new DatabaseSync("data/lavka.db");
  const rawProducts = db
    .prepare(`SELECT id, name FROM products ORDER BY name`)
    .all();
  db.close();

  const products: ProductRow[] = rawProducts.map((row) => ({
    id: sqlStr(row.id),
    name: sqlStr(row.name),
  }));

  return (
    <div class="min-h-screen bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <header class="border-b border-gray-200 dark:border-gray-800">
        <div class="max-w-screen-xl mx-auto px-4 py-3">
          <h1 class="text-xl font-bold">
            <span aria-hidden="true">🧺</span>Лавка — Авторы и лицензии
          </h1>
        </div>
      </header>
      <main class="max-w-screen-xl mx-auto px-4 py-8">
        <table class="w-full text-sm">
          <thead>
            <tr class="border-b border-gray-200 dark:border-gray-800">
              <th class="text-left py-2 font-semibold">Продукт</th>
              <th class="text-left py-2 font-semibold">Автор</th>
              <th class="text-left py-2 font-semibold">Лицензия</th>
              <th class="text-left py-2 font-semibold">Источник</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const photo = photos[product.id];
              if (!photo) return null;
              return (
                <tr
                  key={product.id}
                  class="border-b border-gray-100 dark:border-gray-900"
                >
                  <td class="py-2">{product.name}</td>
                  <td class="py-2">{photo.author}</td>
                  <td class="py-2">{photo.license}</td>
                  <td class="py-2">
                    <a
                      href={photo.source}
                      class="text-emerald-700 dark:text-emerald-400 underline hover:text-emerald-800"
                    >
                      {photo.title}
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div class="mt-8">
          <a
            href="/"
            class="text-emerald-700 dark:text-emerald-400 underline hover:text-emerald-800"
          >
            ← Вернуться в каталог
          </a>
        </div>
      </main>
    </div>
  );
});
