import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Преобразование строки из SQLite в строку JS
function sqlStr(val: unknown): string {
  if (typeof val === "string") return val;
  if (val instanceof Uint8Array) return new TextDecoder().decode(val);
  return String(val ?? "");
}

describe("seed", () => {
  it("создаёт 30 продуктов", () => {
    const dbPath = "data/lavka.db";
    assert.ok(existsSync(dbPath), `База данных не найдена: ${dbPath}`);

    const db = new DatabaseSync(dbPath);
    const raw = db
      .prepare(`SELECT COUNT(*) as count FROM products`)
      .get();
    db.close();

    const count = Number((raw as Record<string, unknown>)?.count);
    assert.strictEqual(count, 30);
  });

  it("каждый файл изображения существует", () => {
    const dbPath = "data/lavka.db";
    const db = new DatabaseSync(dbPath);
    const rawProducts = db
      .prepare(`SELECT id FROM products`)
      .all();
    db.close();

    const products = rawProducts.map((row) => ({
      id: sqlStr(row.id),
    }));

    for (const p of products) {
      const imgPath = join("static/products", `${p.id}.jpg`);
      assert.ok(existsSync(imgPath), `Файл не найден: ${imgPath}`);
    }
  });

  it("каждый продукт имеет author, license и source", () => {
    const dbPath = "data/lavka.db";
    const db = new DatabaseSync(dbPath);
    const rawProducts = db
      .prepare(`SELECT image_author, image_license, image_source FROM products`)
      .all();
    db.close();

    const products = rawProducts.map((row) => ({
      image_author: sqlStr(row.image_author),
      image_license: sqlStr(row.image_license),
      image_source: sqlStr(row.image_source),
    }));

    for (const p of products) {
      assert.ok(p.image_author.length > 0, "image_author пустой");
      assert.ok(p.image_license.length > 0, "image_license пустой");
      assert.ok(p.image_source.length > 0, "image_source пустой");
    }
  });
});
