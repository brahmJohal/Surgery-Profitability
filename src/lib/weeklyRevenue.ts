/** Revenue entries contain weekly amounts only. No lead or patient data belongs here. */
export type RevenueEntry = {
  month: string;
  week: number;
  bd: string;
  target: number | null;
  achieved: number | null;
};

const header = ["Month", "Week", "BD", "Target", "Achieved"];
const key = (entry: Pick<RevenueEntry, "month" | "week" | "bd">) =>
  JSON.stringify([entry.month, entry.week, entry.bd]);

export function parseAmount(input: string): number | null {
  const value = input.trim();
  if (!value) return null;
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) {
    throw new Error("Enter a non-negative rupee amount, with up to two decimal places and no commas.");
  }
  return Number(value);
}

function validateEntry(entry: RevenueEntry) {
  if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(entry.month)) throw new Error("Use YYYY-MM for the month.");
  if (!Number.isInteger(entry.week) || entry.week < 1 || entry.week > 4) throw new Error("Week must be 1, 2, 3 or 4.");
  if (!entry.bd.trim() || /[\u0000-\u001f\u007f]/.test(entry.bd) || /^[=+@-]/.test(entry.bd.normalize("NFKC").trimStart())) {
    throw new Error("BD must be a name, without control characters or a formula prefix.");
  }
  for (const value of [entry.target, entry.achieved]) {
    if (value !== null) parseAmount(String(value));
  }
  if (entry.target === null && entry.achieved === null) throw new Error("Enter a target or an achieved amount. Use 0 for a confirmed zero.");
}

// A revenue record is exactly one line. Reject malformed quoting rather than changing a name or amount.
function fields(line: string): string[] {
  const result: string[] = [];
  const token = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
  do {
    const match = token.exec(line);
    if (!match) throw new Error("Invalid CSV quoting. Use double quotes around names containing commas or quotes.");
    result.push(match[1] === undefined ? match[2] : match[1].replace(/""/g, '"'));
    if (!match[3]) return result;
  } while (token.lastIndex <= line.length);
  return result;
}

export function parseRevenueCsv(source: string): RevenueEntry[] {
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const names = fields(lines.shift() ?? "").map((name) => name.trim().toLowerCase());
  const columns = header.map((name) => names.indexOf(name.toLowerCase()));
  if (names.length !== header.length || columns.some((offset) => offset < 0)) throw new Error("Expected these five columns: " + header.join(", ") + ".");
  const seen = new Set<string>();
  const entries: RevenueEntry[] = [];
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    try {
      const values = fields(line);
      if (values.length !== header.length) throw new Error("Expected five columns.");
      const [month, week, bd, target, achieved] = columns.map((offset) => values[offset].trim());
      if (!/^[1-4]$/.test(week)) throw new Error("Week must be 1, 2, 3 or 4.");
      const entry = { month, week: Number(week), bd, target: parseAmount(target), achieved: parseAmount(achieved) };
      validateEntry(entry);
      if (seen.has(key(entry))) throw new Error("Duplicate month, week and BD.");
      seen.add(key(entry));
      entries.push(entry);
    } catch (err) {
      throw new Error(`Row ${index + 2}: ${err instanceof Error ? err.message : "Invalid revenue entry."}`);
    }
  });
  if (!entries.length) throw new Error("No weekly revenue entries found in this file.");
  return entries;
}

/** Explicit upserts: replacing a matching row also replaces its blank fields. */
export function mergeRevenueEntries(existing: readonly RevenueEntry[], incoming: readonly RevenueEntry[]) {
  const rows = new Map(existing.map((entry) => [key(entry), entry]));
  for (const entry of incoming) {
    validateEntry(entry);
    rows.set(key(entry), entry);
  }
  return [...rows.values()];
}

export function revenueCsv(entries: readonly RevenueEntry[]) {
  const ordered = [...entries].sort((a, b) => a.month.localeCompare(b.month) || a.week - b.week || a.bd.localeCompare(b.bd));
  return [header.join(","), ...ordered.map((entry) => {
    validateEntry(entry);
    return [entry.month, entry.week, '"' + entry.bd.replace(/"/g, '""') + '"', entry.target ?? "", entry.achieved ?? ""].join(",");
  })].join("\r\n") + "\r\n";
}

export function revenueForWeek(entries: readonly RevenueEntry[], month: string, week: number, selectedBd: string, bdNames: readonly string[]) {
  const slice = entries.filter((e) => e.month === month && e.week === week && (!selectedBd || e.bd === selectedBd));
  const expected = selectedBd ? 1 : new Set([...bdNames, ...slice.map((e) => e.bd)]).size;
  const targetCount = slice.filter((e) => e.target !== null).length;
  const achievedCount = slice.filter((e) => e.achieved !== null).length;
  const sum = (field: "target" | "achieved") => slice.reduce((total, e) => total + Math.round((e[field] ?? 0) * 100), 0) / 100;
  return {
    expected, targetCount, achievedCount,
    target: expected && targetCount === expected ? sum("target") : null,
    achieved: expected && achievedCount === expected ? sum("achieved") : null,
  };
}
