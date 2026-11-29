export type Lead = Record<string, string>;
export type CreationRange = { startDay: number; endDay: number };
export type Counts = { leads: number; opd: number; ipd: number };
export type WeekBucket = Counts & { week: 1 | 2 | 3 | 4; covered: boolean; partial: boolean };
export type MonthBucket = { key: string; weeks: WeekBucket[]; totals: Counts };
export type Metric = "l2o" | "l2i" | "o2i" | "opd" | "ipd";

const DAY_MS = 86_400_000;
const normalize = (value?: string) => (value || "").trim().toUpperCase();

export const visited = (row: Lead) =>
  normalize(row.Status) === "CONVERTED" && normalize(row["Sub-status"]) === "OPD_VISITED";
export const booked = (row: Lead) =>
  normalize(row.Status) === "CONVERTED" &&
  ["OPD_BOOKED", "OPD_VISITED"].includes(normalize(row["Sub-status"]));
export const treated = (row: Lead) =>
  normalize(row.Status) === "CLOSED" && normalize(row["Sub-status"]) === "SUCCESSFULLY_TREATED";

export const leadCreationDay = (row: Lead) =>
  Math.floor(Date.parse(row["Created At"] || "") / DAY_MS);

export function resolveCreationRange(
  leads: readonly Lead[], windowDays: number, createdFrom: string, createdTo: string,
): CreationRange | null {
  let earliest = Infinity, latest = -Infinity;
  for (const lead of leads) {
    const day = leadCreationDay(lead);
    if (!Number.isFinite(day)) continue;
    earliest = Math.min(earliest, day);
    latest = Math.max(latest, day);
  }
  if (!Number.isFinite(latest)) return null;

  const custom = Boolean(createdFrom || createdTo);
  const utcDay = (date: string) => Date.parse(date + "T00:00:00Z") / DAY_MS;
  const startDay = createdFrom ? utcDay(createdFrom) : custom ? earliest : latest - windowDays + 1;
  const endDay = createdTo ? utcDay(createdTo) : latest;
  return Number.isInteger(startDay) && Number.isInteger(endDay) && startDay <= endDay
    ? { startDay, endDay }
    : null;
}

const emptyCounts = (): Counts => ({ leads: 0, opd: 0, ipd: 0 });
const weeks = [1, 2, 3, 4] as const;

function utcPeriod(day: number) {
  const date = new Date(day * DAY_MS);
  const dayOfMonth = date.getUTCDate();
  return {
    month: date.toISOString().split("T")[0].slice(0, -3),
    week: weeks[Math.min(3, Math.floor((dayOfMonth - 1) / 7))],
    monthStart: day - dayOfMonth + 1,
  };
}

export function periodOfLead(row: Lead): { month: string; week: WeekBucket["week"] } | null {
  const day = leadCreationDay(row);
  if (!Number.isFinite(day)) return null;
  const { month, week } = utcPeriod(day);
  return { month, week };
}

export function metricValue(counts: Counts, metric: Metric): number | null {
  if (metric === "opd" || metric === "ipd") return counts[metric];
  const numerator = metric === "l2o" ? counts.opd : counts.ipd;
  const denominator = metric === "o2i" ? counts.opd : counts.leads;
  return denominator > 0 ? numerator / denominator * 100 : null;
}

/** Creation cohorts, not visit or surgery dates. Input is deduplicated file-wide. */
export function conversionMonths(
  leads: readonly Lead[], selectedBd: string, createdFrom: string, createdTo: string,
): MonthBucket[] {
  let first = Infinity, last = -Infinity;
  const monthStarts = new Map<string, number>();
  const dated = [];
  for (const lead of leads) {
    const day = leadCreationDay(lead);
    if (!Number.isFinite(day)) continue;
    const { month: key, week, monthStart } = utcPeriod(day);
    monthStarts.set(key, monthStart);
    first = Math.min(first, day);
    last = Math.max(last, day);
    if (!selectedBd || (lead.Owner?.trim() || "Unassigned") === selectedBd)
      dated.push({ lead, day, key, slot: week - 1 });
  }
  if (createdFrom) first = Math.max(first, Date.parse(createdFrom + "T00:00:00Z") / DAY_MS);
  if (createdTo) last = Math.min(last, Date.parse(createdTo + "T00:00:00Z") / DAY_MS);
  if (!Number.isFinite(first) || !Number.isFinite(last) || first > last) return [];

  const result = new Map<string, MonthBucket>();
  for (const [key, start] of [...monthStarts].sort((a, b) => a[1] - b[1])) {
    const nextMonth = new Date(start * DAY_MS);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const end = nextMonth.getTime() / DAY_MS - 1;
    if (start > last || end < first) continue;
    result.set(key, {
      key, totals: emptyCounts(),
      weeks: weeks.map((week) => {
        const from = start + 7 * (week - 1);
        const to = week === 4 ? end : from + 6;
        const covered = from <= last && to >= first;
        return { ...emptyCounts(), week, covered, partial: covered && (from < first || to > last) };
      }),
    });
  }
  for (const { lead, day, key, slot } of dated) {
    if (day < first || day > last) continue;
    const month = result.get(key)!;
    const week = month.weeks[slot];
    week.leads++;
    if (visited(lead)) week.opd++;
    if (treated(lead)) week.ipd++;
  }
  for (const month of result.values()) {
    for (const week of month.weeks) {
      month.totals.leads += week.leads;
      month.totals.opd += week.opd;
      month.totals.ipd += week.ipd;
    }
  }
  return [...result.values()];
}
