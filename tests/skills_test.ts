import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { loadSkills, skillsDir } from "../lib/skills.ts";

// Фикстуры создаём внутри tests/tmp и удаляем: вне каталога проекта не работаем
async function fixture(files: Record<string, string>): Promise<string> {
  await Deno.mkdir("./tests/tmp", { recursive: true });
  const dir = await Deno.makeTempDir({ dir: "./tests/tmp" });
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    await Deno.mkdir(dirname(full), { recursive: true });
    await Deno.writeTextFile(full, text);
  }
  return dir;
}

const goodSkill = (name: string, description: string, body: string) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;

Deno.test("skills: one skill with frontmatter and body", async () => {
  const dir = await fixture({
    "greeting/SKILL.md": goodSkill("greeting", "Приветствие", "Тело навыка"),
  });
  try {
    const skills = await loadSkills(dir);
    assert.deepEqual(skills, [{
      name: "greeting",
      description: "Приветствие",
      body: "Тело навыка",
    }]);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("skills: sorted by name", async () => {
  const dir = await fixture({
    "zeta/SKILL.md": goodSkill("zeta", "Ж", "Тело жеты"),
    "alpha/SKILL.md": goodSkill("alpha", "А", "Тело альфы"),
  });
  try {
    const skills = await loadSkills(dir);
    assert.deepEqual(skills.map((skill) => skill.name), ["alpha", "zeta"]);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("skills: a folder without SKILL.md is skipped", async () => {
  const dir = await fixture({
    "no-skill/readme.txt": "не навык",
    "recipes/SKILL.md": goodSkill("recipes", "Нормы", "Тело"),
  });
  try {
    const skills = await loadSkills(dir);
    assert.deepEqual(skills.map((skill) => skill.name), ["recipes"]);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("skills: a broken SKILL.md is an error naming the file", async () => {
  const cases: Record<string, string> = {
    // нет frontmatter
    "broken/SKILL.md": "просто текст",
    // frontmatter не закрыт
    "unclosed/SKILL.md": "---\nname: x\n",
    // нет обязательных полей
    "empty/SKILL.md": "---\nname: x\n---\n\nтело\n",
    // пустое тело
    "nobody/SKILL.md": "---\nname: x\ndescription: д\n---\n",
  };
  for (const [file, text] of Object.entries(cases)) {
    // Каждый битый файл — в своём каталоге: порядок чтения не гарантирован
    const dir = await fixture({ [file]: text });
    try {
      const expected = join(dir, file);
      await assert.rejects(
        loadSkills(dir),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.ok(error.message.includes(expected), error.message);
          return true;
        },
        file,
      );
    } finally {
      await Deno.remove(dir, { recursive: true });
    }
  }
});

Deno.test("skills: the project ships the recipes skill", async () => {
  const skills = await loadSkills(skillsDir());
  const recipes = skills.find((skill) => skill.name === "recipes");
  assert.ok(recipes, "recipes not loaded");
  assert.equal(
    recipes.description,
    "Нормы продуктов на порцию для борща, плова и пельменей. Загружайте до поиска товаров, когда покупатель называет блюдо и число человек.",
  );
  assert.ok(recipes.body.includes("Нормы на одну порцию, граммы:"));
  assert.ok(recipes.body.includes("Борщ: свёкла 100"));
  assert.ok(recipes.body.includes("Пельмени: фарш говяжий 100"));
});
