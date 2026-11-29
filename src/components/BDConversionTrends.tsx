import { useMemo, useState } from "react";
import { ConversionGraph } from "./ConversionGraph";
import { WeeklyRevenueInput } from "./WeeklyRevenueInput";
import { conversionMonths, leadCreationDay, metricValue, periodOfLead, treated, visited, type Counts, type Lead, type Metric } from "../lib/weeklySales";
import { revenueForWeek, type RevenueEntry } from "../lib/weeklyRevenue";
import "./BDConversionTrends.css";

type Props = {
  leads: Lead[]; selectedBd: string; bdNames: string[]; createdFrom: string; createdTo: string;
  entries: RevenueEntry[]; onRevenueChange: (rows: RevenueEntry[]) => void;
  onDetails: (title: string, leads: Lead[]) => void;
};
const metricNames = {
  o2i: "O2I", l2o: "L2O", l2i: "L2I", opd: "Total OPD", ipd: "Total IPD", achieved: "Achieved Target (₹)",
} as const;
const rates = ["l2o", "l2i", "o2i"] as const;
const periods = ["Week 1", "Week 2", "Week 3", "Week 4"];
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (key: string) => monthFmt.format(new Date(key + "-01T00:00:00Z"));
const moneyFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const money = (value: number | null) => value == null ? "—" : moneyFmt.format(value);
const revenueCell = (amount: number | null, count: number, expected: number) =>
  amount == null && count > 0 && count < expected ? "— (" + count + "/" + expected + " BDs)" : money(amount);
const pct = (value: number | null) => value == null ? "—" : value.toFixed(1) + "%";
const achievement = (actual: number | null, target: number | null) =>
  actual != null && target != null && target > 0 ? pct(100 * actual / target) : "—";
const keyFor = (month: string, week: number) => month + "/" + week;
const toDay = (date: string) => Date.parse(date + "T00:00:00Z") / 86400000;
type GraphMode = "compare" | "monthly" | "weekly";
const modes: [GraphMode, string][] = [["compare", "Compare months"], ["monthly", "Monthly trends"], ["weekly", "Historical weeks"]];

