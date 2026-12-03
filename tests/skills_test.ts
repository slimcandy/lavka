import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadSkills, skillsPrompt, skillText } from "../lib/skills.ts";

describe("loadSkills", () => {
  it("returns one skill, recipes; description is not empty; body contains norms", () => {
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

  it('skillText with "recipes" returns the body', () => {
    const skills = loadSkills();
    const text = skillText(skills, "recipes");
    assert.strictEqual(text, loadSkills()[0].body);
  });

  it('skillText with unknown name throws "Нет навыка"', () => {
    const skills = loadSkills();
    assert.throws(() => skillText(skills, "../data/lavka.db"), /Нет навыка/);
    assert.throws(() => skillText(skills, "nope"), /Нет навыка/);
  });

  it("loadSkills on temp dir without SKILL.md returns []", () => {
    const tmpDir = Deno.makeTempDirSync();
    try {
      Deno.mkdirSync(`${tmpDir}/empty-skill`, { recursive: true });
      const skills = loadSkills(tmpDir);
      assert.strictEqual(skills.length, 0);
    } finally {
      Deno.removeSync(tmpDir, { recursive: true });
    }
  });

  it("loadSkills on temp dir with SKILL.md without --- lines throws", () => {
    const tmpDir = Deno.makeTempDirSync();
    try {
      Deno.mkdirSync(`${tmpDir}/bad-skill`, { recursive: true });
      Deno.writeTextFileSync(`${tmpDir}/bad-skill/SKILL.md`, "no dashes here");
      assert.throws(() => loadSkills(tmpDir), /SKILL\.md/);
    } finally {
      Deno.removeSync(tmpDir, { recursive: true });
    }
  });
});
