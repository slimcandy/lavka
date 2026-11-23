// Восстановление базы данных из static/products/photos.json и списка продуктов
import { existsSync } from "node:fs";

import { DatabaseSync } from "node:sqlite";

const DB_PATH = "data/lavka.db";

// Удалить старую базу
if (existsSync(DB_PATH)) {
  Deno.removeSync(DB_PATH);
}

// Создать каталог data/ если нет
try {
  Deno.mkdirSync("data", { recursive: true });
} catch (e) {
  if (!(e instanceof Deno.errors.AlreadyExists)) throw e;
}

// Подключиться к базе
const db = new DatabaseSync(DB_PATH);

// Создать таблицу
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

// Загрузить фото-метаданные
const photosRaw = await Deno.readTextFile("static/products/photos.json");
const photos: Record<
  string,
  { author: string; license: string; source: string }
> = JSON.parse(photosRaw);

// Список продуктов
const products = [
  {
    id: "beetroot",
    name: "Свёкла",
    category: "vegetables",
    unit: "1 кг",
    priceKopecks: 5900,
    stock: 40,
  },
  {
    id: "cabbage",
    name: "Капуста белокочанная",
    category: "vegetables",
    unit: "1 кг",
    priceKopecks: 3900,
    stock: 30,
  },
  {
    id: "potatoes",
    name: "Картофель",
    category: "vegetables",
    unit: "1 кг",
    priceKopecks: 4900,
    stock: 60,
  },
  {
    id: "carrots",
    name: "Морковь",
    category: "vegetables",
    unit: "1 кг",
    priceKopecks: 5500,
    stock: 50,
  },
  {
    id: "onions",
    name: "Лук репчатый",
    category: "vegetables",
    unit: "1 кг",
    priceKopecks: 4500,
    stock: 50,
  },
  {
    id: "garlic",
    name: "Чеснок",
    category: "vegetables",
    unit: "100 г",
    priceKopecks: 3900,
    stock: 40,
  },
  {
    id: "beef-bone",
    name: "Говядина на кости",
    category: "meat",
    unit: "1 кг",
    priceKopecks: 64900,
    stock: 15,
  },
  {
    id: "ground-beef",
    name: "Фарш говяжий",
    category: "meat",
    unit: "500 г",
    priceKopecks: 38900,
    stock: 20,
  },
  {
    id: "chicken-breast",
    name: "Куриное филе",
    category: "meat",
    unit: "1 кг",
    priceKopecks: 42900,
    stock: 25,
  },
  {
    id: "pork-neck",
    name: "Свиная шея",
    category: "meat",
    unit: "1 кг",
    priceKopecks: 54900,
    stock: 15,
  },
  {
    id: "chicken-thighs",
    name: "Куриные бёдра",
    category: "meat",
    unit: "1 кг",
    priceKopecks: 29900,
    stock: 25,
  },
  {
    id: "sausages",
    name: "Сосиски молочные",
    category: "meat",
    unit: "400 г",
    priceKopecks: 24900,
    stock: 30,
  },
  {
    id: "sour-cream",
    name: "Сметана 20%",
    category: "dairy",
    unit: "300 г",
    priceKopecks: 11900,
    stock: 30,
  },
  {
    id: "milk",
    name: "Молоко 3,2%",
    category: "dairy",
    unit: "1 л",
    priceKopecks: 9900,
    stock: 40,
  },
  {
    id: "kefir",
    name: "Кефир 1%",
    category: "dairy",
    unit: "900 мл",
    priceKopecks: 8900,
    stock: 30,
  },
  {
    id: "cottage-cheese",
    name: "Творог 5%",
    category: "dairy",
    unit: "400 г",
    priceKopecks: 17900,
    stock: 25,
  },
  {
    id: "butter",
    name: "Масло сливочное 82,5%",
    category: "dairy",
    unit: "180 г",
    priceKopecks: 19900,
    stock: 30,
  },
  {
    id: "cheese",
    name: "Сыр полутвёрдый",
    category: "dairy",
    unit: "300 г",
    priceKopecks: 32900,
    stock: 20,
  },
  {
    id: "tomato-paste",
    name: "Томатная паста",
    category: "grocery",
    unit: "140 г",
    priceKopecks: 6900,
    stock: 40,
  },
  {
    id: "buckwheat",
    name: "Гречка",
    category: "grocery",
    unit: "900 г",
    priceKopecks: 10900,
    stock: 40,
  },
  {
    id: "rice",
    name: "Рис круглозёрный",
    category: "grocery",
    unit: "900 г",
    priceKopecks: 11900,
    stock: 40,
  },
  {
    id: "pasta",
    name: "Макароны",
    category: "grocery",
    unit: "450 г",
    priceKopecks: 8900,
    stock: 40,
  },
  {
    id: "sunflower-oil",
    name: "Масло подсолнечное",
    category: "grocery",
    unit: "1 л",
    priceKopecks: 15900,
    stock: 30,
  },
  {
    id: "bay-leaves",
    name: "Лавровый лист",
    category: "grocery",
    unit: "10 г",
    priceKopecks: 2500,
    stock: 50,
  },
  {
    id: "borodinsky",
    name: "Хлеб бородинский",
    category: "bakery",
    unit: "400 г",
    priceKopecks: 6900,
    stock: 20,
  },
  {
    id: "white-loaf",
    name: "Батон нарезной",
    category: "bakery",
    unit: "400 г",
    priceKopecks: 5900,
    stock: 25,
  },
  {
    id: "baguette",
    name: "Багет",
    category: "bakery",
    unit: "250 г",
    priceKopecks: 7900,
    stock: 20,
  },
  {
    id: "lavash",
    name: "Лаваш",
    category: "bakery",
    unit: "200 г",
    priceKopecks: 4900,
    stock: 25,
  },
  {
    id: "sushki",
    name: "Сушки",
    category: "bakery",
    unit: "200 г",
    priceKopecks: 5900,
    stock: 30,
  },
  {
    id: "gingerbread",
    name: "Пряники",
    category: "bakery",
    unit: "300 г",
    priceKopecks: 9900,
    stock: 25,
  },
];

// Вставка
const insert = db.prepare(`
  INSERT INTO products (id, name, category, unit, price_kopecks, stock, image, image_author, image_license, image_source)
  VALUES (@id, @name, @category, @unit, @priceKopecks, @stock, @image, @imageAuthor, @imageLicense, @imageSource)
`);

for (const p of products) {
  const photo = photos[p.id];
  insert.run({
    id: p.id,
    name: p.name,
    category: p.category,
    unit: p.unit,
    priceKopecks: p.priceKopecks,
    stock: p.stock,
    image: `/products/${p.id}.jpg`,
    imageAuthor: photo?.author ?? "",
    imageLicense: photo?.license ?? "",
    imageSource: photo?.source ?? "",
  });
}

db.close();
console.log(`База данных создана: ${DB_PATH} (${products.length} продуктов)`);
