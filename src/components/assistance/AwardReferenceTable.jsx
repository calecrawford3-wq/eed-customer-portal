import React from "react";
export const AWARD_RANGES=[
 ["under30","Below 30%","Low"],
 ["30to40","30–under 40%","Moderate"],
 ["40to50","40–under 50%","Elevated"],
 ["50to60","50–under 60%","High"],
 ["60to70","60–under 70%","Very high"],
 ["70to80","70–under 80%","Severe"],
 ["80plus","80% and above","Extreme"]
];
export const AWARD_OPTIONS=[10,15,20,25,30,35,40];
export default function AwardReferenceTable({mapping={},onChange}){
 const editable=typeof onChange==="function";
 return <div className="rounded-lg border border-slate-200 p-3 space-y-3">
 <h4 className="text-sm font-semibold">Award policy reference</h4>
 <p className="text-xs text-slate-500">Staff-defined reference only. No applicant is matched to a tier automatically. Basic Stage 1 only.</p>
 <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th className="p-2 text-left">Necessities / income</th><th className="p-2 text-left">Burden</th><th className="p-2 text-right">Award</th></tr></thead><tbody>
 {AWARD_RANGES.map(([id,range,burden])=><tr key={id} className="border-t"><td className="p-2">{range}</td><td className="p-2">{burden}</td><td className="p-2 text-right">{editable?<select aria-label={"Award for "+range} className="border rounded p-1 bg-white" value={mapping?.[id]??""} onChange={e=>{const next={...mapping};if(e.target.value)next[id]=Number(e.target.value);else delete next[id];onChange(next);}}><option value="">Not set</option>{AWARD_OPTIONS.map(p=><option key={p} value={p}>{p}%</option>)}</select>:mapping?.[id]!=null?mapping[id]+"%":"Not set"}</td></tr>)}
 </tbody></table></div>
 {!editable&&<p className="text-xs text-slate-500">Configure the reference percentages in Engine Assistance settings. Staff must select the award manually.</p>}
 <p className="text-xs font-semibold">Available awards (example $3,800 eligible base)</p><div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th className="p-2 text-left">Percent</th><th className="p-2 text-right">Award</th><th className="p-2 text-right">Balance</th></tr></thead><tbody>{AWARD_OPTIONS.map(p=><tr key={p} className="border-t"><td className="p-2">{p}%</td><td className="p-2 text-right">${(3800*p/100).toLocaleString("en-US")}</td><td className="p-2 text-right">${(3800*(100-p)/100).toLocaleString("en-US")}</td></tr>)}</tbody></table></div>
 </div>;
}
