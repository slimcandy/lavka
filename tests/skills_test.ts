import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadSkills, skillsPrompt, skillText } from "../lib/skills.ts";

describe("skills", () => {
  it("loadSkills() returns one skill, recipes", () => {
    const skills = loadSkills();
    assert.strictEqual(skills.length, 1);
    assert.strictEqual(skills[0].name, "recipes");
    assert.ok(skills[0].description.length > 0);
    assert.ok(skills[0].body.includes("Нормы на одну порцию"));
    assert.ok(!skills[0].body.includes("description:"));
  });

  it("skillsPrompt has two lines", () => {
    const skills = loadSkills();
    const prompt = skillsPrompt(skills);
    const lines = prompt.split("\n");
    assert.strictEqual(lines.length, 2);
  });

  it('skillText("recipes") returns the body', () => {
    const skills = loadSkills();
    const body = skillText(skills, "recipes");
    assert.ok(body.includes("Нормы на одну порцию"));
  });

  it('skillText with "../data/lavka.db" throws "Нет навыка"', () => {
    const skills = loadSkills();
    assert.throws(
      () => skillText(skills, "../data/lavka.db"),
      (err: unknown) =>
        (err as Error).message === "Нет навыка ../data/lavka.db",
    );
  });

  it('skillText with "nope" throws "Нет навыка"', () => {
    const skills = loadSkills();
    assert.throws(
      () => skillText(skills, "nope"),
      (err: unknown) => (err as Error).message === "Нет навыка nope",
    );
  });

  it("loadSkills on temp dir without SKILL.md returns []", () => {
    const tmpDir = Deno.makeTempDirSync();
    try {
      Deno.mkdirSync(`${tmpDir}/empty-skill`);
      const skills = loadSkills(tmpDir);
      assert.strictEqual(skills.length, 0);
    } finally {
      Deno.removeSync(tmpDir, { recursive: true });
    }
  });

  it("loadSkills on temp dir with SKILL.md without --- throws", () => {
    const tmpDir = Deno.makeTempDirSync();
    try {
      Deno.mkdirSync(`${tmpDir}/bad-skill`);
      Deno.writeTextFileSync(`${tmpDir}/bad-skill/SKILL.md`, "no dashes here");
      assert.throws(() => loadSkills(tmpDir));
    } finally {
      Deno.removeSync(tmpDir, { recursive: true });
    }
  });
});
