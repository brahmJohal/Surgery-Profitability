import assert from "node:assert/strict";
import test from "node:test";
import {
  booked, visited, treated, conversionMonths, metricValue, periodOfLead,
  resolveCreationRange, leadCreationDay,
} from "../src/lib/weeklySales.ts";

const row = (date, status = "NEW", sub = "", owner = "BD A") =>
  ({ "Created At": date, Status: status, "Sub-status": sub, Owner: owner });
const opd = (d, owner) => row(d, "converted", " OPD_VISITED", owner);
const ipd = (d, owner) => row(d, "closed", "SUCCESSFULLY_TREATED ", owner);

test("UTC month and week boundaries, leap day and newest year", () => {
  const dates = [
    "2023-12-31", "2024-01-01T01:00:00+05:30", "2024-01-01", "2024-01-07",
    "2024-01-08", "2024-01-14", "2024-01-15", "2024-01-21", "2024-01-22",
    "2024-01-28", "2024-01-29", "2024-01-31", "2024-02-29", "invalid",
  ];
  const leads = dates.map(d => row(d));
  const months = conversionMonths(leads.reverse(), "", "", "");
  assert.deepEqual(months.map(m => m.key), ["2023-12", "2024-01", "2024-02"]);
  assert.deepEqual(months.map(m => m.totals.leads), [2, 10, 1]);
  assert.deepEqual(months[1].weeks.map(w => w.leads), [2, 2, 2, 4]);
  assert.deepEqual(periodOfLead(row(dates[1])), { month: "2023-12", week: 4 });
  assert.deepEqual(periodOfLead(row("2024-02-29")), { month: "2024-02", week: 4 });
  assert.equal(periodOfLead(row("invalid")), null);
});

test("attendance, not bookings, supplies OPD; only CLOSED + SUCCESSFULLY_TREATED supplies IPD", () => {
  const booking = row("2026-05-01", "CONVERTED", "OPD_BOOKED");
  const visit = opd("2026-05-02");
  assert.equal(booked(booking), true);
  assert.equal(visited(booking), false);
  assert.equal(booked(visit), true);
  const other = row("2026-05-05", "CLOSED", "CASE_COMPLETED");
  assert.equal(treated(other), false);
  const months = conversionMonths([booking, visit, ipd("2026-05-03"), ipd("2026-05-04"), other], "", "", "");
  assert.deepEqual(months[0].totals, { leads: 5, opd: 1, ipd: 2 });
  assert.equal(metricValue(months[0].weeks[0], "o2i"), 200);
});

test("BD scoping keeps the same months and coverage as overall, even without BD matches", () => {
  const leads = [row("2026-01-03"), opd("2026-01-10", "  BD B "), ipd("2026-02-04", "")];
  const [jan, feb] = conversionMonths(leads, "BD B", "", "");
  assert.deepEqual(jan.totals, { leads: 1, opd: 1, ipd: 0 });
  assert.deepEqual(feb.totals, { leads: 0, opd: 0, ipd: 0 });
  assert.deepEqual(jan.weeks.map(w => [w.covered, w.partial]), [[true,true],[true,false],[true,false],[true,false]]);
  assert.deepEqual(feb.weeks.map(w => [w.covered, w.partial]), [[true,true],[false,false],[false,false],[false,false]]);
  assert.equal(conversionMonths(leads, "Unassigned", "", "")[1].totals.ipd, 1);
});

test("custom bounds are inclusive; exclude out-of-range months and mark clipped slots", () => {
  const leads = [1, 7, 8, 15, 20, 21, 31].map(day => opd("2026-01-" + String(day).padStart(2, "0")));
  leads.push(ipd("2026-03-10"));
  const [month] = conversionMonths(leads, "", "2026-01-08", "2026-01-20");
  assert.deepEqual(month.weeks.map(w => [w.opd, w.covered, w.partial]), [
    [0, false, false], [1, true, false], [2, true, true], [0, false, false],
  ]);
  assert.deepEqual(conversionMonths(leads, "", "2026-01-20", "2026-01-19"), []);
  assert.deepEqual(conversionMonths(leads, "", "2026-04-01", ""), []);
  assert.deepEqual(conversionMonths([row("")], "", "", ""), []);
  assert.deepEqual(conversionMonths(leads, "", "", "").map(m => m.key), ["2026-01", "2026-03"]);
});

test("monthly ratios are derived from total counts; unavailable denominator is not zero percent", () => {
  const leads = [opd("2026-01-01"), opd("2026-01-09"), ...Array.from({ length: 8 }, () => ipd("2026-01-09"))];
  const [month] = conversionMonths(leads, "", "", "");
  assert.equal(metricValue(month.totals, "l2o"), 20);
  assert.equal(metricValue(month.totals, "l2i"), 80);
  assert.equal(metricValue(month.totals, "o2i"), 400);
  assert.equal(metricValue(month.totals, "opd"), 2);
  assert.equal(metricValue(month.totals, "ipd"), 8);
  assert.equal(metricValue(month.weeks[2], "l2o"), null);
  assert.equal(metricValue({ leads: 3, opd: 0, ipd: 1 }, "o2i"), null);
  assert.equal(metricValue({ leads: 3, opd: 1, ipd: 0 }, "o2i"), 0);
});

test("existing dashboard presets stay anchored to the newest valid file date", () => {
  const [a, b] = [row("2026-08-01"), row("2026-11-21")];
  const last = leadCreationDay(b);
  assert.deepEqual(resolveCreationRange([a, b, row("")], 14, "", ""), { startDay: last - 13, endDay: last });
  assert.deepEqual(resolveCreationRange([a, b], 7, "", "2026-08-01"), { startDay: leadCreationDay(a), endDay: leadCreationDay(a) });
  assert.equal(resolveCreationRange([a, b], 7, "2026-08-02", "2026-08-01"), null);
});
