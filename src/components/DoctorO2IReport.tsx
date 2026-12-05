import { useMemo, useState } from "react";
import { csvRows } from "../lib/excelImport";
import { buildDoctorO2I } from "../lib/doctorO2I";
import { DoctorO2IChart } from "./DoctorO2IChart";

type Row = Record<string, string>;
const columns = {
  OPD: ["DATE","UHID NO","Mobile number","Patient NAME","Doctor NAME"],
  IPD: ["admissionDate","uhid","patientPhone","patientName","doctorName"]
};
export function DoctorO2IReport({leads}:{leads:Row[]}) {
  const [files,setFiles]=useState<Partial<Record<keyof typeof columns, Row[]>>>({});
  const [errors,setErrors]=useState({OPD:"",IPD:""});
  const [selected,select]=useState<string|null>(null);
  async function load(kind:keyof typeof columns,file?:File) {
    select(null);
    setFiles(old=>({...old,[kind]:undefined}));
    setErrors(old=>({...old,[kind]:""}));
    if(!file)return;
    try {
      const [header=[],...lines]=csvRows((await file.text()).replace(/^\uFEFF/,""));
      const keys=header.map(x=>x.trim());
      const missing=columns[kind].filter(x=>!keys.includes(x));
      if(missing.length)throw new Error("Missing columns: "+missing.join(", "));
      const parsed=lines.map(line=>Object.fromEntries(columns[kind].map(key=>[key,line[keys.indexOf(key)]||""])));
      setFiles(old=>({...old,[kind]:parsed}));
    } catch(e){setErrors(old=>({...old,[kind]:e instanceof Error?e.message:"Could not read file."}));}
  }
  const rows=useMemo(()=>buildDoctorO2I(leads,files.OPD||[],files.IPD||[]),[leads,files]);
  const detail=rows.find(r=>r.key===selected);
  return <section aria-label="Doctor O2I report"><h2>Doctor O2I report</h2>
    <p className="sales-help">Upload both hospital exports. Only patients matched to leads in the selected BD and creation period are included. Each doctor’s OPD patients count once. A conversion goes to the last OPD doctor before admission, even if another doctor operated. Ambiguous matches are excluded.</p>
    {(["OPD","IPD"] as const).map(kind=><label key={kind}>{kind} CSV <input type="file" accept=".csv,text/csv" onChange={e=>void load(kind,e.target.files?.[0])}/>{errors[kind]&&<span role="alert">{errors[kind]}</span>}</label>)}
    {files.OPD&&files.IPD&&<><DoctorO2IChart rows={rows}/>
    <div className="analyst-scroll"><table><thead><tr><th>OPD doctor</th><th>Unique OPD patients</th><th>Converted patients</th><th>O2I</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.key}><th>{r.name}</th><td>{r.opd.length}</td><td><button type="button" className="analyst-count" disabled={!r.ipd.length} onClick={()=>select(r.key)}>{r.ipd.length}</button></td><td>{r.rate.toFixed(1)}%</td></tr>)}</tbody></table></div>
    {detail&&<div className="analyst-scroll"><h3>Conversions credited to {detail.name}</h3><button type="button" onClick={()=>select(null)}>Close details</button><table><thead><tr>{["UHID","Patient","OPD date","Admission date","IPD doctor"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{detail.ipd.map((d,i)=><tr key={i}><td>{d.id||"—"}</td><td>{d.name}</td><td>{d.opdDate}</td><td>{d.ipdDate}</td><td>{d.operatingDoctor}</td></tr>)}</tbody></table></div>}</>}
  </section>;
}
