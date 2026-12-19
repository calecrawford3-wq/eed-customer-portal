import React, { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import BuildBalanceTab from "@/components/builds/BuildBalanceTab";

const benchStorageKey = owner => "eed:engineering-balance:v1:" + owner;
function BalanceBench({owner}) {
  const key=benchStorageKey(owner);
  const [draft,setDraft]=useState(()=>{
    try {return window.sessionStorage.getItem(key)||"";} catch {return "";}
  });
  useEffect(()=>{
    try {
      if(draft)window.sessionStorage.setItem(key,draft);
      else window.sessionStorage.removeItem(key);
    }catch{/* The worksheet still works in memory. */}
  },[key,draft]);
  // The bench cannot read or update the job/build store. Only draft weights
  // survive a tab reload, scoped to the current sign-in and browser tab.
  const sessionEditor={
    value: field=>field==="balance_draft_json"?draft:"",
    setField: (field,value)=>{if(field==="balance_draft_json")setDraft(value);},
  };
  return <div className="mx-auto max-w-5xl min-w-0 space-y-4 px-4 py-6 md:px-8">
    <div><p className="text-sm font-semibold text-slate-500">Engineering · Bench tools</p><h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Engine Balance Calculator</h1>
      <p className="mt-1 text-sm text-slate-600">Use it without opening a job. Your working weights stay in this browser tab; print the cylinder map when you’re ready.</p></div>
    <BuildBalanceTab editor={sessionEditor} unlinked onClear={()=>setDraft("")}/>
  </div>;
}
export default function EngineBalance(){
  const {user}=useAuth();
  const owner=user?.id||user?.email;
  return owner?<BalanceBench key={owner} owner={owner}/>:null;
}
