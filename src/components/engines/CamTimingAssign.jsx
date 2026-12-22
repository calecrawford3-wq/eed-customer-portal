import React,{useState,useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
import {buildCamSnapshot} from '@/lib/camMeasurement';
const field='rounded-md border border-input bg-background px-3 py-2 text-sm w-full';
const label=b=>[b.build_number,b.eed_id,b.engine_serial_number].filter(Boolean).join(' · ')||b.id;
const resultRows=r=>Array.isArray(r)?r:r?.items||[];
export default function CamTimingAssign({intake,exhaust,valid,initialBuildId,checkingLift,setCheckingLift,intakePart,setIntakePart,exhaustPart,setExhaustPart}){
 const qc=useQueryClient(),lock=useRef(false);
 const [rows,setRows]=useState([]),[selected,setSelected]=useState(''),[lookup,setLookup]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(null);
 useEffect(()=>{if(!initialBuildId)return;let live=true;base44.entities.EngineBuild.get(initialBuildId).then(b=>{if(live&&b?.id===initialBuildId){setRows([b]);setSelected(b.id);}},()=>{if(live)setError('Linked build could not be opened. Search below.');});return()=>{live=false;};},[initialBuildId]);
 const run=async(name,fn)=>{if(lock.current)return;lock.current=true;setBusy(name);setError('');setSaved(null);try{await fn();}catch(e){setError(e.message||'Unable to complete that action.');}finally{lock.current=false;setBusy('');}};
 const fields=['id','build_number','eed_id','engine_serial_number'];
 const search=()=>run('search',async()=>{setSelected('');const t=lookup.trim(),v=[...new Set([t,t.toUpperCase()])];let found;
 if(t&&/^job-/i.test(t)){const jobs=resultRows(await base44.entities.Job.filter({job_number:{$in:v}},'-updated_date',20,0,['id','build_id']));const ids=[...new Set(jobs.map(j=>j.build_id).filter(Boolean))];if(!ids.length)throw Error('No linked build for that job.');found=resultRows(await base44.entities.EngineBuild.filter({id:{$in:ids}},'-updated_date',30,0,fields));}
 else if(t)found=resultRows(await base44.entities.EngineBuild.filter({$or:fields.map(k=>({[k]:{$in:v}}))},'-updated_date',30,0,fields));
 else found=resultRows(await base44.entities.EngineBuild.list('-updated_date',30,0,fields));
 setRows(found);if(found.length===1)setSelected(found[0].id);if(!found.length)throw Error('No matching build. Use the full job number, EED ID or serial.');});
 const attach=()=>run('save',async()=>{const b=await base44.entities.EngineBuild.get(selected);if(!b||b.id!==selected)throw Error('Selected build could not be verified.');const snapshot=buildCamSnapshot({intake,exhaust,checkingLift,intakePart,exhaustPart});
 const row=await base44.entities.CamDegreeMeasurement.create({build_id:b.id,measurement_json:JSON.stringify(snapshot)});
 if(!row?.id)throw Error('The portal did not confirm the measurement was saved. Review the build before retrying.');
 setSaved({id:b.id,label:label(b)});void qc.invalidateQueries({queryKey:['cam-degree-measurements',b.id]});});
 return <section className="rounded-xl border bg-card p-4 space-y-3"><h2 className="text-lg font-bold">Attach measured cam specs to a build</h2><p className="text-sm text-muted-foreground">Saves both measured cams as a new internal record. Target adjustments are not recorded as measured results; earlier build measurements are retained.</p>
 <div className="grid sm:grid-cols-3 gap-2"><label className="text-sm font-semibold">Checking lift (inches)<input className={field+' mt-1'} type="number" min=".001" max=".999" step=".001" value={checkingLift} onChange={e=>setCheckingLift(e.target.value)}/></label><label className="text-sm font-semibold">Intake cam ID (optional)<input className={field+' mt-1'} maxLength={80} value={intakePart} onChange={e=>setIntakePart(e.target.value)} placeholder="14J"/></label><label className="text-sm font-semibold">Exhaust cam ID (optional)<input className={field+' mt-1'} maxLength={80} value={exhaustPart} onChange={e=>setExhaustPart(e.target.value)} placeholder="01H"/></label></div>
 <form onSubmit={e=>{e.preventDefault();void search();}} className="flex flex-wrap gap-2"><label className="flex-1 min-w-48 text-sm font-medium">Find build<input className={field+' mt-1'} value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="JOB number, EED ID, engine serial or build number"/></label><Button type="submit" variant="outline" className="self-end" disabled={!!busy}>{lookup.trim()?'Find':'Recent builds'}</Button></form>
 <label className="block text-sm font-semibold">Selected build<select className={field+' mt-1'} value={selected} onChange={e=>{setSelected(e.target.value);setSaved(null);}} disabled={!!busy}><option value="">Select a build</option>{rows.map(b=><option key={b.id} value={b.id}>{label(b)}</option>)}</select></label>
 <Button disabled={!selected||!valid||!!busy} onClick={attach}>{busy==='save'?'Saving…':'Attach measured cam specs'}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{saved&&<p role="status" className="text-sm">Saved to <Link className="underline" to={'/BuildDetail?id='+encodeURIComponent(saved.id)+'&tab=cam'}>{saved.label}</Link>.</p>}
 </section>;
}
