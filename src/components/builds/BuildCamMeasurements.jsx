import React from 'react';
import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {readCamSnapshot} from '@/lib/camMeasurement';
import {eventText} from '@/lib/camTiming';
const fmt=n=>Number(n.toFixed(2)).toString()+'°';
function CamLine({side,spec,m}){return <div className="rounded-md bg-muted p-3"><h4 className="font-bold capitalize">{side} {spec&&'· '+spec}</h4><p className="text-xl font-bold">{fmt(m.center)} {side==='intake'?'ATDC':'BTDC'}</p><p className="text-sm">Open {eventText(side,'open',m.open)} · Close {eventText(side,'close',m.close)}</p><p className="text-sm">Duration {fmt(m.duration)}</p></div>;}
export default function BuildCamMeasurements({buildId}){
 const {data=[],isLoading,isError,refetch}=useQuery({queryKey:['cam-degree-measurements',buildId],queryFn:()=>base44.entities.CamDegreeMeasurement.filter({build_id:buildId},'-created_date',100),enabled:!!buildId});
 if(!buildId)return null;
 const base='/CamTiming?buildId='+encodeURIComponent(buildId);
 return <section className="md:col-span-2 rounded-xl border bg-card p-4 space-y-3"><div className="flex items-center justify-between gap-3 flex-wrap"><div><h2 className="font-bold">Measured cam specs</h2><p className="text-sm text-muted-foreground">Internal measurements, most recent first.</p></div><Link className="text-sm underline font-semibold" to={base}>Open Cam Timing Calculator</Link></div>
 {isLoading&&<p className="text-sm">Loading…</p>}{isError&&<button className="text-sm underline" onClick={()=>refetch()}>Unable to load. Retry.</button>}{!isLoading&&!isError&&!data.length&&<p className="text-sm text-muted-foreground">No degree-wheel measurements attached yet.</p>}
 {data.map((r,index)=>{const s=readCamSnapshot(r);return s?<details key={r.id} open={index===0} className="border rounded-md p-3"><summary className="cursor-pointer font-semibold text-sm">{index===0?'Latest · ':''}{fmt(s.i.center)} intake / {fmt(s.e.center)} exhaust · {r.created_date?new Date(r.created_date).toLocaleString():''}</summary><div className="mt-3 grid sm:grid-cols-2 gap-2"><CamLine side="intake" spec={s.intakePart} m={s.i}/><CamLine side="exhaust" spec={s.exhaustPart} m={s.e}/></div><p className="text-sm mt-2">At {s.checkingLift}″ lift · Installed separation {fmt(s.pair.lsa)} · {s.pair.overlap<0?'Gap':'Overlap'} {fmt(Math.abs(s.pair.overlap))}</p><Link className="text-sm underline" to={base+'&measurementId='+encodeURIComponent(r.id)}>Open measurements in calculator</Link></details>:<p key={r.id} className="text-sm text-destructive">A saved measurement could not be read.</p>;})}
 </section>;
}
