import { useRef, useState } from "react";
import { mergeRevenueEntries, parseAmount, parseRevenueCsv, revenueCsv, type RevenueEntry } from "../lib/weeklyRevenue";

type Props = {
  months: readonly string[];
  bdNames: readonly string[];
  selectedBd: string;
  entries: RevenueEntry[];
  onChange: (next: RevenueEntry[]) => void;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const ranges = ["1–7", "8–14", "15–21", "22–month end"];

function AmountForm({ entry, save }: { entry: RevenueEntry; save: (entry: RevenueEntry) => void }) {
  const [target, setTarget] = useState(String(entry.target ?? ""));
  const [achieved, setAchieved] = useState(String(entry.achieved ?? ""));
  const [error, setError] = useState("");
  return <form className="sales-toolbar" onSubmit={(event) => {
    event.preventDefault();
    try {
      save({ ...entry, target: parseAmount(target), achieved: parseAmount(achieved) });
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save this entry."); }
  }}>
    <label>Weekly target (₹) <input type="text" inputMode="decimal" size={12} value={target} placeholder="Not entered" onChange={(e) => setTarget(e.target.value)} /></label>
    <label>Revenue achieved (₹) <input type="text" inputMode="decimal" size={12} value={achieved} placeholder="Not entered" onChange={(e) => setAchieved(e.target.value)} /></label>
    <button type="submit">Save entry</button>
    {error && <span role="alert">{error}</span>}
  </form>;
}

export function WeeklyRevenueInput({ months, bdNames, selectedBd, entries, onChange }: Props) {
  const [pickedMonth, setMonth] = useState("");
  const [pickedBd, setBd] = useState("");
  const [week, setWeek] = useState(1);
  const [message, setMessage] = useState("");
  const [fileError, setFileError] = useState("");
  const [pending, setPending] = useState<RevenueEntry[] | null>(null);
  const [reading, setReading] = useState(false);
  const uploadId = useRef(0);
  const names = [...new Set([...bdNames, ...entries.map((entry) => entry.bd)])].sort((a, b) => a.localeCompare(b));
  const month = months.includes(pickedMonth) ? pickedMonth : months[months.length - 1] || "";
  const bd = selectedBd || (names.includes(pickedBd) ? pickedBd : "");
  const entry = entries.find((e) => e.month === month && e.week === week && e.bd === bd)
    || { month, week, bd, target: null, achieved: null };
  async function preview(file: File) {
    const id = ++uploadId.current;
    setReading(true); setPending(null); setMessage(""); setFileError("");
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("Choose a weekly revenue CSV smaller than 4 MB.");
      const parsed = parseRevenueCsv(await file.text());
      if (uploadId.current === id) setPending(parsed);
    } catch (e) {
      if (uploadId.current === id) setFileError(e instanceof Error ? e.message : "Could not read this CSV.");
    } finally {
      if (uploadId.current === id) setReading(false);
    }
  }
  const download = () => {
    const data = new Blob(["\uFEFF", revenueCsv(entries)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url; link.download = entries.length ? "weekly-bd-revenue.csv" : "weekly-bd-revenue-template.csv";
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <details className="analyst-method">
    <summary>Enter or import weekly revenue targets and actuals</summary>
    <p className="sales-help">Enter amounts in rupees for a full reporting week. Leave an unknown amount blank; enter 0 for a confirmed zero. Revenue is separate from lead counts. Download your entries before leaving this dashboard to keep them.</p>
    <div className="sales-toolbar">
      <label>Revenue month <select value={month} onChange={(e) => { setMonth(e.target.value); setMessage(""); }}>
        {!months.length && <option value="">No months available</option>}
        {[...months].reverse().map((key) => <option key={key} value={key}>{dateFormat.format(new Date(key + "-01T00:00:00Z"))}</option>)}
      </select></label>
      <label>Revenue week <select value={week} onChange={(e) => { setWeek(Number(e.target.value)); setMessage(""); }}>
        {ranges.map((label, i) => <option key={label} value={i + 1}>Week {i + 1} ({label})</option>)}
      </select></label>
      <label>Revenue BD <select value={bd} disabled={Boolean(selectedBd)} onChange={(e) => { setBd(e.target.value); setMessage(""); }}>
        <option value="">Choose a BD</option>
        {names.map((name) => <option key={name} value={name}>{name}</option>)}
      </select></label>
    </div>
    {month && bd ? <AmountForm key={JSON.stringify(entry)} entry={entry} save={(next) => {
      onChange(mergeRevenueEntries(entries, [next]));
      setMessage("Revenue entry saved for " + bd + ", " + month + ", week " + week + ".");
    }} /> : <p className="sales-help">Choose a month and an individual BD to enter revenue. Overall is calculated from individual entries.</p>}
    <div className="sales-toolbar">
      <button type="button" onClick={download}>{entries.length ? "Download revenue CSV (" + entries.length + " entries)" : "Download CSV template"}</button>
      <label>Import revenue CSV <input type="file" accept=".csv,text/csv" onChange={(e) => {
        const file = e.target.files?.[0]; e.target.value = ""; if (file) void preview(file);
      }} /></label>
    </div>
    {reading && <p role="status">Reading revenue CSV…</p>}
    {pending && <div className="sales-toolbar">
      <span>{pending.length.toLocaleString()} valid entries. Importing replaces both amounts for matching BD, month and week entries, including blanks. Other entries are kept.</span>
      <button type="button" onClick={() => {
        onChange(mergeRevenueEntries(entries, pending)); setMessage("Imported " + pending.length + " weekly revenue entries."); setPending(null);
      }}>Confirm import</button>
      <button type="button" onClick={() => setPending(null)}>Cancel</button>
    </div>}
    {fileError && <p role="alert">{fileError}</p>}
    {message && <p role="status">{message}</p>}
  </details>;
}
