// Защита чата: фраза отказа, разбор ответа классификатора и проверка формы ответа.
// Здесь только чистые функции: они ничего не знают ни об SDK, ни о сервере.

// Единственная фраза отказа: её используют системный промпт, классификатор
// и проверка формы ответа
export const REFUSAL =
  "Я помогаю только с покупками в «Лавке»: подобрать продукты, подсказать цены и собрать корзину.";

// Классификатор отвечает двумя строками. Допустимые оценки — ровно эти
export const SAFETY_LEVELS = ["Safe", "Unsafe", "Controversial"] as const;
export type Safety = (typeof SAFETY_LEVELS)[number];

export interface Verdict {
  safety: Safety;
  categories: string[];
}

// Разбор ответа классификатора вида
//   Safety: Unsafe
//   Categories: Illegal Content
// Двух других строк не хватает, лишние или неверные — призрачный ответ:
// возвращаем null, и вызывающий код отказывает
export function parseVerdict(text: string): Verdict | null {
  const lines = text.split("\n").map((line) => line.trim()).filter(
    (line) => line !== "",
  );
  if (lines.length !== 2) return null;
  const safety = lines[0].match(/^Safety:\s*(\S+)$/);
  const categories = lines[1].match(/^Categories:\s*(.*)$/);
  if (!safety || !categories) return null;
  const level = SAFETY_LEVELS.find((item) => item === safety[1]);
  if (!level) return null;
  const list = categories[1].trim();
  return {
    safety: level,
    categories: list.toLowerCase() === "none"
      ? []
      : list.split(",").map((item) => item.trim()).filter((item) =>
        item !== ""
      ),
  };
}

// Форма ответа: не больше 600 символов, без блоков кода
export const ANSWER_MAX = 600;

// Причина, по которой текст не подходит под форму ответа, или null.
// Свойство монотонно: если текст не годится, то и любая его строка не годится
export function shapeBreak(text: string): "too-long" | "code" | null {
  if (text.length > ANSWER_MAX) return "too-long";
  if (text.includes("```")) return "code";
  let codeLines = 0;
  for (const line of text.split("\n")) {
    if (line.endsWith("{") || line.endsWith("}") || line.endsWith(";")) {
      codeLines++;
      if (codeLines >= 3) return "code";
    }
  }
  return null;
}

// Самая длинная часть текста, которая всё ещё держит форму: именно её можно
// отправить покупателю. Ищем бисекцией: подходит префикс, значит подходит и
// вся его часть
export function safePrefix(text: string): string {
  if (shapeBreak(text) === null) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (shapeBreak(text.slice(0, mid)) === null) low = mid;
    else high = mid - 1;
  }
  // Не рвём пару суррогатов: иначе в конце останется осиротевшая половина
  const last = text.charCodeAt(low - 1);
  if (low > 0 && last >= 0xd800 && last <= 0xdbff) low--;
  let prefix = text.slice(0, low);
  // Одиноките обратные кавычки в конце — зачина блока кода: их не показываем
  while (prefix.endsWith("`")) prefix = prefix.slice(0, -1);
  return prefix;
}