export function BDConversionTrends({ leads, selectedBd, bdNames, createdFrom, createdTo, entries, onRevenueChange, onDetails }: Props) {
  const months = useMemo(() => conversionMonths(leads, selectedBd, createdFrom, createdTo), [leads, selectedBd, createdFrom, createdTo]);
  const [selection, setSelection] = useState<"recent" | "all" | string[]>("recent");
  const [mode, setMode] = useState<GraphMode>("compare");
  const [metric, setMetric] = useState<Metric | "achieved">("o2i");
  const [detailMonth, setDetailMonth] = useState("");
  const included = months.filter((m, i) => selection === "recent" ? i >= months.length - 3 : selection === "all" || selection.includes(m.key));
  const selectedKeys = included.map((m) => m.key);
  const detail = included.find((m) => m.key === detailMonth) ?? included[included.length - 1];
  const scopedWeeks = useMemo(() => {
    const rosters = new Map<string, Set<string>>(), rows = new Map<string, Lead[]>();
    const start = createdFrom ? toDay(createdFrom) : -Infinity, end = createdTo ? toDay(createdTo) : Infinity;
    for (const lead of leads) {
      const p = periodOfLead(lead);
      if (!p) continue;
      const key = keyFor(p.month, p.week), owner = lead.Owner?.trim() || "Unassigned";
      if (!rosters.has(key)) rosters.set(key, new Set());
      rosters.get(key)!.add(owner);
      const day = leadCreationDay(lead);
      if ((selectedBd && owner !== selectedBd) || day < start || day > end) continue;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(lead);
    }
    return { rosters, rows };
  }, [leads, selectedBd, createdFrom, createdTo]);
  const revenue = useMemo(() => {
    const grouped = new Map<string, RevenueEntry[]>();
    for (const entry of entries) {
      const key = keyFor(entry.month, entry.week);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(entry);
    }
    const totals = new Map<string, ReturnType<typeof revenueForWeek>>();
    for (const m of months) for (const w of m.weeks) {
      const key = keyFor(m.key, w.week);
      totals.set(key, revenueForWeek(grouped.get(key) ?? [], m.key, w.week, selectedBd, [...(scopedWeeks.rosters.get(key) ?? [])]));
    }
    return totals;
  }, [entries, months, scopedWeeks, selectedBd]);
  const monthlyOrWeekly = mode === "monthly"
    ? included.map((m) => ({ label: monthName(m.key), counts: m.totals as Counts | null }))
    : mode === "weekly" ? included.flatMap((m) => m.weeks.map((w) => ({
      label: monthName(m.key) + " W" + w.week, counts: w.covered ? w : null,
    }))) : [];
  const graphSeries = mode === "compare" ? included.map((m) => ({
    name: monthName(m.key),
    values: m.weeks.map((w) => !w.covered ? null : metric === "achieved"
      ? revenue.get(keyFor(m.key, w.week))?.achieved ?? null : metricValue(w, metric)),
  })) : rates.map((rate) => ({ name: metricNames[rate], values: monthlyOrWeekly.map(({ counts }) => counts ? metricValue(counts, rate) : null) }));
  const graphUnit = mode !== "compare" || (metric !== "opd" && metric !== "ipd" && metric !== "achieved") ? "percent" : metric === "achieved" ? "inr" : "count";
  const scope = selectedBd || "All BDs";
  return <section className="bd-conversions" aria-labelledby="bd-conversions-heading">
    <h2 id="bd-conversions-heading">BD Conversion Trends</h2>
    <p className="sales-help">{scope} · Compare any months in the lead dump. Created from/to applies; T-7, T-14 and T-30 do not limit this report.</p>
    {!months.length ? <p className="sales-help">No months with valid creation dates in this range.</p> : <>
      <div className="sales-toolbar">
        <details className="month-picker">
          <summary>Months: {selectedKeys.length} of {months.length} selected</summary>
          <div className="month-actions">
            <button type="button" onClick={() => setSelection("all")}>Select all months</button>
            <button type="button" onClick={() => setSelection([])}>Clear</button>
          </div>
          <div className="month-choices">{months.map((m) => <label key={m.key}>
            <input type="checkbox" checked={selectedKeys.includes(m.key)} onChange={(e) => setSelection(e.target.checked ? [...selectedKeys, m.key] : selectedKeys.filter((k) => k !== m.key))} />
            {monthName(m.key)}
          </label>)}</div>
        </details>
        <div className="sales-tabs" role="group" aria-label="Conversion trend view">
          {modes.map(([id, label]) => <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
        </div>
        {mode === "compare" && <label>Compare metric <select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
          {Object.entries(metricNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>}
      </div>
      {!detail ? <p>Select at least one month to see the graph and scorecard.</p> : <>
        <ConversionGraph key={mode} unit={graphUnit}
          title={(mode === "compare" ? metricNames[metric] + " by week of month" : mode === "monthly" ? "Monthly conversion rates" : "Historical weekly conversion rates") + " · " + scope}
          labels={mode === "compare" ? periods : monthlyOrWeekly.map((p) => p.label)} series={graphSeries} />
        <p className="sales-help">Weeks use lead creation dates (UTC): 1–7, 8–14, 15–21, and 22–month end. Partial weeks include only the available dates. OPD counts visits, not bookings. L2O = visits ÷ leads; L2I = IPD done ÷ leads; O2I = IPD done ÷ OPD visits. These are current-status ratios, not tracked patient journeys. A missing denominator leaves a gap.</p>
        <div className="sales-reference-table">
          <div className="scorecard-heading"><h3>Weekly scorecard</h3>
            <label>Scorecard month <select value={detail.key} onChange={(e) => setDetailMonth(e.target.value)}>
              {included.map((m) => <option key={m.key} value={m.key}>{monthName(m.key)}</option>)}
            </select></label>
          </div>
          <div className="analyst-scroll"><table aria-label={"Weekly scorecard for " + monthName(detail.key)}>
            <thead><tr>{["Week", "Leads", "Total OPD (visits)", "Total IPD", "L2O", "L2I", "O2I", "Revenue target", "Revenue achieved", "Achievement %"].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>{detail.weeks.map((w) => {
              const key = keyFor(detail.key, w.week), amounts = revenue.get(key)!;
              return <tr key={key}><th scope="row">Week {w.week}{w.partial ? " (partial)" : !w.covered ? " (outside range)" : ""}</th>
                {(["leads", "opd", "ipd"] as const).map((k) => <td key={k}>{!w.covered ? "—" : <button type="button" disabled={!w[k]} onClick={() => {
                  const rows = scopedWeeks.rows.get(key) ?? [];
                  onDetails(scope + " · " + monthName(detail.key) + " W" + w.week + " · " + k.toUpperCase(), k === "leads" ? rows : rows.filter(k === "opd" ? visited : treated));
                }}>{w[k].toLocaleString()}</button>}</td>)}
                {rates.map((r) => <td key={r}>{w.covered ? pct(metricValue(w, r)) : "—"}</td>)}
                <td>{w.covered ? revenueCell(amounts.target, amounts.targetCount, amounts.expected) : "—"}</td>
                <td>{w.covered ? revenueCell(amounts.achieved, amounts.achievedCount, amounts.expected) : "—"}</td>
                <td>{w.covered ? achievement(amounts.achieved, amounts.target) : "—"}</td></tr>;
            })}</tbody>
          </table></div>
          <p className="sales-help">Revenue is entered separately for a full reporting week, including when the lead dates cover only part of that week. Overall revenue requires an entry for every BD with a lead or revenue entry that week. Blank means missing; enter 0 for a confirmed zero.</p>
        </div>
        <details className="conversion-month-summary" open={mode === "monthly" ? true : undefined} key={mode === "monthly" ? "monthly" : "compact"}>
          <summary>Monthly totals and conversion rates</summary>
          <div className="analyst-scroll sales-reference-table"><table aria-label="Monthly totals and conversion rates">
            <thead><tr>{["Month", "Leads", "Total OPD (visits)", "Total IPD", "L2O", "L2I", "O2I"].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>{included.map((m) => <tr key={m.key}><th scope="row">{monthName(m.key)}{m.weeks.some((w) => !w.covered || w.partial) ? " (partial)" : ""}</th>
              <td>{m.totals.leads}</td><td>{m.totals.opd}</td><td>{m.totals.ipd}</td>
              {rates.map((r) => <td key={r}>{pct(metricValue(m.totals, r))}</td>)}</tr>)}</tbody>
          </table></div>
        </details>
      </>}
      <WeeklyRevenueInput months={months.map((m) => m.key)} bdNames={bdNames} selectedBd={selectedBd} entries={entries} onChange={onRevenueChange} />
    </>}
  </section>;
}
