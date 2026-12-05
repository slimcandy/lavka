// Пересоздаёт data/lavka.db из строк ниже и photos.json.
// Запуск: deno task seed. Экспортируется для тестов.

import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";

export interface SeedRow {
  id: string;
  name: string;
  category: string;
  unit: string;
  priceRub: number;
  stock: number;
}

// Цена в ₽; в базе храним копейки целым числом.
export const SEED_ROWS: SeedRow[] = [
  {
    id: "beetroot",
    name: "Свёкла",
    category: "vegetables",
    unit: "1 кг",
    priceRub: 59,
    stock: 40,
  },
  {
    id: "cabbage",
    name: "Капуста белокочанная",
    category: "vegetables",
    unit: "1 кг",
    priceRub: 39,
    stock: 30,
  },
  {
    id: "potatoes",
    name: "Картофель",
    category: "vegetables",
    unit: "1 кг",
    priceRub: 49,
    stock: 60,
  },
  {
    id: "carrots",
    name: "Морковь",
    category: "vegetables",
    unit: "1 кг",
    priceRub: 55,
    stock: 50,
  },
  {
    id: "onions",
    name: "Лук репчатый",
    category: "vegetables",
    unit: "1 кг",
    priceRub: 45,
    stock: 50,
  },
  {
    id: "garlic",
    name: "Чеснок",
    category: "vegetables",
    unit: "100 г",
    priceRub: 39,
    stock: 40,
  },
  {
    id: "beef-bone",
    name: "Говядина на кости",
    category: "meat",
    unit: "1 кг",
    priceRub: 649,
    stock: 15,
  },
  {
    id: "ground-beef",
    name: "Фарш говяжий",
    category: "meat",
    unit: "500 г",
    priceRub: 389,
    stock: 20,
  },
  {
    id: "chicken-breast",
    name: "Куриное филе",
    category: "meat",
    unit: "1 кг",
    priceRub: 429,
    stock: 25,
  },
  {
    id: "pork-neck",
    name: "Свиная шея",
    category: "meat",
    unit: "1 кг",
    priceRub: 549,
    stock: 15,
  },
  {
    id: "chicken-thighs",
    name: "Куриные бёдра",
    category: "meat",
    unit: "1 кг",
    priceRub: 299,
    stock: 25,
  },
  {
    id: "sausages",
    name: "Сосиски молочные",
    category: "meat",
    unit: "400 г",
    priceRub: 249,
    stock: 30,
  },
  {
    id: "sour-cream",
    name: "Сметана 20%",
    category: "dairy",
    unit: "300 г",
    priceRub: 119,
    stock: 30,
  },
  {
    id: "milk",
    name: "Молоко 3,2%",
    category: "dairy",
    unit: "1 л",
    priceRub: 99,
    stock: 40,
  },
  {
    id: "kefir",
    name: "Кефир 1%",
    category: "dairy",
    unit: "900 мл",
    priceRub: 89,
    stock: 30,
  },
  {
    id: "cottage-cheese",
    name: "Творог 5%",
    category: "dairy",
    unit: "400 г",
    priceRub: 179,
    stock: 25,
  },
  {
    id: "butter",
    name: "Масло сливочное 82,5%",
    category: "dairy",
    unit: "180 г",
    priceRub: 199,
    stock: 30,
  },
  {
    id: "cheese",
    name: "Сыр полутвёрдый",
    category: "dairy",
    unit: "300 г",
    priceRub: 329,
    stock: 20,
  },
  {
    id: "tomato-paste",
    name: "Томатная паста",
    category: "grocery",
    unit: "140 г",
    priceRub: 69,
    stock: 40,
  },
  {
    id: "buckwheat",
    name: "Гречка",
    category: "grocery",
    unit: "900 г",
    priceRub: 109,
    stock: 40,
  },
  {
    id: "rice",
    name: "Рис круглозёрный",
    category: "grocery",
    unit: "900 г",
    priceRub: 119,
    stock: 40,
  },
  {
    id: "pasta",
    name: "Макароны",
    category: "grocery",
    unit: "450 г",
    priceRub: 89,
    stock: 40,
  },
  {
    id: "sunflower-oil",
    name: "Масло подсолнечное",
    category: "grocery",
    unit: "1 л",
    priceRub: 159,
    stock: 30,
  },
  {
    id: "bay-leaves",
    name: "Лавровый лист",
    category: "grocery",
    unit: "10 г",
    priceRub: 25,
    stock: 50,
  },
  {
    id: "borodinsky",
    name: "Хлеб бородинский",
    category: "bakery",
    unit: "400 г",
    priceRub: 69,
    stock: 20,
  },
  {
    id: "white-loaf",
    name: "Батон нарезной",
    category: "bakery",
    unit: "400 г",
    priceRub: 59,
    stock: 25,
  },
  {
    id: "baguette",
    name: "Багет",
    category: "bakery",
    unit: "250 г",
    priceRub: 79,
    stock: 20,
  },
  {
    id: "lavash",
    name: "Лаваш",
    category: "bakery",
    unit: "200 г",
    priceRub: 49,
    stock: 25,
  },
  {
    id: "sushki",
    name: "Сушки",
    category: "bakery",
    unit: "200 г",
    priceRub: 59,
    stock: 30,
  },
  {
    id: "gingerbread",
    name: "Пряники",
    category: "bakery",
    unit: "300 г",
    priceRub: 99,
    stock: 25,
  },
];

interface PhotoInfo {
  author: string;
  license: string;
  source: string;
}

export function readPhotosJson(): Record<string, PhotoInfo> {
  const path = join(
    dirname(import.meta.dirname ?? "."),
    "static",
    "products",
    "photos.json",
  );
  return JSON.parse(Deno.readTextFileSync(path));
}

export function seed(dbPath: string): void {
  const photos = readPhotosJson();
  Deno.mkdirSync(dirname(dbPath), { recursive: true });
  try {
    Deno.removeSync(dbPath);
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
  }
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        unit TEXT NOT NULL,
        price_kopecks INTEGER NOT NULL,
        stock INTEGER NOT NULL,
        image TEXT NOT NULL,
        image_author TEXT NOT NULL,
        image_license TEXT NOT NULL,
        image_source TEXT NOT NULL
      )
    `);
    const insert = db.prepare(`
      INSERT INTO products
        (id, name, category, unit, price_kopecks, stock, image, image_author, image_license, image_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of SEED_ROWS) {
      const photo = photos[row.id];
      if (!photo) throw new Error(`No photo info for product "${row.id}"`);
      insert.run(
        row.id,
        row.name,
        row.category,
        row.unit,
        Math.round(row.priceRub * 100),
        row.stock,
        `/products/${row.id}.jpg`,
        photo.author,
        photo.license,
        photo.source,
      );
    }
  } finally {
    db.close();
  }
  console.log(`Seeded ${SEED_ROWS.length} products into ${dbPath}`);
}

if (import.meta.main) {
  seed(join(dirname(import.meta.dirname ?? "."), "data", "lavka.db"));
}
