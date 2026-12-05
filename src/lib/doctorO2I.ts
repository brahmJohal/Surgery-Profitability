type Row = Record<string,string>;
const phone = (s = "") => { const n=s.replace(/\D/g,""); return /^\d{10}$/.test(n)?n:/^91\d{10}$/.test(n)?n.slice(2):""; };
const identifier = (s = "") => /^(?:|na|n\/a|null|unknown|-|0)$/i.test(s.trim()) ? "" : s.trim().toUpperCase();
function time(s = "") {
  const m=s.trim().match(/^(\d\d)\/(\d\d)\/(\d{4})(?:\s*[-–— ]\s*(\d{1,2}):(\d\d)(?::(\d\d))?\s*(am|pm)?)?$/i);
  const iso=m ? m[3]+"-"+m[2]+"-"+m[1]+(m[4]?"T"+String(m[7]?+m[4]%12+(/pm/i.test(m[7])?12:0):+m[4]).padStart(2,"0")+":"+m[5]+":"+(m[6]||"00"):"") : s.trim();
  if(!/^\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:\d\d)?)?$/i.test(iso)) return null;
  const dateOnly=iso.length===10;
  const start=Date.parse(iso+(dateOnly?"T00:00:00+05:30":/[zZ]|[+-]\d\d:\d\d$/.test(iso)?"":"+05:30"));
  return Number.isFinite(start)?{start,end:start+(dateOnly?86399999:0)}:null;
}
type Visit={doctor:string;key:string;start:number;end:number;date:string};
export type Detail={id:string;name:string;opdDate:string;ipdDate:string;operatingDoctor:string};
type Doctor={key:string;name:string;opd:Detail[];ipd:Detail[];rate:number};
export function buildDoctorO2I(leads:Row[],opds:Row[],ipds:Row[]):Doctor[] {
  const eligible=new Map(leads.map(r=>[phone(r.Phone),time(r["Created At"]||"")?.start??Infinity]));
  eligible.delete("");
  const ids=new Map<string,Set<string>>(), phones=new Map<string,Set<string>>();
  function link(u:string,p:string){if(!u||!p)return; if(!ids.has(p))ids.set(p,new Set());ids.get(p)!.add(u);if(!phones.has(u))phones.set(u,new Set());phones.get(u)!.add(p);}
  for(const r of opds)link(identifier(r["UHID NO"]),phone(r["Mobile number"]));
  for(const r of ipds)link(identifier(r.uhid),phone(r.patientPhone));
  function identity(u:string,p:string){
    if(!u&&ids.get(p)?.size===1)u=[...ids.get(p)!][0];
    if(!p&&phones.get(u)?.size===1)p=[...phones.get(u)!][0];
    if(!p||(ids.get(p)?.size??0)>1||(phones.get(u)?.size??0)>1||!eligible.has(p))return null;
    return {key:u?"u:"+u:"p:"+p,start:eligible.get(p)!,uhid:u};
  }
  const patients=new Map<string,{id:string;name:string;visits:Visit[];admissions:Visit[]}>();
  function event(r:Row,opd:boolean){
    const id=identity(identifier(r[opd?"UHID NO":"uhid"]),phone(r[opd?"Mobile number":"patientPhone"]));
    const date=r[opd?"DATE":"admissionDate"],t=time(date);
    if(!id||!t||t.end<id.start)return;
    let patient=patients.get(id.key);
    if(!patient){patient={id:id.uhid,name:r[opd?"Patient NAME":"patientName"]||"—",visits:[],admissions:[]};patients.set(id.key,patient);}
    const doctor=(r[opd?"Doctor NAME":"doctorName"]||"").trim().replace(/^dr\.?\s+/i,"").replace(/\s+/g," ");
    (opd?patient.visits:patient.admissions).push({...t,date,doctor:doctor||"Unassigned doctor",key:doctor.toLowerCase()});
  }
  opds.forEach(r=>event(r,true));ipds.forEach(r=>event(r,false));
  const groups=new Map<string,Doctor>();
  for(const p of patients.values()){
    p.visits.sort((a,b)=>a.start-b.start);p.admissions.sort((a,b)=>a.start-b.start);
    const last=new Map<string,Visit>();for(const v of p.visits)last.set(v.key,v);
    let winner:Visit|undefined, admission:Visit|undefined;
    for(const a of p.admissions){
      const prior=p.visits.filter(v=>v.start<=a.end);
      if(!prior.length)continue;
      const latest=prior[prior.length-1];
      if(latest.end<a.start&&prior.every(v=>v.key===latest.key||v.end<latest.start)){
        winner=latest;admission=a;
      }
      break;
    }
    for(const v of last.values()){
      let g=groups.get(v.key);if(!g){g={key:v.key,name:v.doctor,opd:[],ipd:[],rate:0};groups.set(v.key,g);}
      const converted=!!winner&&winner.key===v.key;
      const detail={id:p.id,name:p.name,opdDate:converted?winner!.date:v.date,ipdDate:converted?admission!.date:"",operatingDoctor:converted?admission!.doctor:""};
      g.opd.push(detail);if(converted)g.ipd.push(detail);
    }
  }
  for(const g of groups.values())g.rate=100*g.ipd.length/g.opd.length;
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
