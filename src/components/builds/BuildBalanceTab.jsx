import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, Printer, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  balanceGroups, balanceLetters, balanceRows, balanceGram, readBalanceDraft,
  calculateBuildBalance, encodeBuildBalance, readSavedBuildBalance,
  DEFAULT_BALANCE_TARGET_G, balanceWeightsReady, balanceOverBand, inline4Residual,
} from "@/lib/engineBalanceLayout";

import { chooseBenchMode } from "@/lib/balanceBench";
import { usePublicCompanyLogo } from "@/hooks/useCompanyLogo";
import CustomerBalanceReport, { customerBalancePrintStyle } from "./CustomerBalanceReport";

const g=balanceGram;
const modeLabel={baseline:"As-is layout",planned:"Piston trim layout"};
const pickTitle={pistons:"Pistons",hardware:"Ring packs",pins:"Wrist pins",locks:"Pin locks / buttons",rods:"Connecting rods",bolts:"Rod bolts",bearings:"Rod bearing shell pairs"};
const inputStyle="w-full min-w-[5.25rem] rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-950 tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600";
const trimStyle={padding:"8px 5px",borderBottom:"1px solid #cbd5e1",verticalAlign:"top"};
const help={
  pistons:"Lock a used piston to its original bore. Its other parts follow only when pairing is on. Leave the trim cap blank to allow no removal.",
  hardware:"Rings stay in their original bore unless you explicitly pair them with pistons. Enter 0 if not used.",
  pins:"Pins can move unless you restrict a pin or pair pins with their pistons.",
  locks:"Weigh both locks or buttons as one set. Enter 0 if not used. A blank cylinder field lets that set move.",
  rods:"Weigh the rod with its own matched cap, without bolts or bearing shells. Whole rod weight, if entered, also excludes bolts and shells.",
  bolts:"Weigh two compatible rod bolts together as one set. Leave Allowed cylinders blank to let the set move. Use only bolts approved for that rod and permitted for reuse.",
  bearings:"Weigh each matching shell pair together. Leave Allowed cylinders blank to let it move. Only use combinations that fit, and verify oil clearance on the final rod, shells, and journal.",
};

function PhaseSummary({data,plan}) {
  if(data.phaseMode!=="inline180")return null;
  const rec=inline4Residual(plan.final),rot=inline4Residual(plan.rot);
  return <p className="text-sm">180° crank · 1 + 4 oppose 2 + 3. Primary pair difference: <b>{g(rec.pairGap)} g</b> reciprocating, <b>{g(rot.pairGap)} g</b> rotating. Rocking proxy: {g(rec.rocking)} reciprocating, {g(rot.rocking)} rotating (g × cylinder spacing).</p>;
}

function BalanceTable({data,plan,bench=false}) {
  return <table style={{width:"100%",borderCollapse:"collapse",fontSize:bench?11:13,color:"#0f172a"}}>
    <thead><tr style={{background:"#f1f5f9",textAlign:"left"}}>{["Cylinder","Piston","Pin","Rod","Rings, locks, shells / bolts","Piston trim","Reciprocating","Rotating"].map(s=><th key={s} scope="col" style={trimStyle}>{s}</th>)}</tr></thead>
    <tbody>{balanceRows.map(k=>{
      const p=data.pistons[plan.p[k]], pin=data.pins[plan.i[k]], r=data.rods[plan.r[k]], hw=data.hardware?.[(data.pairRings||data.pairedPistonParts)?plan.p[k]:k]||p;
      const lock=data.locks?.[plan.l[k]], shell=data.locks?data.bearings[plan.b[k]]:null, bolts=data.bolts?.[plan.t[k]];
      return <tr key={k}><th scope="row" style={{...trimStyle,textAlign:"left"}}>{k+1}</th>
        <td style={trimStyle}><b>{balanceLetters[plan.p[k]]}</b> · {g(p.mass)}</td>
        <td style={trimStyle}><b>{balanceLetters[plan.i[k]]}</b> · {g(pin.mass)}</td>
        <td style={trimStyle}><b>{balanceLetters[plan.r[k]]}</b><br/><small>Small {g(r.small)} · Big {g(r.big)}</small>{r.total!==null&&<><br/><small>Ends minus whole: {g(r.small+r.big-r.total)}</small></>}</td>
        <td style={trimStyle}><small>Rings {g(hw.rings)} · Locks {lock?balanceLetters[plan.l[k]]+" · ":""}{g(lock?.mass??hw.locks)}<br/>Shells {shell?balanceLetters[plan.b[k]]+" · ":""}{g(shell?.mass??data.bearings[k])}{bolts&&<><br/>Bolts {balanceLetters[plan.t[k]]} · {g(bolts.mass)}</>}</small></td>
        <td style={trimStyle}>{plan.delta[k] ? <><b>{g(plan.delta[k])}</b><br/><small>Target piston {g(p.mass-plan.delta[k])}</small></> : "None"}</td>
        <td style={trimStyle}>{g(plan.final[k])}</td><td style={trimStyle}>{g(plan.rot[k])}</td></tr>;
    })}</tbody>
  </table>;
}

