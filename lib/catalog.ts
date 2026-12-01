import { DatabaseSync } from "node:sqlite";

export type Product = {
  id: string;
  name: string;
  unit: string;
  priceKopecks: number;
  stock: number;
};

export function loadProducts(): Product[] {
  const db = new DatabaseSync("data/lavka.db");
  const rows = db
    .prepare(
      "SELECT id, name, unit, price_kopecks, stock FROM products ORDER BY category, id",
    )
    .all() as {
      id: string;
      name: string;
      unit: string;
      price_kopecks: number;
      stock: number;
    }[];
  db.close();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    unit: row.unit,
    priceKopecks: row.price_kopecks,
    stock: row.stock,
  }));
}

export function catalogText(products: Product[]): string {
  return products
    .map(
      (p) =>
        `${p.id} | ${p.name} | ${p.unit} | ${
          p.priceKopecks / 100
        } ₽ | остаток ${p.stock}`,
    )
    .join("\n");
}
