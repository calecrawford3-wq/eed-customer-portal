import React,{useState,useEffect} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {readCamSnapshot} from '@/lib/camMeasurement';
import CamTimingAssign from '@/components/engines/CamTimingAssign';
import {Button} from '@/components/ui/button';
import CamTimingPanel from '@/components/engines/CamTimingPanel';
import {blankCam,exampleCam,camEvents,timingPair,targetCam} from '@/lib/camTiming';
const fmt=n=>Number(n.toFixed(2)).toString()+'°';
function Pair({title,pair}){return <div className="rounded-lg border bg-card p-4"><h3 className="font-semibold text-sm mb-2">{title}</h3><div className="grid grid-cols-2 gap-2"><div><span className="text-xs text-muted-foreground">Installed separation</span><p className="text-3xl font-bold">{pair?fmt(pair.lsa):'—'}</p></div><div><span className="text-xs text-muted-foreground">Overlap at checking lift</span><p className="text-3xl font-bold">{pair?fmt(Math.abs(pair.overlap)):'—'}</p>{pair?.overlap<0&&<p className="text-xs text-muted-foreground">Gap, not overlap</p>}</div></div></div>;}
export default function CamTiming(){
 const [intake,setIntake]=useState(()=>blankCam('intake')), [exhaust,setExhaust]=useState(()=>blankCam('exhaust'));
 const [params]=useSearchParams();
 const buildId=params.get('buildId')||'',measurementId=params.get('measurementId')||'';
 const [checkingLift,setCheckingLift]=useState('.050'),[intakePart,setIntakePart]=useState(''),[exhaustPart,setExhaustPart]=useState(''),[loadError,setLoadError]=useState('');
 useEffect(()=>{if(!measurementId)return;let live=true;base44.entities.CamDegreeMeasurement.get(measurementId).then(row=>{if(!live)return;const s=readCamSnapshot(row);if(!s||!buildId||row.build_id!==buildId){setLoadError('Unable to verify saved measurement for this build.');return;}setIntake(s.intake);setExhaust(s.exhaust);setCheckingLift(String(s.checkingLift));setIntakePart(s.intakePart);setExhaustPart(s.exhaustPart);},()=>{if(live)setLoadError('Unable to load saved measurement.');});return()=>{live=false;};},[buildId,measurementId]);
 const i=camEvents('intake',intake),e=camEvents('exhaust',exhaust);
 const ti=targetCam('intake',i,intake.target),te=targetCam('exhaust',e,exhaust.target);
 return <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 space-y-5">
 <header><p className="text-sm font-semibold text-muted-foreground">Engineering · Bench tools</p><h1 className="text-3xl font-bold">Cam Centerline Calculator</h1><p className="text-sm text-muted-foreground mt-1">Enter degree-wheel events at a consistent lift, e.g. .050″ above the seat. Angle entries are positive: choose the correct side of TDC or BDC.</p></header>
 <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>{setIntake(exampleCam('intake'));setExhaust(exampleCam('exhaust'));}}>Load example (106 / 112.5)</Button><Button variant="outline" onClick={()=>{setIntake(blankCam('intake'));setExhaust(blankCam('exhaust'));}}>Clear</Button><Button variant="outline" asChild><Link to="/DynoComparison">Dyno Comparison</Link></Button></div>
 <div className="grid md:grid-cols-2 gap-4"><CamTimingPanel side="intake" fields={intake} setFields={setIntake}/><CamTimingPanel side="exhaust" fields={exhaust} setFields={setExhaust}/></div>
 <div className="grid md:grid-cols-2 gap-4"><Pair title="Measured cam pair" pair={timingPair(i,e)}/><Pair title="Target cam pair (blank target keeps measured)" pair={timingPair(intake.target===''?i:ti,exhaust.target===''?e:te)}/></div>
 {loadError&&<p role="alert" className="text-sm text-destructive">{loadError}</p>}
 <CamTimingAssign key={buildId||'bench'} intake={intake} exhaust={exhaust} valid={!!(i&&e)} initialBuildId={buildId} checkingLift={checkingLift} setCheckingLift={setCheckingLift} intakePart={intakePart} setIntakePart={setIntakePart} exhaustPart={exhaustPart} setExhaustPart={setExhaustPart}/>
 <section className="rounded-xl border bg-card p-4 space-y-3"><h2 className="text-lg font-bold">Bench reference</h2><div className="grid sm:grid-cols-2 gap-4 text-sm"><div><h3 className="font-bold">Intake</h3><p>Opening BTDC (+), ATDC (−); closing ABDC (+), BBDC (−).</p><p>Duration = 180 + opening + closing.</p><p>Centerline = duration ÷ 2 − opening.</p><p>Advance → smaller number; retard → larger number.</p></div><div><h3 className="font-bold">Exhaust</h3><p>Opening BBDC (+), ABDC (−); closing ATDC (+), BTDC (−).</p><p>Duration = 180 + opening + closing.</p><p>Centerline = duration ÷ 2 − closing.</p><p>Advance → larger number; retard → smaller number.</p></div></div><p className="text-sm">Advance = both events earlier; retard = both later. 2° crank = 1° cam. Installed separation = (intake CL + exhaust CL) ÷ 2. Signed overlap = intake opening + exhaust closing.</p><p className="text-sm text-muted-foreground">Use true TDC, tensioned chain, consistent checking lash and lift, normal rotation and repeat both readings. Values show midpoint at the checking lift (may differ from peak-lift centerline on asymmetric lobes). Recheck valve clearances before running. Calculator does not predict actual power or PTV clearance.</p></section>
 </main>;
}
