import test from "node:test";
import assert from "node:assert/strict";
import { mergeRevenueEntries, parseRevenueCsv, revenueCsv, revenueForWeek } from "../src/lib/weeklyRevenue.ts";

const nov = { month: "2026-11", week: 4 };
const a = { ...nov, bd: 'Alex, "A"', target: 100, achieved: 0 };
const b = { ...nov, bd: "Bea", target: 200, achieved: null };

test("all CSV amounts round-trip with zero, blank, escaped quotes, and commas", () => {
  const csv = revenueCsv([a, b]);
  assert.deepEqual(parseRevenueCsv("\uFEFF" + csv), [a, b]);
  assert.equal(revenueCsv([]), "Month,Week,BD,Target,Achieved\r\n");
});

test("CSV rejects inconsistent, ambiguous or unsafe rows before merging anything", () => {
  const head = "Month,Week,BD,Target,Achieved\n";
  for (const row of [
    "2026-11,9,A,10,2", "2026-13,1,A,10,2", '2026-11,1,"A,10,2',
    "2026-11,1,A,3,-3", "2026-11,1,A,,", "2026-11,1,+unsafe,1,2",
    '2026-11,1,"=@SUM(A1)",1,2', "2026-11,1,A,0.001,2", "2026-11,1,A,1,2,extra",
  ]) assert.throws(() => parseRevenueCsv(head + row), /Row 2/);
  assert.throws(() => parseRevenueCsv(head + "2026-11,1,A,1,2\n2026-11,1,A,1,3"), /Duplicate/);
  assert.throws(() => parseRevenueCsv("Phone,Amount\n1234,100"), /Expected these five columns/);
});

test("import updates one row without overwriting adjacent weeks or original entries", () => {
  const previous = [{ ...a, week: 1 }, a, b];
  const merged = mergeRevenueEntries(previous, [{ ...a, target: null, achieved: 65 }]);
  assert.deepEqual(merged, [previous[0], { ...a, target: null, achieved: 65 }, b]);
  assert.equal(previous[1].target, 100);
});

test("overall requires coverage; a known zero is different from missing revenue", () => {
  const everyone = [a, b, { ...a, week: 1, achieved: 999 }];
  const report = (bd, names) => revenueForWeek(everyone, nov.month, 4, bd, names);
  assert.deepEqual(report("", [a.bd, b.bd]), { expected: 2, targetCount: 2, achievedCount: 1, target: 300, achieved: null });
  assert.equal(report(a.bd, [a.bd, b.bd]).achieved, 0);
  assert.equal(report("", [a.bd, b.bd, "Unassigned"]).target, null);
  assert.equal(report("Unknown", [a.bd, b.bd]).target, null);
});

test("complete week adds currency to the nearest paise", () => {
  const rows = [{ ...a, achieved: 0.1 }, { ...b, achieved: 0.2 }];
  assert.equal(revenueForWeek(rows, nov.month, 4, "", [a.bd, b.bd]).achieved, 0.3);
});
