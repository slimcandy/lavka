// Склонение и цены: всё через Intl, чтобы не плодить своих таблиц.

const ruPluralRules = new Intl.PluralRules("ru-RU");

export function plural(count: number): "one" | "few" | "many" | "other" {
  return ruPluralRules.select(count) as "one" | "few" | "many" | "other";
}

// Формы: [один, два-четыре, пять и более] — «товар», «товара», «товаров»
export function pluralWord(
  count: number,
  forms: [string, string, string],
): string {
  const category = plural(count);
  if (category === "one") return forms[0];
  if (category === "few") return forms[1];
  return forms[2];
}

// Копейки → рубли; копейки показываем только когда они есть.
// Intl ставит неразрывный пробел в разрядах и перед ₽.
export function formatPrice(kopecks: number): string {
  const hasFraction = kopecks % 100 !== 0;
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(kopecks / 100);
}
