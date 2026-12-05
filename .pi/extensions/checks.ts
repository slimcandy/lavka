// Зеркало lefthook.yml для агента: после правки — check:fast, как перед
// коммитом; перед остановкой — check:full, как перед пушем
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Модель может чинить одну ошибку бесконечно: после трёх попыток решает человек
const MAX_RETRIES = 3;
// Модели хватит хвоста вывода, а окно не резиновое
const MAX_OUTPUT = 4000;

// До первой сборки сайта в проекте нет deno.json и задач: это не ошибка.
// Испорченный deno.json не повод пропустить проверку: о нём скажет deno
async function hasTask(task: string, cwd: string): Promise<boolean> {
  let text: string;
  try {
    text = await readFile(join(cwd, "deno.json"), "utf8");
  } catch {
    return false;
  }
  try {
    return task in (JSON.parse(text).tasks ?? {});
  } catch {
    return true;
  }
}

export default function (pi: ExtensionAPI) {
  let retries = 0;
  // Без правок нечего проверять: вопрос без изменений не ждёт сборки
  let changed = false;

  const run = async (task: string, cwd: string, signal?: AbortSignal) => {
    if (!await hasTask(task, cwd)) return { ok: true, output: "" };
    const { code, stdout, stderr } = await pi.exec("deno", ["task", task], {
      cwd,
      signal,
    });
    return { ok: code === 0, output: (stdout + stderr).slice(-MAX_OUTPUT) };
  };

  pi.on("before_agent_start", (event) => {
    // Новый запрос человека — новый счёт попыток; продолжение после
    // проваленной проверки счёт не сбрасывает
    if (event.messageType === "user") retries = 0;
  });

  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName === "bash") changed = true;
    if (event.toolName !== "write" && event.toolName !== "edit") return;
    changed = true;
    const { ok, output } = await run("check:fast", ctx.cwd, ctx.signal);
    if (ok) return;
    // Ошибку модель видит в ответе того же инструмента и чинит сразу
    return {
      content: [...event.content, {
        type: "text",
        text: `deno task check:fast failed. Run deno fmt, then fix:\n${output}`,
      }],
    };
  });

  pi.on("agent_before_settle", async (event, ctx) => {
    if (event.outcome !== "completed" || !changed) return;
    const { ok, output } = await run("check:full", ctx.cwd, ctx.signal);
    if (ok) {
      changed = false;
      return;
    }
    if (retries >= MAX_RETRIES) {
      ctx.ui.notify(`check:full failed ${MAX_RETRIES} times`, "error");
      return;
    }
    retries++;
    return {
      entries: [...event.entries, {
        type: "custom_message",
        customType: "checks",
        content:
          `deno task check:full failed. Fix it before you finish:\n${output}`,
        display: true,
      }],
      continue: true,
    };
  });
}
