// Запись наблюдений без зарегистрированного провайдера: API отдаёт
// нерабочие инструменты, запись не должна бросать
import assert from "node:assert/strict";
import { beginChat, OUTCOMES, runInChatSpan } from "../lib/telemetry.ts";

Deno.test("telemetry: recording works without a registered meter", () => {
  const tel = beginChat();
  tel.setCartId("ABC234");
  tel.setGuard("Safe", []);
  tel.setOutputCut("too-long");
  tel.markGuardStart();
  tel.noteFirstToken();
  // finish кончит span и запишет гистограммы; повторный вызов — без эффекта
  tel.finish("cart");
  tel.finish("error");
  assert.ok(OUTCOMES.includes("cart"));
  assert.ok(OUTCOMES.includes("refused-output"));
});

Deno.test("telemetry: finish before guard start records no metric and does not throw", () => {
  const tel = beginChat();
  tel.finish("error");
});

Deno.test("telemetry: the request body runs in the span context", async () => {
  const tel = beginChat();
  const result = await runInChatSpan(tel, async () => {
    // контекст живёт и после await внутри колбэка
    await Promise.resolve();
    return "ok";
  });
  assert.equal(result, "ok");
});
