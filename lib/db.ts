// Доступ к базе. Файл переезжает в _fresh/ при сборке, поэтому путь к
// базе ищем среди нескольких кандидатов относительно этого модуля.

import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";

export interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  price_kopecks: number;
  stock: number;
  image: string;
  image_author: string;
  image_license: string;
  image_source: string;
}

// Путь к базе ищем, поднимаясь от этого модуля до каталога проекта (в нём
// лежит deno.json): при сборке серверный код переезжает в _fresh/ на разную
// глубину, и привязываться к числу «../» нельзя.
export function dbPath(): string {
  let dir = import.meta.dirname ?? ".";
  for (let i = 0; i < 8; i++) {
    try {
      Deno.statSync(join(dir, "deno.json"));
      return join(dir, "data", "lavka.db");
    } catch {
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return join(import.meta.dirname ?? ".", "..", "data", "lavka.db");
}

// Таблицу читаем при каждом запросе, без кеша между запросами.
export function getProducts(): Product[] {
  const db = new DatabaseSync(dbPath());
  try {
    return db
      .prepare("SELECT * FROM products ORDER BY rowid")
      .all() as unknown as Product[];
  } finally {
    db.close();
  }
}
