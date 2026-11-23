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
      <body>
        <Component />
      </body>
    </html>
  );
});
