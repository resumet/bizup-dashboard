import assert from "node:assert/strict";
import test from "node:test";
import { settlementPeriods, summarizeFlow } from "./monthly-flow";

test("January settlement uses December revenue and November KST webinars", () => {
  assert.deepEqual(settlementPeriods("2027-01"), {
    month: "2027-01",
    sales: "2026-12",
    webinar: "2026-11",
    next: "2027-02",
    start: "2026-11-01T00:00:00+09:00",
    end: "2026-12-01T00:00:00+09:00",
  });
  assert.equal(settlementPeriods("2026-13"), null);
  assert.equal(settlementPeriods("2026-12")?.next, "2027-01");
});

test("paid status is independent of confirmation and does not remove expenses", () => {
  assert.deepEqual(
    summarizeFlow(100, [
      { amount: 70, confirmed: false, paid: true },
      { amount: 60, confirmed: true, paid: false },
      { amount: -10, confirmed: true, paid: false },
    ]),
    {
      confirmed: 50,
      estimated: 70,
      unpaid: 50,
      missing: 0,
      total: 120,
      difference: -20,
    },
  );
});

test("missing amounts block the net calculation, zero does not", () => {
  assert.equal(summarizeFlow(null, []).difference, null);
  assert.equal(summarizeFlow(0, []).difference, 0);
  assert.equal(
    summarizeFlow(100, [{ amount: null, paid: false, confirmed: false }])
      .difference,
    null,
  );
});
