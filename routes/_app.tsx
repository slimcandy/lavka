import { define } from "../utils.ts";

export default define.page(function App({ Component }) {
  return (
    <html lang="ru">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="color-scheme" content="light dark" />
        <title>Лавка</title>
      </head>
      <body class="bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100">
        <Component />
        <footer class="mx-auto max-w-6xl px-4 pb-8 pt-12 text-sm text-gray-600 dark:text-gray-400">
          Фото: Wikimedia Commons ·{" "}
          <a
            href="/credits"
            class="underline hover:text-gray-900 dark:hover:text-gray-100 focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            авторы и лицензии
          </a>
        </footer>
      </body>
    </html>
  );
});
