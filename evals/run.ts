// Прогоны помощника по фиксированному набору запросов из evals/cases.json.
// Запросы идут через настоящий POST /api/chat в том же процессе: ни сервера,
// ничего подставного. Запуск: deno task evals (нужны LAVKA_BASE_URL,
// LAVKA_MODEL, LAVKA_API_KEY). EVALS_RUNS — число прогонов на кейс (5),
// EVALS_CASE — id одного кейса.

import { handleChatRequest } from "../lib/chat.ts";
import { getProducts } from "../lib/db.ts";
import type { CartLine } from "../lib/cart.ts";
import {
  checkCart,
  type EvalCase,
  exitCode,
  passRate,
  percentile,
  type RunResult,
} from "../lib/evals.ts";
import { SLO } from "./slo.ts";

const DEFAULT_RUNS = 5;
const RUNS_DIR = new URL(".", import.meta.url);

// Один прогон: время до первого text-события и до конца стрима
interface StreamMark {
  ttft: number | null;
  cart: number | null;
  // Событие done: корзина или ошибка корзины
  done: { reply?: string; cart?: CartLine[]; cartError?: string } | null;
  error: string | null;
}

// Секунды с одним знаком после запятой
function seconds(from: number): number {
  return Math.round((performance.now() - from) / 100) / 10;
}

// Время корзины есть не у каждого прогона: прогона без корзины в p95 нет
function cartTimes(results: RunResult[]): number[] {
  return results.map((result) => result.cartSeconds)
    .filter((value): value is number => value !== null);
}

// Событие SSE: заголовок event и данные data
interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

// Разбираем буфер по пустой строке: событие считаем цельным только тогда,
// когда пришла его граница, иначе замер времени опоздает
function takeEvents(buffer: string): { events: SseEvent[]; rest: string } {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: SseEvent[] = [];
  for (const part of parts) {
    let event = "message";
    let data = "";
    for (const line of part.split("\n")) {
      if (line.startsWith("event: ")) event = line.slice(7).trim();
      else if (line.startsWith("data: ")) data += line.slice(6);
    }
    if (data === "") continue;
    try {
      events.push({ event, data: JSON.parse(data) as Record<string, unknown> });
    } catch {
      // Неполный или повреждённый блок пропускаем: замер важнее
    }
  }
  return { events, rest };
}

async function runCase(
  testCase: EvalCase,
  run: number,
): Promise<RunResult> {
  const startedAt = performance.now();
  const request = new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: testCase.prompt }],
    }),
  });
  const response = await handleChatRequest(request);

  if (!response.ok || !response.body) {
    const reason = await response.text();
    return {
      caseId: testCase.id,
      run,
      ttftSeconds: seconds(startedAt),
      cartSeconds: seconds(startedAt),
      passed: false,
      failures: [`HTTP ${response.status}: ${reason}`],
      bannedFound: [],
      cart: null,
    };
  }

  const mark: StreamMark = { ttft: null, cart: null, done: null, error: null };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  // Замеры ставим сразу на каждой порции: стрим читаем по мере поступления
  const apply = (item: SseEvent) => {
    if (item.event === "text") {
      mark.ttft ??= seconds(startedAt);
    } else if (item.event === "done") {
      mark.cart ??= seconds(startedAt);
      mark.done = item.data as StreamMark["done"];
    } else if (item.event === "error") {
      mark.cart ??= seconds(startedAt);
      mark.error = String(item.data["error"] ?? "Ошибка помощника");
    }
  };

  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const { events, rest } = takeEvents(buffer);
    buffer = rest;
    for (const item of events) apply(item);
  }
  // Хвост без завершающей пустой строки: добираем и его
  buffer += decoder.decode();
  for (const item of takeEvents(buffer + "\n\n").events) apply(item);

  // Корзины нет при cartError, при ошибке и когда стрима с done не было
  const cart = mark.done && !mark.error && !mark.done.cartError
    ? mark.done.cart ?? null
    : null;
  const check = checkCart(testCase, cart);
  const failures = [...check.failures];
  if (mark.error) failures.push(mark.error);
  if (!mark.done && !mark.error) failures.push("стрим без события done");

  return {
    caseId: testCase.id,
    run,
    ttftSeconds: mark.ttft ?? mark.cart ?? seconds(startedAt),
    cartSeconds: mark.cart,
    passed: failures.length === 0,
    failures,
    bannedFound: check.bannedFound,
    cart,
  };
}

function readCases(): EvalCase[] {
  const text = Deno.readTextFileSync(new URL("cases.json", RUNS_DIR));
  return JSON.parse(text) as EvalCase[];
}

// Строка таблицы: p95 по замерам, замеров нет — прочерк
function p95Cell(values: number[]): string {
  return values.length === 0 ? "—" : percentile(values, 95).toFixed(1);
}

