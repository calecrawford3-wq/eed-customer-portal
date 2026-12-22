import React from 'react';
import {camEvents,eventText,targetCam} from '@/lib/camTiming';
const control='w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm';
const fmt=n=>Number(n.toFixed(2)).toString()+'°';
const options={intake:[['BTDC','ATDC'],['ABDC','BBDC']],exhaust:[['BBDC','ABDC'],['ATDC','BTDC']]};
function EventField({label,value,when,onValue,onWhen,opts}){
 return <div><label className="text-sm font-medium block mb-1">{label}</label><div className="flex gap-2">
 <input aria-label={label+' degrees'} className={control} type="number" min="0" max="180" step=".5" inputMode="decimal" placeholder="°" value={value} onChange={e=>onValue(e.target.value)}/>
 <select aria-label={label+' side of dead center'} className={control} value={when} onChange={e=>onWhen(e.target.value)}>{opts.map(s=><option key={s}>{s}</option>)}</select>
 </div></div>;
}
export default function CamTimingPanel({side,fields,setFields}){
 const label=side==='intake'?'Intake':'Exhaust', m=camEvents(side,fields), t=targetCam(side,m,fields.target);
 const update=(key,value)=>setFields(prev=>({...prev,[key]:value}));
 const filled=fields.open!==''&&fields.close!=='';
 return <section className="rounded-xl border bg-card text-card-foreground p-4 space-y-4">
 <h2 className="text-lg font-bold">{label} cam <span className="text-sm font-normal text-muted-foreground">({side==='intake'?'ATDC':'BTDC'})</span></h2>
 <EventField label={label+' opening'} value={fields.open} when={fields.openWhen} onValue={v=>update('open',v)} onWhen={v=>update('openWhen',v)} opts={options[side][0]}/>
 <EventField label={label+' closing'} value={fields.close} when={fields.closeWhen} onValue={v=>update('close',v)} onWhen={v=>update('closeWhen',v)} opts={options[side][1]}/>
 <div aria-live="polite" className="grid grid-cols-2 gap-3 rounded-lg border bg-muted p-3"><div><p className="text-xs text-muted-foreground">Measured centerline</p><p className="text-3xl font-bold">{m?fmt(m.center):'—'}</p></div><div><p className="text-xs text-muted-foreground">Duration</p><p className="text-3xl font-bold">{m?fmt(m.duration):'—'}</p></div></div>
 {filled&&!m&&<p role="alert" className="text-sm text-destructive">Check the angle and before/after selectors; these events do not describe a valid cam cycle.</p>}
 <label className="block text-sm font-semibold">Desired centerline ({side==='intake'?'ATDC':'BTDC'})<input className={control+' mt-1'} type="number" min="1" max="179" step=".5" inputMode="decimal" value={fields.target} placeholder="Optional target" onChange={e=>update('target',e.target.value)}/></label>
 {m&&fields.target!==''&&!t&&<p role="alert" className="text-sm text-destructive">Enter a valid target from 1° to 179°.</p>}
 {t&&<div aria-live="polite" className="rounded-lg border bg-muted p-3 space-y-2 text-sm"><p className="font-bold text-lg">{t.advance===0?'On target':(t.advance>0?'Advance ':'Retard ')+fmt(Math.abs(t.advance))+' crank'}</p>
 <p>Equivalent cam rotation: <b>{fmt(t.gearDegrees)}</b>. Relative to the current position, advance = earlier valve events; retard = later valve events. Confirm actual gear indexing and re-degree after moving.</p>
 <p>Expected opening: <b>{eventText(side,'open',t.open)}</b> · closing: <b>{eventText(side,'close',t.close)}</b></p><p>Duration unchanged: {fmt(t.duration)} (same cam, checking lift and lash).</p></div>}
 </section>;
}
