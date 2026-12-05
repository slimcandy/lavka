import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { readPhotosJson, seed, SEED_ROWS } from "../data/seed.ts";

Deno.test("seed: creates a database with exactly 30 products", async () => {
  const dir = await Deno.makeTempDir();
  try {
    const dbPath = join(dir, "lavka.db");
    seed(dbPath);
    const db = new DatabaseSync(dbPath);
    try {
      const rows = db.prepare("SELECT * FROM products").all() as Record<
        string,
        unknown
      >[];
      assert.equal(rows.length, 30);
      assert.equal(new Set(rows.map((row) => row.id)).size, 30);
      for (const row of rows) {
        assert.equal(row.image, `/products/${row.id}.jpg`);
        assert.equal(typeof row.price_kopecks, "number");
        assert.ok(Number.isInteger(row.price_kopecks));
      }
    } finally {
      db.close();
    }
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("seed: every product image file exists and has author, license, source", () => {
  const photos = readPhotosJson();
  const productsDir = join(
    dirname(import.meta.dirname ?? "."),
    "static",
    "products",
  );
  assert.equal(SEED_ROWS.length, 30);
  for (const row of SEED_ROWS) {
    const photo = photos[row.id];
    assert.ok(photo, `photos.json has entry for ${row.id}`);
    assert.ok(photo.author.trim().length > 0, `author for ${row.id}`);
    assert.ok(photo.license.trim().length > 0, `license for ${row.id}`);
    assert.ok(photo.source.startsWith("https://"), `source for ${row.id}`);
    // файл фотографии на месте
    Deno.statSync(join(productsDir, `${row.id}.jpg`));
  }
});
