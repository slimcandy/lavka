export type Skill = { name: string; description: string; body: string };

export function loadSkills(dir = "skills"): Skill[] {
  const entries = [...Deno.readDirSync(dir)].filter((e) => e.isDirectory);
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const skills: Skill[] = [];
  for (const entry of entries) {
    const skillPath = `${dir}/${entry.name}/SKILL.md`;
    try {
      const text = Deno.readTextFileSync(skillPath);
      const skill = parseSkill(text, skillPath);
      skills.push(skill);
    } catch (err) {
      if (err instanceof Deno.errors.NotFound) {
        continue;
      }
      throw err;
    }
  }
  return skills;
}

function parseSkill(text: string, path: string): Skill {
  const parts = text.split(/^---$/m);
  if (parts.length < 3) {
    throw new Error(`${path}: SKILL.md must contain two --- lines`);
  }

  const frontMatter = parts[1];
  const body = parts.slice(2).join("---").trim();

  const nameMatch = frontMatter.match(/^name:\s*(.+)$/m);
  const descMatch = frontMatter.match(/^description:\s*(.+)$/m);

  if (!nameMatch || !descMatch) {
    throw new Error(
      `${path}: SKILL.md must contain name: and description: lines`,
    );
  }

  return {
    name: nameMatch[1].trim(),
    description: descMatch[1].trim(),
    body,
  };
}

export function skillsPrompt(skills: Skill[]): string {
  const lines = skills.map((s) => `* ${s.name}: ${s.description}`);
  return `Навыки (загрузите нужный инструментом load_skill):\n${
    lines.join("\n")
  }`;
}

export function skillText(skills: Skill[], name: string): string {
  const skill = skills.find((s) => s.name === name);
  if (!skill) {
    throw new Error(`Нет навыка ${name}`);
  }
  return skill.body;
}
