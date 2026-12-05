import { useId } from "react";
import "./DoctorO2IChart.css";

type ChartRow = {
  key: string;
  name: string;
  opd: readonly unknown[];
  ipd: readonly unknown[];
  rate: number | null;
};

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function DoctorO2IChart({ rows }: { rows: readonly ChartRow[] }) {
  const id = useId();
  return (
    <section className="doctor-o2i-chart" aria-labelledby={id}>
      <h3 id={id}>O2I by doctor</h3>
      {rows.length === 0 ? <p className="sales-help">No doctor data to plot for this selection.</p> : <>
        <p className="doctor-o2i-scale">Converted patients ÷ unique OPD patients, credited to the OPD doctor · Bar scale: 0–100%</p>
        <div className="doctor-o2i-scroll" role="region" aria-label="Doctor O2I comparison" tabIndex={0}>
          <ul className="doctor-o2i-bars" role="list">
            {rows.map(({ key, name, opd, ipd, rate }) => {
              const available = opd.length > 0 && rate !== null && Number.isFinite(rate) && rate >= 0 && rate <= 100;
              return <li key={key}>
                <div className="doctor-o2i-label">
                  <strong>{name}</strong>
                  <small>{number.format(opd.length)} OPD {opd.length === 1 ? "patient" : "patients"} · {number.format(ipd.length)} converted {ipd.length === 1 ? "patient" : "patients"}</small>
                </div>
                <div aria-hidden="true" className="doctor-o2i-track" data-available={available}>
                  {available && <span style={{ width: rate + "%" }} />}
                </div>
                <span className="doctor-o2i-rate">{available ? number.format(rate) + "%" : opd.length ? "Unavailable" : "No OPD patients"}</span>
              </li>;
            })}
          </ul>
        </div>
      </>}
    </section>
  );
}
