import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import "./ConversionGraph.css";

export type ConversionSeries = { name: string; values: (number | null)[] };
type Unit = "percent" | "count" | "inr";
type Props = { title: string; labels: string[]; series: ConversionSeries[]; unit: Unit; showValues?: boolean };

const exact = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
function format(value: number | null | undefined, unit: Unit, axis = false) {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = axis && value >= 10000 ? compact.format(value) : exact.format(value);
  return unit === "inr" ? `₹${text}` : unit === "percent" ? `${text}%` : text;
}
function tickStep(peak: number, unit: Unit) {
  const rough = peak / 4 || 1;
  const base = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 2.5, 5, 10].find((n) => n >= rough / base) ?? 10;
  const step = multiple * base;
  return unit === "count" ? Math.max(1, Math.ceil(step)) : step;
}
const colors = [
  ["#10775d", "#50c7a3"], ["#296bba", "#85baff"], ["#be4f24", "#ff9b74"],
  ["#7757a8", "#c7a5f6"], ["#966908", "#e4bd66"], ["#ad496d", "#f399b7"],
  ["#147c91", "#6bcde1"], ["#67722e", "#c0cd7e"],
];
const dashes = ["", "8 3", "3 3", "9 3 2 3"];

export function ConversionGraph({ title, labels, series, unit, showValues = true }: Props) {
  const headingId = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [detail, setDetail] = useState(false);
  const [inspected, inspect] = useState<number | null>(null);
  useEffect(() => {
    const node = plotRef.current;
    if (!node) return;
    const resize = () => setWidth(Math.max(1, Math.round(node.getBoundingClientRect().width)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const plotted = series.map((item, index) => {
    const color = colors[index % colors.length];
    const dash = dashes[Math.floor(index / colors.length) % dashes.length];
    return { ...item, dash, style: { "--series-light": color[0], "--series-dark": color[1] } as CSSProperties };
  });
  const visible = plotted.filter(({ name }) => !hidden.has(name));
  let peak = 0;
  let hasValues = false;
  for (const line of visible) {
    for (let i = 0; i < Math.min(labels.length, line.values.length); i++) {
      const value = line.values[i];
      if (value != null && Number.isFinite(value)) { hasValues = true; peak = Math.max(peak, value); }
    }
  }
  const step = tickStep(peak, unit);
  const steps = Math.max(1, Math.ceil(peak / step));
  const max = steps * step;
  const ticks = Array.from({ length: steps + 1 }, (_, i) => i * step);
  const height = 206, top = 14, bottom = 173;
  const left = Math.max(28, format(max, unit, true).length * 7 + 10);
  const right = Math.max(left + 1, width - 14);
  const x = (i: number) => labels.length === 1 ? (left + right) / 2 : left + i / Math.max(1, labels.length - 1) * (right - left);
  const y = (v: number) => bottom - v / max * (bottom - top);
  // First and last labels face inward. Leave enough room for period labels in a narrow chart.
  const longestLabel = labels.reduce((len, label) => Math.max(len, label.length), 0);
  const tickCount = Math.min(labels.length, Math.max(2, Math.floor((right - left) / Math.max(62, longestLabel * 7 + 20))));
  const labeledIndices = [...new Set(Array.from({ length: tickCount }, (_, i) => Math.round(i * (labels.length - 1) / Math.max(1, tickCount - 1))))];
  const active = inspected != null && inspected < labels.length ? inspected : null;
  function inspectAt(clientX: number, rect: DOMRect) {
    const pixel = (clientX - rect.left) / rect.width * width;
    inspect(Math.max(0, Math.min(labels.length - 1, Math.round((pixel - left) / (right - left) * (labels.length - 1)))));
  }
  return (
    <section className="conversion-graph" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      <div ref={plotRef} className="conversion-graph-plot">
        {hasValues ? <svg viewBox={`0 0 ${width} ${height}`} role="img"
          aria-label={`${title}. ${visible.length} visible series. ${showValues ? "Open chart values below for exact figures." : "See the table below for monthly figures."} Gaps indicate unavailable data.`}
          onPointerMove={(event) => { if (event.pointerType === "mouse") inspectAt(event.clientX, event.currentTarget.getBoundingClientRect()); }}
          onPointerDown={(event) => inspectAt(event.clientX, event.currentTarget.getBoundingClientRect())}
          onPointerLeave={(event) => { if (event.pointerType === "mouse") inspect(null); }}>
          {ticks.map((value) => <g key={value}>
            <line className="conversion-graph-grid" x1={left} x2={right} y1={y(value)} y2={y(value)} />
            <text x={left - 5} y={y(value) + 4} textAnchor="end">{format(value, unit, true)}</text>
          </g>)}
          {labeledIndices.map((i) => <text key={i} x={x(i)} y={bottom + 20}
            textAnchor={labels.length === 1 ? "middle" : i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle"}>{labels[i]}</text>)}
          {active != null && <line className="conversion-graph-guide" x1={x(active)} x2={x(active)} y1={top} y2={bottom} />}
          {visible.map((line) => {
            let continuing = false;
            const path: string[] = [];
            const dots = [];
            for (let i = 0; i < labels.length; i++) {
              const value = line.values[i];
              if (value == null || !Number.isFinite(value)) { continuing = false; continue; }
              path.push(`${continuing ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`);
              if (labels.length <= 40 || active === i || (!continuing && !Number.isFinite(line.values[i + 1]))) {
                dots.push(<circle key={i} cx={x(i)} cy={y(value)} r={i === active ? 4 : 2.7} fill="currentColor">
                  <title>{`${labels[i]} · ${line.name}: ${format(value, unit)}`}</title>
                </circle>);
              }
              continuing = true;
            }
            return <g key={line.name} className="conversion-graph-series" style={line.style}>
              <path d={path.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray={line.dash || undefined} />
              {dots}
            </g>;
          })}
        </svg> : <p className="conversion-graph-empty">{visible.length || !series.length ? "No values to plot for this selection." : "Select a series in the legend to show it."}</p>}
      </div>
      {series.length > 0 && <div className="conversion-graph-legend" aria-label="Show or hide chart series">
        {plotted.map((line) => <button type="button" key={line.name} style={line.style}
          aria-pressed={!hidden.has(line.name)} onClick={() => setHidden((current) => {
            const next = new Set(current); if (next.has(line.name)) next.delete(line.name); else next.add(line.name); return next;
          })}>
          <svg aria-hidden="true" width="21" height="8"><line className="conversion-graph-series" x1="0" x2="21" y1="4" y2="4" stroke="currentColor" strokeWidth="3" strokeDasharray={line.dash || undefined} /></svg>
          {line.name}
        </button>)}
      </div>}
      {active != null && hasValues && <div className="conversion-graph-readout"><strong>{labels[active]}</strong>
        {visible.map((line) => <span key={line.name}>{line.name}: {format(line.values[active], unit)}</span>)}
      </div>}
      {showValues && labels.length > 0 && series.length > 0 && <details className="conversion-graph-details" onToggle={(event) => setDetail(event.currentTarget.open)}>
        <summary>Chart values</summary>
        {detail && <div className="analyst-scroll"><table aria-label={`${title}: all chart values`}>
          <thead><tr><th scope="col">Period</th>{series.map((line) => <th key={line.name} scope="col">{line.name}</th>)}</tr></thead>
          <tbody>{labels.map((label, i) => <tr key={i}><th scope="row">{label}</th>
            {series.map((line) => <td key={line.name}>{format(line.values[i], unit)}</td>)}</tr>)}</tbody>
        </table></div>}
      </details>}
    </section>
  );
}
