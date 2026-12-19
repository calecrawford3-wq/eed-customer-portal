import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import BuildBalanceTab from "@/components/builds/BuildBalanceTab";
import { assignBenchWorksheet, benchAssignment, benchMode, namedWorksheet } from "@/lib/balanceBench";

const benchStorageKey = owner => "eed:engineering-balance:v1:" + owner;
const batch=50;
const field="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
const buildLabel=b=>[b.build_number,b.eed_id,b.engine_serial_number].filter(Boolean).join(" · ")||b.id;
function BalanceBench({owner}) {
  const key=benchStorageKey(owner), qc=useQueryClient();
  const worksheet=base44.entities.EngineBalanceWorksheet;
  const builds=base44.entities.EngineBuild;
  const entities=base44.entities;
  const [draft,setDraft]=useState(()=>{try{return window.sessionStorage.getItem(key)||"";}catch{return "";}});
  const [restored]=useState(()=>{
    try{return JSON.parse(window.sessionStorage.getItem(key+":meta")||"{}")||{};}catch{return {};}
  });
  const [preferred,setPreferred]=useState(benchMode(restored.preferred));
  const [name,setName]=useState(typeof restored.name==="string"?restored.name:"");
  const [active,setActive]=useState(restored.active?.id&&restored.active?.updated_date?restored.active:null);
  const [saved,setSaved]=useState([]);
  const [more,setMore]=useState(false);
  const [listError,setListError]=useState(false);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [assigned,setAssigned]=useState(null);
  const [showAssign,setShowAssign]=useState(false);
  const [options,setOptions]=useState([]);
  const [buildId,setBuildId]=useState("");
  const [lookup,setLookup]=useState("");
  const [benchKey,setBenchKey]=useState(0);
  const dirty=active
    ? name!==active.name||draft!==active.draft_json||preferred!==benchMode(active.preferred_mode)
    : !!(draft||name.trim());
  useEffect(()=>{
    try {
      if(draft)window.sessionStorage.setItem(key,draft);
      else window.sessionStorage.removeItem(key);
    }catch{/* The worksheet still works in memory. */}
  },[key,draft]);
  useEffect(()=>{
    try{window.sessionStorage.setItem(key+":meta",JSON.stringify({name,preferred,active}));}catch{/* No effect on named server saves. */}
  },[key,name,preferred,active]);
  useEffect(()=>{
    let live=true;
    worksheet.list("-updated_date",batch).then(rows=>{
      if(live){setSaved(rows);setMore(rows.length===batch);}
    },()=>{if(live)setListError(true);});
    return ()=>{live=false;};
  },[owner]);
  const run=async(label,action)=>{
    if(busy)return;
    setBusy(label);setError("");setNotice("");setAssigned(null);
    try{await action();}catch(e){setError(e?.message||"Could not complete that action. Try again.");}finally{setBusy("");}
  };
  const loadMore=()=>run("list",async()=>{
    const rows=await worksheet.list("-updated_date",batch,saved.length);
    setSaved(prev=>[...new Map([...prev,...rows].map(row=>[row.id,row])).values()]);setMore(rows.length===batch);setListError(false);
  });
  const mayDiscard=()=>!dirty||window.confirm("Discard unsaved changes to the current worksheet?");
  const switchTo=row=>{
    if(!mayDiscard())return;
    setActive(row);setName(row?.name||"");setDraft(row?.draft_json||"");setPreferred(benchMode(row?.preferred_mode));
    setError("");setNotice("");setAssigned(null);setBenchKey(x=>x+1);
  };
  const save=()=>run("save",async()=>{
    const payload=namedWorksheet(name,draft,preferred);
    let row;
    if(active){
      const result=await worksheet.updateMany({id:active.id,updated_date:active.updated_date},{$set:payload});
      if(result?.updated!==1)throw Error("This save changed in another tab. Reopen it before replacing it.");
      row=await worksheet.get(active.id);
    }else row=await worksheet.create(payload);
    if(!row?.id)throw Error("The portal did not confirm the worksheet save.");
    setActive(row);setName(row.name);setDraft(row.draft_json);setPreferred(benchMode(row.preferred_mode));
    setSaved(prev=>[row,...prev.filter(r=>r.id!==row.id)]);setNotice("Worksheet saved.");
  });
  const remove=row=>{
    if(!window.confirm('Delete "'+row.name+'" from Saved worksheets? Any copy assigned to a build will stay there.'))return;
    void run("delete",async()=>{
      await worksheet.delete(row.id);
      setSaved(prev=>prev.filter(r=>r.id!==row.id));
      if(active?.id===row.id){setActive(null);setName("");}
      setNotice(active?.id===row.id?"Saved copy deleted. The current worksheet is still open.":"Saved copy deleted.");
    });
  };
  const openAssign=()=>{
    if(showAssign){setShowAssign(false);return;}
    setShowAssign(true);setBuildId("");setLookup("");
    void run("builds",async()=>{
      const rows=await builds.list("-updated_date",30,0,["id","build_number","eed_id","engine_serial_number","status"]);
      setOptions(rows);
    });
  };
  const searchBuild=()=>run("search",async()=>{
    const term=lookup.trim();
    if(!term)return;
    const variants=[...new Set([term,term.toUpperCase()])];
    setBuildId("");
    if(/^job-/i.test(term)){
      const jobs=await entities.Job.filter({job_number:{$in:variants}},"-updated_date",10,0,["id","job_number","build_id"]);
      const ids=[...new Set(jobs.map(j=>j.build_id).filter(Boolean))];
      if(!ids.length)throw Error(jobs.length?"That job does not have a build linked yet.":"No job found with that number.");
      const rows=await builds.filter({id:{$in:ids}},"-updated_date",10,0,["id","build_number","eed_id","engine_serial_number","status"]);
      setOptions(rows);if(rows.length===1)setBuildId(rows[0].id);return;
    }
    const rows=await builds.filter({$or:["build_number","eed_id","engine_serial_number","id"].map(k=>({[k]:{$in:variants}}))},"-updated_date",50,0,["id","build_number","eed_id","engine_serial_number","status"]);
    setOptions(rows);if(rows.length===1)setBuildId(rows[0].id);if(!rows.length)throw Error("No exact match. Enter the full build number, EED ID, or engine serial.");
  });
  const assign=()=>run("assign",async()=>{
    const build=await builds.get(buildId);
    if(!build||build.id!==buildId)throw Error("Could not verify the selected build.");
    const assignment=benchAssignment(build,draft,preferred);
    if(assignment.replaces&&!window.confirm("Replace the existing balance worksheet on "+buildLabel(build)+"? Other build data will not change."))return;
    await assignBenchWorksheet({entity:builds,build,assignment});
    void qc.invalidateQueries({queryKey:["build",build.id]});
    void qc.invalidateQueries({queryKey:["job-linked","EngineBuild",build.id]});
    setAssigned(build);setNotice(assignment.layout?"Worksheet and cylinder layout copied to the build.":"Weights copied to the build as a draft.");
    setShowAssign(false);
  });
  const sessionEditor={
    value: field=>field==="balance_draft_json"?draft:"",
    setField: (field,value)=>{if(field==="balance_draft_json")setDraft(value);},
  };
  return <div aria-busy={!!busy} className="mx-auto max-w-5xl min-w-0 space-y-4 px-4 py-6 md:px-8">
    <div><p className="text-sm font-semibold text-slate-500">Engineering · Bench tools</p><h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Engine Balance Calculator</h1>
      <p className="mt-1 text-sm text-slate-600">Start at the bench, save a named worksheet for later, or copy it into a build.</p></div>
    <section className="space-y-3 rounded-lg border bg-white p-4" aria-label="Manage worksheets">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1 text-sm font-medium">Worksheet name<input className={field+" mt-1"} maxLength={100} value={name} disabled={!!busy} onChange={e=>setName(e.target.value)} placeholder="Example: Suzuki spare motor"/></label>
        <Button type="button" disabled={!!busy||!draft||!name.trim()} onClick={save}>{active?"Update save":"Save for later"}</Button>
        <Button type="button" variant="outline" disabled={!!busy} onClick={()=>switchTo(null)}>Start new</Button>
        <Button type="button" variant="outline" disabled={!!busy||!draft} onClick={openAssign}>Assign to build</Button>
      </div>
      {showAssign&&<div className="space-y-2 rounded-md border bg-slate-50 p-3">
        <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void searchBuild();}}>
          <label className="min-w-48 flex-1 text-sm font-medium">Find a job or build<input className={field+" mt-1"} value={lookup} maxLength={80} disabled={!!busy} onChange={e=>setLookup(e.target.value)} placeholder="Full job number, build number, EED ID, or engine serial"/></label>
          <Button variant="outline" type="submit" disabled={!!busy||!lookup.trim()}>Find</Button>
        </form>
        <label className="block text-sm font-medium">Select a build<select className={field+" mt-1"} value={buildId} disabled={!!busy} onChange={e=>setBuildId(e.target.value)}><option value="">Choose from builds below</option>{options.map(b=><option value={b.id} key={b.id}>{buildLabel(b)}{b.status?" · "+b.status.replaceAll("_"," "):""}</option>)}</select></label>
        <Button type="button" disabled={!!busy||!buildId||!draft} onClick={assign}>Copy worksheet to selected build</Button>
      </div>}
      <div>
        <h2 className="font-semibold">Saved worksheets</h2>
        {listError?<Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={loadMore}>Retry loading saves</Button>:!saved.length&&<p className="text-sm text-slate-600">No saved worksheets yet.</p>}
        {saved.length>0&&<ul className="mt-2 divide-y rounded-md border">{saved.map(row=><li className="flex flex-wrap items-center gap-2 p-2" key={row.id}>
          <span className="min-w-32 flex-1 break-all text-sm font-medium">{row.name}{row.id===active?.id&&<span className="ml-2 text-slate-500">Open</span>}</span>
          <Button type="button" variant="outline" size="sm" disabled={!!busy||row.id===active?.id} onClick={()=>switchTo(row)}>Open</Button>
          <Button type="button" variant="ghost" size="sm" disabled={!!busy} onClick={()=>remove(row)}>Delete</Button>
        </li>)}</ul>}
        {more&&<Button className="mt-2" type="button" size="sm" variant="outline" disabled={!!busy} onClick={loadMore}>Load more</Button>}
      </div>
      {busy&&<p role="status" className="text-sm text-slate-600">Working…</p>}
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice&&<p role="status" className="text-sm text-emerald-800">{notice} {assigned&&<Link className="underline" to={"/BuildDetail?id="+encodeURIComponent(assigned.id)+"&tab=balance"}>Open {buildLabel(assigned)}</Link>}</p>}
    </section>
    <BuildBalanceTab key={benchKey} editor={sessionEditor} unlinked preferredMode={preferred} onModeSelect={setPreferred} onClear={()=>setDraft("")}/>
  </div>;
}
export default function EngineBalance(){
  const {user}=useAuth();
  const owner=user?.id||user?.email;
  return owner?<BalanceBench key={owner} owner={owner}/>:null;
}
