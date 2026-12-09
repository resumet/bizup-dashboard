import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { completeBusinessTripPayment } from "./server";

function context(handler: (url: URL, init?: RequestInit) => Response) {
  const admin = createClient("https://fixture.example", "fixture-key", {
    global: { fetch: async (input, init) => handler(new URL(input.toString()), init) },
  });
  return { admin, workspaceId: "workspace", user: { id: "user" }, isSuperAdmin: true };
}

test("지급대기 중인 같은 버전의 보고서에서 지급 상태와 시각만 갱신한다", async () => {
  const calls: string[] = [];
  const ctx = context((url, init) => {
    calls.push(init?.method ?? "");
    const query = url.searchParams;
    assert.equal(query.get("workspace_id"), "eq.workspace");
    assert.equal(query.get("id"), "eq.report");
    assert.equal(query.get("version"), "eq.3");
    assert.equal(query.get("payment_completed"), "eq.false");
    const patch = JSON.parse(String(init?.body));
    assert.ok(Number.isFinite(Date.parse(patch.payment_completed_at)));
    assert.deepEqual(patch, {
      payment_completed: true, payment_completed_at: patch.payment_completed_at,
      updated_at: patch.payment_completed_at, version: 4,
    });
    return Response.json([{ id: "report" }]);
  });
  await assert.rejects(completeBusinessTripPayment({ ...ctx, isSuperAdmin: false }, "report", 3), { status: 403 });
  await completeBusinessTripPayment(ctx, "report", 3);
  assert.deepEqual(calls, ["PATCH"]);
});

test("중복 지급완료는 성공하고 변경된 미지급 보고서와 없는 보고서는 구분한다", async () => {
  for (const [row, status] of [[{ payment_completed: true }, 200], [{ payment_completed: false }, 409], [null, 404]] as const) {
    const ctx = context((url, init) => {
      assert.equal(url.searchParams.get("workspace_id"), "eq.workspace");
      assert.equal(url.searchParams.get("id"), "eq.report");
      return Response.json(init?.method === "PATCH" || !row ? [] : [row]);
    });
    const request = completeBusinessTripPayment(ctx, "report", 3);
    if (status === 200) await request;
    else await assert.rejects(request, { status });
  }
});