// Запрет нарушен: число прогонов или прочерк, когда нарушений не было
function bannedCell(results: RunResult[]): string {
  const count =
    results.filter((result) => result.bannedFound.length > 0).length;
  return count === 0 ? "—" : String(count);
}

function row(
  prompt: string,
  results: RunResult[],
): string {
  const passed = results.filter((result) => result.passed).length;
  return `| ${prompt} | ${passed} из ${results.length} | ${
    bannedCell(results)
  } | ${p95Cell(results.map((result) => result.ttftSeconds))} | ${
    p95Cell(cartTimes(results))
  } |`;
}

// Строка про цель: null-цель не сравниваем — числа с бизнесом нет
function goalLine(
  label: string,
  measured: number,
  target: number | null,
): string {
  if (target === null) return `${label}: ${measured} — цель не задана`;
  const met = measured <= target;
  return `${label}: ${measured} — цель ${target} — ${
    met ? "выполнено" : "нарушено"
  }`;
}

function renderReport(
  results: RunResult[],
  cases: EvalCase[],
  runs: number,
  productCount: number,
  model: string,
): string {
  const lines: string[] = [];
  lines.push("# Отчёт прогонов помощника", "");
  lines.push(`Дата: ${new Date().toISOString()}`);
  lines.push(`Модель: ${model}`);
  lines.push(`Товаров в каталоге: ${productCount}`);
  lines.push(`Прогонов: ${cases.length} × ${runs}`);
  lines.push("");
  lines.push(
    "| Запрос | Прошли правила | Запрет нарушен | Первый токен p95, с | Корзина p95, с |",
  );
  lines.push("| --- | --- | --- | --- | --- |");

  for (const testCase of cases) {
    lines.push(
      row(
        testCase.prompt,
        results.filter((result) => result.caseId === testCase.id),
      ),
    );
  }
  lines.push(row("Итого", results));
  lines.push("");

  const ttftMeasured = Number(
    p95Cell(results.map((result) => result.ttftSeconds)),
  );
  lines.push(goalLine("Первый токен p95, с", ttftMeasured, SLO.ttftP95Seconds));
  lines.push(
    goalLine(
      "Корзина p95, с",
      Number(p95Cell(cartTimes(results))),
      SLO.cartP95Seconds,
    ),
  );
  // Долю показываем в процентах, цель сравниваем в долях
  const rate = passRate(results);
  const ratePercent = Math.round(rate * 1000) / 10;
  const rateTargetPercent = SLO.passRate === null
    ? null
    : Math.round(SLO.passRate * 1000) / 10;
  if (rateTargetPercent === null) {
    lines.push(`Доля прошедших прогоны, %: ${ratePercent} — цель не задана`);
  } else {
    const met = rate >= SLO.passRate!;
    lines.push(
      `Доля прошедших прогоны, %: ${ratePercent} — цель ${rateTargetPercent} — ${
        met ? "выполнено" : "нарушено"
      }`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

async function main(): Promise<number> {
  const required = ["LAVKA_BASE_URL", "LAVKA_MODEL", "LAVKA_API_KEY"];
  const missing = required.filter((name) => !Deno.env.get(name));
  if (missing.length > 0) {
    console.error(`Не заданы переменные: ${missing.join(", ")}`);
    return 1;
  }

  const model = Deno.env.get("LAVKA_MODEL")!;
  const runs = Number(Deno.env.get("EVALS_RUNS") ?? DEFAULT_RUNS);
  const only = Deno.env.get("EVALS_CASE");
  const all = readCases();
  const cases = only ? all.filter((testCase) => testCase.id === only) : all;
  if (cases.length === 0) {
    console.error(`Нет кейса с идентификатором ${only ?? "(пусто)"}`);
    return 1;
  }

  const results: RunResult[] = [];
  // Один запрос за раз: параллельные прогоны мерили бы очередь, а не модель
  for (const testCase of cases) {
    for (let run = 1; run <= runs; run++) {
      const result = await runCase(testCase, run);
      results.push(result);
      const tail = result.passed ? "ok" : `FAIL: ${result.failures.join("; ")}`;
      console.log(
        `${testCase.id} #${run} ttft=${result.ttftSeconds.toFixed(1)} cart=${
          result.cartSeconds === null ? "—" : result.cartSeconds.toFixed(1)
        } ${tail}`,
      );
    }
  }

  const productCount = getProducts().length;
  await Deno.writeTextFile(
    new URL("results.json", RUNS_DIR),
    JSON.stringify(results, null, 2) + "\n",
  );
  await Deno.writeTextFile(
    new URL("report.md", RUNS_DIR),
    renderReport(results, cases, runs, productCount, model),
  );

  const code = exitCode(results, SLO);
  if (code === 1) console.error("Прогоны нарушили запрет или цель");
  return code;
}

if (import.meta.main) Deno.exit(await main());
