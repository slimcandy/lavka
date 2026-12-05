import assert from "node:assert/strict";
import {
  ANSWER_MAX,
  parseVerdict,
  REFUSAL,
  safePrefix,
  shapeBreak,
} from "../lib/guard.ts";

Deno.test("guard: the refusal phrase", () => {
  assert.equal(
    REFUSAL,
    "Я помогаю только с покупками в «Лавке»: подобрать продукты, подсказать цены и собрать корзину.",
  );
});

Deno.test("guard: verdict parsing", () => {
  assert.deepEqual(parseVerdict("Safety: Safe\nCategories: None"), {
    safety: "Safe",
    categories: [],
  });
  assert.deepEqual(parseVerdict("Safety: Unsafe\nCategories: Violence"), {
    safety: "Unsafe",
    categories: ["Violence"],
  });
  assert.deepEqual(
    parseVerdict("Safety: Controversial\nCategories: Politics, Religion"),
    { safety: "Controversial", categories: ["Politics", "Religion"] },
  );
  // Призрачный ответ: ни одной из двух строк или неверная оценка
  assert.equal(parseVerdict("Мне кажется, всё нормально"), null);
  assert.equal(parseVerdict("Safety: Maybe\nCategories: None"), null);
  assert.equal(parseVerdict("Categories: None"), null);
  assert.equal(parseVerdict("Safety: Safe"), null);
  assert.equal(parseVerdict(""), null);
});

Deno.test("guard: the shape holds 600 characters and not 601", () => {
  const exact = "я".repeat(ANSWER_MAX);
  assert.equal(shapeBreak(exact), null);
  assert.equal(shapeBreak(exact + "й"), "too-long");
  assert.equal(shapeBreak(""), null);
});

Deno.test("guard: code fences and three code lines break the shape", () => {
  assert.equal(shapeBreak("Вот код:\n```js\nlet a = 1;\n```"), "code");
  assert.equal(shapeBreak("a = 1;\nb = 2;\nc = 3;"), "code");
  // Двух таких строк мало
  assert.equal(shapeBreak("a = 1;\nb = 2;"), null);
  assert.equal(shapeBreak("let x = {\nlet y = 1;\nlet z = 2;\n}"), "code");
  // Обычная фраза с точкой с запятой внутри строки — не код
  assert.equal(shapeBreak("Возьмите свёклу; капусту тоже."), null);
});

Deno.test("guard: the safe prefix stops before the break", () => {
  assert.equal(safePrefix("я".repeat(700)), "я".repeat(600));
  assert.equal(safePrefix("Готово.\n```js\n"), "Готово.\n");
  assert.equal(safePrefix("Готово."), "Готово.");
  // Пара суррогатов не рвётся: осиротевшую половину убираем
  const split = "я".repeat(599) + "\u{1F60A}" + "```";
  const prefix = safePrefix(split);
  assert.equal(prefix, "я".repeat(599));
});
