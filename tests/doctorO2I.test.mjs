import assert from "node:assert/strict";
import test from "node:test";
import {buildDoctorO2I} from "../src/lib/doctorO2I.ts";
const leads=[{Phone:"9999999999","Created At":"2026-11-01"}];
const opd={"UHID NO":"TEST1","Mobile number":"+91 9999999999","Patient NAME":"Example","Doctor NAME":"Dr A",DATE:"02/11/2026 — 10:05:00 am"};
const ipd={uhid:"TEST1",patientPhone:"",doctorName:"Dr B",admissionDate:"2026-11-02T05:00:00Z"};
test("the consulting doctor gets credit once; the admission doctor stays visible",()=>{
  const [a]=buildDoctorO2I(leads,[opd,opd],[ipd,ipd]);
  assert.deepEqual([a.name,a.opd.length,a.ipd.length,a.rate,a.ipd[0].operatingDoctor],["A",1,1,100,"B"]);
});
test("no credit for unmatched leads, shared phones, or ambiguous visit order",()=>{
  assert.deepEqual(buildDoctorO2I([], [opd], [ipd]),[]);
  assert.deepEqual(buildDoctorO2I(leads,[opd,{...opd,"UHID NO":"TEST2"}],[ipd]),[]);
  for(const admissionDate of ["2026-11-02","2026-11-02T04:00:00Z"])
    assert.equal(buildDoctorO2I(leads,[opd],[{...ipd,admissionDate}])[0].ipd.length,0);
});
test("only the most recent OPD doctor before admission receives credit",()=>{
  const [a,c]=buildDoctorO2I(leads,[opd,{...opd,"Doctor NAME":"C",DATE:"02/11/2026 — 10:15:00 am"}],[ipd]);
  assert.deepEqual([a.ipd.length,c.ipd.length],[0,1]);
});
