export type Skill = { name: string; description: string; body: string };

export function loadSkills(dir = "skills"): Skill[] {
  const entries = [...Deno.readDirSync(dir)].filter((e) => e.isDirectory);
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const skills: Skill[] = [];
  for (const entry of entries) {
    const skillPath = `${dir}/${entry.name}/SKILL.md`;
    let content: string;
    try {
      content = Deno.readTextFileSync(skillPath);
    } catch (err) {
      if (err instanceof Deno.errors.NotFound) {
        continue;
      }
      throw err;
    }

    const parts = content.split("---");
    if (parts.length < 3) {
      throw new Error(`${skillPath}: не хватает --- линий в SKILL.md`);
    }

    const frontmatter = parts[1];
    const body = parts.slice(2).join("---").trim();

    const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
    const descMatch = frontmatter.match(/^description:\s*(.+)$/m);

    if (!nameMatch || !descMatch) {
      throw new Error(
        `${skillPath}: SKILL.md не содержит name и/или description между ---`,
      );
    }

    skills.push({
      name: nameMatch[1].trim(),
      description: descMatch[1].trim(),
      body,
    });
  }

  return skills;
}

export function skillsPrompt(skills: Skill[]): string {
  const lines = ["Навыки (загрузите нужный инструментом load_skill):"];
  for (const skill of skills) {
    lines.push(`* ${skill.name}: ${skill.description}`);
  }
  return lines.join("\n");
}

export function skillText(skills: Skill[], name: string): string {
  const skill = skills.find((s) => s.name === name);
  if (!skill) {
    throw new Error(`Нет навыка ${name}`);
  }
  return skill.body;
}