export function BalancePrintSection({serialized}) {
  const saved=useMemo(()=>readSavedBuildBalance(serialized),[serialized]);
  if(!saved)return null;
  return <section style={{marginTop:18,marginBottom:18,breakInside:"avoid",color:"#0f172a"}}>
    <h2 style={{fontSize:17,margin:"0 0 6px"}}>Engine balance · {modeLabel[saved.mode]}</h2>
    <p style={{fontSize:11,margin:"0 0 6px"}}>Selected layout, all weights in grams. Reciprocating spread: {g(saved.plan.recSpread)} g · Rotating spread: {g(saved.plan.rotSpread)} g.</p>
    {saved.plan.recExcess>0&&<p>Reciprocating target not met.</p>}
    {saved.plan.rotExcess>0&&<p>Rotating target not met.</p>}
    <PhaseSummary data={saved.data} plan={saved.plan}/>
    <BalanceTable data={saved.data} plan={saved.plan} bench/>
    <p style={{fontSize:10,margin:"6px 0 0"}}>Reweigh adjusted parts and verify fit and clearances. This is component matching, not a dynamic crankshaft balance.</p>
  </section>;
}

export default function BuildBalanceTab({editor, confirmedLayout, reportReference, unlinked=false, onClear, preferredMode, onModeSelect}) {
  const draftJson=editor.value("balance_draft_json"), layoutJson=editor.value("balance_layout_json");
  const draft=useMemo(()=>readBalanceDraft(draftJson),[draftJson]);
  const saved=useMemo(()=>readSavedBuildBalance(layoutJson),[layoutJson]);
  const [computed,setComputed]=useState(null);
  const [mode,setMode]=useState("baseline");
  const [error,setError]=useState("");
  const printRef=useRef(null), customerPrintRef=useRef(null);
  const {logoUrl}=usePublicCompanyLogo();
  const printed=useMemo(()=>new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric"}).format(new Date()),[]);
  const ready=balanceWeightsReady(draft);
  const calculation=computed?.draftJson===draftJson?computed?.result:null;
  const plan=calculation?.[mode];
  const modify=next=>{editor.setField("balance_draft_json",JSON.stringify(next));setComputed(null);setError("");};
  const update=(group,i,key,value)=>modify({...draft,[group]:draft[group].map((row,j)=>i===j?{...row,[key]:value}:row)});
  const calculate=()=>{
    try{
      const result=calculateBuildBalance(draft);
      setMode(chooseBenchMode(result,preferredMode));
      setComputed({draftJson,result});setError("");
    }catch(e){setComputed(null);setError(e.message);}
  };
  useEffect(()=>{
    if(!ready)return;
    const timer=setTimeout(calculate,250);
    return ()=>clearTimeout(timer);
  },[ready,draftJson,preferredMode]);
  const boreLock=(i,value)=>update("pistons",i,"allowed",value);
  const pistonSetLock=()=>modify({...draft,pistons:draft.pistons.map((p,i)=>({...p,allowed:String(i+1)}))});
  const customerPlan=unlinked?plan:(layoutJson===confirmedLayout?saved?.plan:null);
  const printDocument=(source,customer=false)=>{
    if(!source.current)return;
    const win=window.open("","_blank","width=1050,height=760");
    if(!win){setError("Allow pop-ups for the portal, then try printing again.");return;}
    win.opener=null;
    const doc=win.document;
    doc.title=customer?"Elite Engine Development - Engine Balance Report":"Elite Engine Balance - Bench Layout";
    const css=doc.createElement("style");
    css.textContent=customer?customerBalancePrintStyle:"@page{size:letter landscape;margin:0.45in}body{font:13px Arial,sans-serif;color:#111}h1{font-size:20px}tr{break-inside:avoid}";
    doc.head.append(css);
    doc.body.append(doc.importNode(source.current,true));
    const images=Array.from(doc.images).filter(img=>!img.complete);
    const ready=Promise.all(images.map(img=>new Promise(resolve=>{
      img.addEventListener("load",resolve,{once:true});img.addEventListener("error",resolve,{once:true});
    })));
    void Promise.race([ready,new Promise(resolve=>setTimeout(resolve,2000))]).then(()=>{if(!win.closed){win.focus();win.print();}});
  };
  const saveLayout=()=>{
    try{
      editor.setField("balance_layout_json",encodeBuildBalance(draft,mode));
      void editor.save();
    }catch(e){setError(e.message);}
  };
  return <section className="space-y-4" aria-label="Engine balance calculator">
    <div className="rounded-lg border bg-white p-4">
      <h2 className="font-bold text-lg">Engine balance</h2>
      <p className="mt-1 text-sm text-slate-600">Inline four. Label parts A–D and enter their measured weights in grams. The calculator compares allowed pairings and gives you a cylinder 1–4 map.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {[["recTarget","Reciprocating spread target (g)"],["rotTarget","Rotating spread target (g)"]].map(([key,label])=><label key={key} className="text-sm font-semibold">{label}<input className={inputStyle+" mt-1"} inputMode="decimal" maxLength={20} placeholder={DEFAULT_BALANCE_TARGET_G} value={draft[key]} onChange={e=>modify({...draft,[key]:e.target.value})}/></label>)}
      </div>
      <label className="mt-3 block text-sm font-semibold">Crank layout<select className={inputStyle+" mt-1"} value={draft.phaseMode} onChange={e=>modify({...draft,phaseMode:e.target.value})}><option value="inline180">Conventional inline-four (1 &amp; 4 opposite 2 &amp; 3)</option><option value="spread">Weight spread only (no crank phasing)</option></select></label>
      <p className="mt-2 text-xs text-slate-600">Crank-aware matching respects the spread targets and avoids extra trimming. It compares primary cancellation and end-to-end rocking, not secondary vibration or actual crankshaft balance. Use spread only for a crossplane or other crank arrangement.</p>
      <p className="mt-2 text-xs text-slate-600">Default: 0.50 g maximum spread in each group. That’s a shop target, not a Suzuki specification or an RPM guarantee. Only enter tighter targets your scale and fixture can repeat.</p>
    </div>
    <div className="grid gap-3">
      {Object.entries(balanceGroups).map(([group,fields])=>{
        const pairedHardware=group==="hardware"&&draft.pairRings;
        const source=pairedHardware?"pairedHardware":group;
        const rowsByCylinder=group==="hardware"&&!pairedHardware;
        return <section key={group} className="min-w-0 rounded-lg border bg-white p-4">
        <h3 className="font-bold">{pairedHardware?"Ring packs by piston":pickTitle[group]}</h3><p className="mb-2 text-sm text-slate-600">{pairedHardware?"Enter the ring pack for each piston A–D. It travels with that piston. Bore-based entries are kept separately.":help[group]}</p>
        {({pins:"locked",hardware:"pairRings",locks:"pairLocks"})[group]&&(() => {
          const key={pins:"locked",hardware:"pairRings",locks:"pairLocks"}[group];
          return <label className="mb-2 flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft[key]} onChange={e=>modify({...draft,[key]:e.target.checked})}/>{{pins:"Pair each pin with its piston (A–D)",hardware:"Pair each ring pack with its piston instead of its bore (A–D)",locks:"Pair each lock / button set with its piston (A–D)"}[group]}</label>;
        })()}
        {group==="pistons"&&<Button type="button" variant="outline" size="sm" className="mb-2" onClick={pistonSetLock}>Lock used pistons A–D to cylinders 1–4</Button>}
        {group==="hardware"&&draft.legacyHardware.some(p=>p.rings||p.locks)&&<p className="mb-2 rounded bg-amber-50 p-2 text-sm text-amber-900">Earlier entries were tied to pistons. Check the correct piston or bore before re-entering them. Previous entries: {draft.legacyHardware.map((p,i)=>balanceLetters[i]+": "+(p.rings||"—")+" rings / "+(p.locks||"—")+" locks").join(" · ")} g.</p>}
        <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm"><thead><tr className="border-b"><th scope="col" className="p-1">{rowsByCylinder?"Cylinder":pairedHardware?"Piston":"Part"}</th>{fields.map(([key,label])=><th className="p-1" scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{balanceRows.map(i=>{
            const id=rowsByCylinder?i+1:balanceLetters[i];
            return <tr key={i} className="border-b last:border-b-0"><th scope="row" className="p-1 w-12">{id}</th>
              {fields.map(([key,label])=><td key={key} className="p-1">{group==="pistons"&&key==="allowed"?
                <select className={inputStyle} aria-label={"Piston "+id+" bore lock"} value={draft[group][i][key]} onChange={e=>boreLock(i,e.target.value)}>
                  <option value="">Any cylinder</option>{balanceRows.map(c=><option key={c} value={String(c+1)}>Cylinder {c+1}</option>)}
                  {draft[group][i][key]&&!/^[1-4]$/.test(draft[group][i][key])&&<option value={draft[group][i][key]}>Allowed: {draft[group][i][key]}</option>}
                </select> : <input className={inputStyle} aria-label={(pairedHardware?"Piston hardware":pickTitle[group])+" "+id+" "+label} maxLength={20} inputMode={key==="allowed"?"text":"decimal"} placeholder={key==="allowed"?"Any":key==="limit"?"0":key==="total"?"Optional":""} value={draft[source][i][key]} onChange={e=>update(source,i,key,e.target.value)}/>}</td>)}
            </tr>;
          })}</tbody></table></div>
      </section>;})}
    </div>
    <div className="flex flex-wrap items-center gap-3"><Button type="button" onClick={calculate}><Calculator className="mr-2 h-4 w-4"/>Calculate layouts</Button><p className="text-sm text-slate-600">{ready?"Layout updates as weights change.":"Enter all weights to calculate automatically."}</p>{unlinked
      ? <><Button type="button" variant="outline" onClick={()=>{if(window.confirm("Clear this bench worksheet?")){onClear();setComputed(null);setError("");}}}>Clear weights</Button><p className="text-sm text-slate-600">Bench changes won’t update a build unless you choose Assign to build.</p></>
      : <p className="text-sm text-slate-600">Weights autosave to this build. Changes do not replace your saved cylinder layout until you select Save layout.</p>}</div>
    {error&&<p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
    {plan&&<section className="space-y-3 rounded-lg border bg-white p-4" aria-label="Calculated cylinder layout">
      <div className="flex flex-wrap gap-2 items-center justify-between"><div><h3 className="font-bold">{modeLabel[mode]}</h3><p className="text-sm text-slate-600">{calculation.count.toLocaleString()} allowed layouts accounted for. All weights in grams.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={mode==="baseline"?"default":"outline"} aria-pressed={mode==="baseline"} onClick={()=>{setMode("baseline");onModeSelect?.("baseline");}}>As-is</Button>
          {calculation.planned&&<Button type="button" size="sm" variant={mode==="planned"?"default":"outline"} aria-pressed={mode==="planned"} onClick={()=>{setMode("planned");onModeSelect?.("planned");}}>Piston trim plan</Button>}
          {unlinked
            ? <Button type="button" size="sm" onClick={()=>printDocument(printRef)}><Printer className="mr-2 h-4 w-4"/>Print shop worksheet</Button>
            : <Button type="button" size="sm" disabled={editor.isSaving} onClick={saveLayout}><Save className="mr-2 h-4 w-4"/>Save layout</Button>}
          {unlinked&&customerPlan&&<Button type="button" size="sm" variant="outline" onClick={()=>printDocument(customerPrintRef,true)}><Printer className="mr-2 h-4 w-4"/>Print customer report</Button>}
        </div>
      </div>
      <p className="text-sm"><b>Reciprocating spread:</b> {g(plan.recSpread)} g · <b>Rotating spread:</b> {g(plan.rotSpread)} g · <b>Total piston trim:</b> {g(plan.removal)} g</p>
      <PhaseSummary data={calculation.data} plan={plan}/>
      {plan.recExcess>0&&<p className="text-sm text-amber-800">Reciprocating target not met. Do not exceed the approved trim caps.</p>}
      {plan.rotExcess>0&&<p className="text-sm text-amber-800">Rotating target not met. Check rod big-end, shell, and bolt selection; piston trimming cannot change it. {balanceOverBand(plan.rot,calculation.data.rotTarget).flatMap((n,k)=>n>0?["Cyl "+(k+1)+" (rod "+balanceLetters[plan.r[k]]+"): "+g(n)+" g over"]:[]).join(" · ")}.</p>}
      {plan.recExcess>0&&<p className="text-sm text-amber-800">{balanceOverBand(plan.final,calculation.data.recTarget).flatMap((n,k)=>n>0?["Cyl "+(k+1)+" (piston "+balanceLetters[plan.p[k]]+"): "+g(n)+" g over"]:[]).join(" · ")}. This is excess in the assembly, not permission to remove it.</p>}
      <div className="overflow-x-auto"><div className="min-w-[660px]"><BalanceTable data={calculation.data} plan={plan}/></div></div>
    </section>}
    {unlinked&&plan&&<div hidden><div ref={printRef}>
      <h1>Elite Engine Development · Engine Balance</h1>
      <p>{modeLabel[mode]} · Unlinked bench worksheet · All weights in grams</p>
      <p>Reciprocating spread: {g(plan.recSpread)} g · Rotating spread: {g(plan.rotSpread)} g · Total piston trim: {g(plan.removal)} g</p>
      {plan.recExcess>0&&<p>Reciprocating target not met. Do not exceed the approved trim caps.</p>}
      {plan.rotExcess>0&&<p>Rotating target not met. Piston trimming cannot correct it.</p>}
      <PhaseSummary data={calculation.data} plan={plan}/>
      <BalanceTable data={calculation.data} plan={plan} bench/>
      <p>Reweigh adjusted parts and verify fit and clearances. This worksheet does not replace dynamic crankshaft balancing.</p>
    </div></div>}
    {customerPlan&&<div hidden><div ref={customerPrintRef}><CustomerBalanceReport plan={customerPlan} logoUrl={logoUrl} reference={unlinked?null:reportReference} printed={printed}/></div></div>}
    {!unlinked&&saved&&<section className="rounded-lg border bg-slate-50 p-4 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{layoutJson===confirmedLayout?"Saved to this build":"Selected layout · save pending"}</p>
        <Button type="button" size="sm" variant="outline" disabled={!customerPlan} onClick={()=>printDocument(customerPrintRef,true)}><Printer className="mr-2 h-4 w-4"/>Print customer report</Button>
      </div>
      <div className="min-w-[620px]"><BalancePrintSection serialized={layoutJson}/></div>
      <p className="text-xs text-slate-600">Use the build sheet’s Print button for the saved cylinder map. It is not included in the customer-facing build sheet.</p>
    </section>}
    <p className="text-xs text-slate-600">Reciprocating = piston + pin + rings + locks + rod small end. Rotating = rod big end + bearing shells + both rod bolts. Verify oil clearance on the final rod, bearing shells, and crank journal. Reweigh adjusted parts. This tool does not replace dynamic crank balancing.</p>
  </section>;
}
