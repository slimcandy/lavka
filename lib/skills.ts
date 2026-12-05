// Навыки помощника: один навык — одна папка в skills/ с файлом SKILL.md.
// Файл начинается с frontmatter (строки «ключ: значение» между «---»),
// тело — текст после него. Frontmatter читаем сами, без YAML-библиотеки:
// здесь нужны только name и description. Битый SKILL.md — ошибка с именем
// файла: навык не должен исчезать молча. Папка без SKILL.md пропускается.

import { dirname, join } from "node:path";

export interface Skill {
  name: string;
  description: string;
  body: string;
}

// Каталог навыков ищем, поднимаясь от этого модуля до каталога проекта —
// так же, как базу в lib/db.ts: при сборке серверный код переезжает в _fresh/
export function skillsDir(): string {
  let dir = import.meta.dirname ?? ".";
  for (let i = 0; i < 8; i++) {
    try {
      Deno.statSync(join(dir, "deno.json"));
      return join(dir, "skills");
    } catch {
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return join(import.meta.dirname ?? ".", "..", "skills");
}

function parseFrontmatter(
  text: string,
  path: string,
): { fields: Map<string, string>; body: string } {
  const lines = text.split("\n");
  if (lines[0].trim() !== "---") {
    throw new Error(`Повреждённый навык ${path}: нет frontmatter`);
  }
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) {
    throw new Error(`Повреждённый навык ${path}: frontmatter не закрыт «---»`);
  }
  const fields = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    const match = line.match(/^([a-z][a-z-]*):[ \t]?(.*)$/);
    if (!match) {
      throw new Error(
        `Повреждённый навык ${path}: строка frontmatter «${line}» не разобрана`,
      );
    }
    fields.set(match[1], match[2]);
  }
  return { fields, body: lines.slice(end + 1).join("\n").trim() };
}

// Загружает все навыки из каталога, отсортированные по имени.
// Битый SKILL.md бросает ошибку с именем файла
export async function loadSkills(dir: string = skillsDir()): Promise<Skill[]> {
  let entries: Deno.DirEntry[];
  try {
    entries = [];
    for await (const entry of Deno.readDir(dir)) entries.push(entry);
  } catch (error) {
    // Каталог навыков отсутствует вовсе: навыков нет
    if (error instanceof Deno.errors.NotFound) return [];
    throw error;
  }
  const skills: Skill[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory) continue;
    const path = join(dir, entry.name, "SKILL.md");
    let text: string;
    try {
      text = await Deno.readTextFile(path);
    } catch (error) {
      // Папка без SKILL.md — не навык, пропускаем
      if (error instanceof Deno.errors.NotFound) continue;
      throw error;
    }
    const { fields, body } = parseFrontmatter(text, path);
    const name = fields.get("name");
    const description = fields.get("description");
    if (!name || !description || body === "") {
      throw new Error(
        `Повреждённый навык ${path}: нужны name, description и тело`,
      );
    }
    skills.push({ name, description, body });
  }
  skills.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return skills;
}
