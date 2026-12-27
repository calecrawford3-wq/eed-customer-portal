import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateBuildBalance,readBalanceDraft,encodeBuildBalance,readSavedBuildBalance,validBalanceRecord,balanceWeightsReady,balanceOverBand,inline4Residual,derivedSmallEnd} from '../src/lib/engineBalanceLayout.js';
import {persistShopEdits,BUILD_AUTOSAVE_FIELDS} from '../src/lib/shopRecordAutosave.js';
import {allowlistBuild} from '../base44/shared/portalAllowlists.ts';
function fixture(){
 const d=readBalanceDraft(null);
 d.v=3;d.pairedPistonParts=false;
 d.recTarget='.100';d.rotTarget='.200';d.locked=false;
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:String(194+i*.3),limit:'.5'}));
 d.hardware.forEach(h=>Object.assign(h,{rings:'9.93',locks:'1.10'}));
 d.pins.forEach((p,i)=>p.mass=String(53+(i*.25)));
 d.rods.forEach((r,i)=>Object.assign(r,{big:'177.1',small:'84.4',total:'261.5'}));
 d.bearings.forEach(b=>b.mass='9.50');
 return JSON.parse(encodeBuildBalance(d,'baseline')).draft;
}
test('enumerates all unrestricted placements and obeys cylinder pins',()=>{
 const d=fixture();assert.equal(calculateBuildBalance(d).count,13824);
 d.rods[0].allowed='2';d.pistons[1].allowed='3';
 const x=calculateBuildBalance(d);
 assert.equal(x.baseline.r[1],0);assert.equal(x.planned.p[2],1);
 d.rods[3].allowed='2';assert.throws(()=>calculateBuildBalance(d),/No valid/);
});
test('uses a distinct saved snapshot, enforces trim limit, and keeps rotating spread separate',()=>{
 const d=fixture();
 d.pistons.forEach((p,i)=>p.allowed=String(i+1));d.locked=true;
 d.bearings[3].mass='10.25';
 const raw=encodeBuildBalance(d,'planned');const saved=readSavedBuildBalance(raw);
 assert.ok(Math.max(...saved.plan.delta)<=500);
 assert.equal(saved.plan.rotSpread,750);
 const before=saved.plan.recSpread;
 d.pistons[0].mass='200';
 assert.equal(readSavedBuildBalance(raw).plan.recSpread,before);
 assert.equal(validBalanceRecord('balance_layout_json',raw),true);
 assert.equal(readSavedBuildBalance(raw.replace('"v":3','"v":99')),null);
});
test('same build is verified and saved with the actual draft and chosen plan; customer allowlist omits both fields',async()=>{
 const d=fixture(),draft=JSON.stringify(d),selected=encodeBuildBalance(d,'baseline');
 let patch;const old={id:'test-build',updated_date:'a',customer_id:'c'};
 const entity={get:async()=>old,updateMany:async(filter,m)=>{assert.equal(filter.id,old.id);assert.equal(filter.updated_date,'a');patch=m.$set;return {updated:1}}};
 const saved=await persistShopEdits({entity,id:old.id,relation:{},edits:{balance_draft_json:{before:null,value:draft},balance_layout_json:{before:null,value:selected}},allowed:BUILD_AUTOSAVE_FIELDS});
 assert.deepEqual(patch,{balance_draft_json:draft,balance_layout_json:selected});
 const safe=allowlistBuild(saved);
 assert.equal(safe.balance_draft_json,undefined);assert.equal(safe.balance_layout_json,undefined);
 assert.throws(()=>calculateBuildBalance(readBalanceDraft('{"pistons":[{"mass":"-2"}]}')),/gram weight/);
});
test('native tab appears in job build sheet and full build; separate print controls appear on both build surfaces',()=>{
 for(const file of ['../src/components/jobs/JobBuildTab.jsx','../src/pages/BuildDetail.jsx']){
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  assert.match(source,/<TabsTrigger value="balance">Engine Balance/);
  assert.doesNotMatch(source,/internalBalanceLayout/);
  assert.match(source,/<PrintBuildBalanceButton[^\n]+serialized=\{build.balance_layout_json\}/);
 }
 const customer=readFileSync(new URL('../src/pages/CustomerPortal.jsx',import.meta.url),'utf8');
 assert.match(customer,/<PrintableBuildSheet/);assert.doesNotMatch(customer,/internalBalanceLayout/);
});

test('the Engineering bench route is separate and has tab-local working state with explicit save and assignment',()=>{
 const launcher=readFileSync(new URL('../src/components/navigation/AppLauncher.jsx',import.meta.url),'utf8');
 const routes=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const page=readFileSync(new URL('../src/pages/EngineBalance.jsx',import.meta.url),'utf8');
 const widget=readFileSync(new URL('../src/components/builds/BuildBalanceTab.jsx',import.meta.url),'utf8');
 assert.match(launcher,/name:'Engineering'[^\n]+\['EngineBalance','Engine Balance'\]/);
 assert.match(routes,/<Route path="EngineBalance"/);
 assert.match(page,/sessionStorage/);
 assert.match(page,/key=\{owner\}/);
 assert.match(page,/<BuildBalanceTab[^\n]+editor=\{sessionEditor\} unlinked/);
 assert.match(page,/EngineBalanceWorksheet/);assert.match(page,/assignBenchWorksheet/);
 assert.match(widget,/unlinked&&plan/);
 assert.match(widget,/Print shop worksheet/);
});

test('the shop defaults use half-gram targets; piston bore locks leave pins eligible and hardware on its own cylinders',()=>{
 const blank=readBalanceDraft('');
 assert.equal(blank.phaseMode,'inline180');
 assert.equal(blank.recTarget,'0.50');assert.equal(blank.rotTarget,'0.50');assert.equal(blank.locked,false);
 assert.equal(balanceWeightsReady(blank),false);
 const d=fixture(); d.recTarget='';d.rotTarget='';
 d.pistons[0].allowed='1';
 d.pins[0].allowed='2';
 d.hardware[0].rings='12.0';d.hardware[1].rings='7.5';
 const r=calculateBuildBalance(d);
 assert.equal(balanceWeightsReady(d),true);
 assert.equal(r.data.recTarget,500);assert.equal(r.data.rotTarget,500);
 assert.equal(r.count,864);
 assert.equal(r.baseline.p[0],0);assert.equal(r.baseline.i[1],0);
 assert.deepEqual(r.data.hardware.map(x=>x.rings),[12000,7500,9930,9930]);
 const x=r.baseline,i=0;
 assert.equal(x.rec[i],r.data.pistons[x.p[i]].mass+12000+1100+r.data.pins[x.i[i]].mass+r.data.rods[x.r[i]].small);
 assert.deepEqual(balanceOverBand([1000,1200,1600,900],500),[0,0,200,0]);
});
test('older saved plans still use their original hardware rules; older drafts ask the builder to assign hardware',()=>{
 const two=fixture();
 const {v,hardware,legacyHardware,...legacy}=two;
 legacy.pistons=legacy.pistons.map((p,i)=>({...p,rings:i===0?'9.50':'10.00',locks:'1.25'}));
 const saved=readSavedBuildBalance(JSON.stringify({v:1,mode:'baseline',draft:legacy}));
 assert.ok(saved);
 assert.equal(saved.data.hardware,undefined);
 assert.equal(saved.data.pistons[0].rings,9500);
 const revised=readBalanceDraft(JSON.stringify(legacy));
 assert.equal(revised.hardware[0].rings,'');
 assert.equal(revised.legacyHardware[0].rings,'9.50');
 assert.equal(balanceWeightsReady(revised),false);
});
test('within target requires no material removal, and blank caps never authorize cuts',()=>{
 const d=fixture();d.recTarget='1.00';d.rotTarget='1.00';
 assert.equal(calculateBuildBalance(d).planned.removal,0);
 d.pistons.forEach((p,i)=>{p.limit='';p.allowed=String(i+1);});
 d.recTarget='0.10';d.locked=true;
 const {planned}=calculateBuildBalance(d);
 assert.equal(planned.removal,0);
 assert.ok(planned.recExcess>0);
});

test('pairing carries pin, rings, and buttons with a piston moved to another bore; rods and bearings are separate',()=>{
 const d=fixture();d.pistons[0].allowed='3';d.rods[0].allowed='1';
 d.pairedHardware.forEach((h,k)=>Object.assign(h,{rings:String(14+k),locks:String(2+k)}));
 d.hardware[2]={rings:'8',locks:'1'};
 const independent=calculateBuildBalance(d);
 assert.equal(independent.baseline.p[2],0);
 assert.equal(independent.data.hardware[2].rings,8000);
 d.pairedPistonParts=true;
 assert.equal(balanceWeightsReady(d),true);
 const r=calculateBuildBalance(d),p=r.baseline;
 assert.equal(p.p[2],0);assert.equal(p.i[2],0);assert.equal(p.r[0],0);
 assert.equal(p.rec[2],r.data.pistons[0].mass+r.data.pins[0].mass+r.data.rods[p.r[2]].small+16000);
 assert.equal(p.rot[2],r.data.rods[p.r[2]].big+r.data.bearings[2]);
 const persisted=encodeBuildBalance(d,'baseline');
 assert.equal(readSavedBuildBalance(persisted).data.pairedPistonParts,true);
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(readBalanceDraft(JSON.stringify(d)))),true);
 d.pins[0].allowed='1';
 assert.throws(()=>calculateBuildBalance(d),/No valid/);
});
test('an older saved pin-only layout keeps rings and buttons assigned by bore',()=>{
 const latest=fixture();latest.locked=true;latest.pistons[0].allowed='3';latest.hardware[2].rings='8';
 const {pairedPistonParts,pairedHardware,...previous}=latest;previous.v=2;
 const persisted=JSON.stringify({v:2,mode:'baseline',draft:previous});
 const r=readSavedBuildBalance(persisted);
 assert.ok(r);
 assert.equal(r.data.pairedPistonParts,false);
 assert.equal(r.plan.p[2],0);
 assert.equal(r.plan.i[2],0);
 assert.equal(r.data.hardware[2].rings,8000);
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(previous)),true);
});

function currentFixture(){
 const old=fixture();
 const d=readBalanceDraft(JSON.stringify(old));delete d.phaseMode;
 d.rods.forEach((r,i)=>Object.assign(r,old.rods[i]));
 d.bolts.forEach(t=>t.mass='4');
 return d;
}
test('unrestricted locks and shell pairs can both move while rings stay in their bores',()=>{
 const d=currentFixture();
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:String(194+i),allowed:String(i+1),limit:''}));
 d.pins.forEach((p,i)=>Object.assign(p,{mass:'53',allowed:String(i+1)}));
 d.rods.forEach((r,i)=>Object.assign(r,{big:String(177+i),allowed:String(i+1)}));
 d.bearings.forEach((b,i)=>b.mass=String(9+i));
 d.locks.forEach((l,i)=>l.mass=String(1+i));
 d.hardware.forEach((h,i)=>h.rings=(9+i/10).toFixed(1));
 assert.equal(balanceWeightsReady(d),true);
 const r=calculateBuildBalance(d);
 assert.deepEqual(r.baseline.b,[3,2,1,0]);
 assert.deepEqual(r.baseline.l,[3,2,1,0]);
 assert.equal(r.baseline.recSpread,300);
 assert.equal(r.baseline.rotSpread,0);
 assert.deepEqual(r.data.hardware.map(h=>h.rings),[9000,9100,9200,9300]);
 assert.equal(r.count,13824);
 const raw=encodeBuildBalance(d,'baseline');
 assert.equal(validBalanceRecord('balance_layout_json',raw),true);
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(d)),true);
 assert.deepEqual(readSavedBuildBalance(raw).plan.l,[3,2,1,0]);
 d.locks[0].allowed='1';d.bearings[0].allowed='1';
 const constrained=calculateBuildBalance(d);
 assert.equal(constrained.baseline.l[0],0);
 assert.equal(constrained.baseline.b[0],0);
 assert.ok(constrained.baseline.rotSpread>0);
});
test('selective piston pairing does not move rings or pin unless independently selected',()=>{
 const d=currentFixture();d.pistons[0].allowed='3';d.pins[0].allowed='1';
 d.pairLocks=true;
 const result=calculateBuildBalance(d);
 assert.equal(result.baseline.l[2],0);
 assert.equal(result.baseline.i[0],0);
 assert.equal(result.data.pairRings,false);
 d.locks[0].allowed='1';
 assert.throws(()=>calculateBuildBalance(d),/No valid/);
});
test('changing old draft rules does not silently alter a v3 saved layout',()=>{
 const d=fixture();
 assert.equal(readSavedBuildBalance(encodeBuildBalance(d,'baseline')).data.locks,undefined);
 const upgraded=readBalanceDraft(JSON.stringify(d));
 assert.equal(upgraded.v,5);
 assert.equal(upgraded.bearings[0].mass,'9.50');
 assert.equal(upgraded.locks[0].mass,'1.10');
 assert.equal(upgraded.locks[0].allowed,'');
});

test('bolt sets rotate independently, have their own cylinder limits, and never affect reciprocating weight',()=>{
 const d=currentFixture();
 d.pistons.forEach((p,i)=>p.allowed=String(i+1));
 d.rods.forEach((r,i)=>Object.assign(r,{big:String(170+i),allowed:String(i+1)}));
 d.bearings.forEach((b,i)=>Object.assign(b,{mass:'9',allowed:String(i+1)}));
 d.bolts.forEach((t,i)=>t.mass=String(4+i));
 const free=calculateBuildBalance(d).baseline;
 assert.deepEqual(free.t,[3,2,1,0]);
 assert.equal(free.rotSpread,0);
 assert.equal(free.rot[0],186000);
 d.bolts[0].allowed='1';
 const pinned=calculateBuildBalance(d).baseline;
 assert.equal(pinned.t[0],0);
 assert.ok(pinned.rotSpread>0);
 assert.deepEqual(pinned.rec,free.rec);
 const saved=encodeBuildBalance(d,'baseline');
 assert.equal(validBalanceRecord('balance_layout_json',saved),true);
 assert.deepEqual(readSavedBuildBalance(saved).plan.t,pinned.t);
});
test('a v4 saved plan stays readable and draft rod weights carry forward',()=>{
 const revised=currentFixture();
 const old={...revised,v:4};delete old.bolts;delete old.previousRodWeights;
 old.rods[0].allowed='2';
 const original=encodeBuildBalance(old,'baseline');
 const saved=readSavedBuildBalance(original);
 assert.equal(saved.plan.r[1],0);
 assert.equal(saved.data.bolts,undefined);
 const upgraded=readBalanceDraft(JSON.stringify(old));
 assert.equal(upgraded.rods[0].allowed,'2');
 assert.equal(upgraded.rods[0].big,old.rods[0].big);
 assert.equal(upgraded.previousRodWeights[0].big,'');
 assert.equal(balanceWeightsReady(upgraded),false);
});

test('recover archived bolt-free weights without overwriting new entries or changing a saved map',()=>{
 const previous=currentFixture();
 const original=previous.rods[0].big;
 previous.previousRodWeights[0]={small:'84.9',big:'176.8',total:'261.7'};
 previous.rods[0].small='';
 previous.rods[0].total='';
 const oldDraft=JSON.stringify(previous);
 assert.equal(validBalanceRecord('balance_draft_json',oldDraft),true);
 const restored=readBalanceDraft(oldDraft);
 assert.deepEqual(restored.rods[0],{small:'84.9',big:original,total:'261.7',allowed:''});
 assert.equal(restored.previousRodWeights[0].small,'');
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(restored)),true);
 restored.rods[0].small='';
 assert.equal(readBalanceDraft(JSON.stringify(restored)).rods[0].small,'');
 previous.rods[0].small='85.1';
 const snapshot=encodeBuildBalance(previous,'baseline');
 assert.equal(readSavedBuildBalance(snapshot).data.rods[0].small,85100);
});

test('180° crank phasing reduces primary pair and rocking residual without adding trim or exceeding targets',()=>{
 const d=currentFixture();d.recTarget='.50';d.rotTarget='.50';
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:String(194+i/10),limit:'.5'}));
 d.pins.forEach(p=>p.mass='53');d.locked=true;
 d.rods.forEach(r=>Object.assign(r,{small:'84',big:'177'}));
 d.bearings.forEach((b,i)=>b.mass=String(10+i/10));
 const legacy=calculateBuildBalance(d).baseline;
 const oldSnapshot=encodeBuildBalance(d,'baseline');
 d.phaseMode='inline180';
 const {baseline,planned}=calculateBuildBalance(d);
 const score=w=>{const p=inline4Residual(w);return p.pairGap**2+(p.rocking/1.5)**2;};
 assert.ok(score(baseline.final)<score(legacy.final));
 assert.ok(score(baseline.rot)<score(legacy.rot));
 assert.equal(baseline.recSpread,legacy.recSpread);
 assert.equal(baseline.rotSpread,legacy.rotSpread);
 assert.equal(planned.removal,0);
 assert.deepEqual(readSavedBuildBalance(oldSnapshot).plan.p,legacy.p);
 assert.deepEqual(readSavedBuildBalance(oldSnapshot).plan.b,legacy.b);
 assert.deepEqual(readSavedBuildBalance(encodeBuildBalance(d,'baseline')).plan.p,baseline.p);
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(readBalanceDraft(JSON.stringify(d)))),true);
});
test('180° model treats cylinders 1 and 4 as a group and keeps fitment locks',()=>{
 assert.deepEqual(inline4Residual([300100,300000,300000,300100]),{pairGap:200,rocking:0});
 assert.deepEqual(inline4Residual([300100,300000,300200,300100]),{pairGap:0,rocking:100});
 const d=currentFixture();d.phaseMode='inline180';d.pairLocks=true;d.pistons[0].allowed='3';d.bearings[1].allowed='2';
 const result=calculateBuildBalance(d).baseline;
 assert.equal(result.p[2],0);assert.equal(result.l[2],0);assert.equal(result.b[1],1);
});


test('new worksheets default to deriving the small end and separately weighing bolts',()=>{
 const d=readBalanceDraft(null);
 assert.equal(d.rodWeightMode,'derived');
 assert.notEqual(d.rodBoltsIncluded,true);
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:'194',allowed:String(i+1)}));
 d.hardware.forEach(h=>h.rings='10');
 d.pins.forEach(p=>p.mass='53');
 d.rods.forEach((r,i)=>Object.assign(r,{total:'260.125',big:'177.123',small:'99',allowed:String(i+1)}));
 d.locks.forEach(l=>l.mass='1');
 d.bearings.forEach(b=>b.mass='9');
 d.bolts.forEach(t=>t.mass='4');
 assert.equal(derivedSmallEnd(d.rods[0]),'83.002');
 assert.equal(balanceWeightsReady(d),true);
 let r=calculateBuildBalance(d);
 assert.equal(r.data.rods[0].small,83002);
 assert.equal(r.baseline.rot[0],190123);
 assert.equal(r.baseline.rec[0],341002);
 const separate=encodeBuildBalance(d,'baseline');
 assert.equal(validBalanceRecord('balance_layout_json',separate),true);
 assert.equal(readSavedBuildBalance(separate).data.rods[0].small,83002);
 d.rodBoltsIncluded=true;
 d.rods.forEach(r=>{r.total='264.125';r.big='181.123';});
 d.bolts.forEach(t=>t.mass='');
 assert.equal(balanceWeightsReady(d),true);
 r=calculateBuildBalance(d);
 assert.equal(r.data.bolts,undefined);
 assert.equal(r.data.rods[0].small,83002);
 assert.equal(r.baseline.rot[0],190123);
 assert.equal(r.baseline.rec[0],341002);
 const included=encodeBuildBalance(d,'baseline');
 assert.equal(validBalanceRecord('balance_layout_json',included),true);
 assert.equal(readSavedBuildBalance(included).data.rodBoltsIncluded,true);
 assert.equal(validBalanceRecord('balance_draft_json',JSON.stringify(readBalanceDraft(JSON.stringify(d)))),true);
 assert.equal(readSavedBuildBalance(separate).data.bolts[0].mass,4000);
 d.rods[0].total='181.123';
 assert.equal(derivedSmallEnd(d.rods[0]),'');
 assert.throws(()=>calculateBuildBalance(d),/whole weight must be greater/);
 d.rods[0].total='';
 assert.equal(balanceWeightsReady(d),false);
});

test('existing manual snapshots keep their measured small end even when total and big disagree',()=>{
 const d=currentFixture();
 d.rods[0].total='265';d.rods[0].big='178';d.rods[0].small='84';
 const saved=encodeBuildBalance(d,'baseline');
 assert.equal(readSavedBuildBalance(saved).data.rods[0].small,84000);
 const reopened=readBalanceDraft(JSON.stringify(d));
 assert.notEqual(reopened.rodWeightMode,'derived');
 reopened.rodWeightMode='derived';
 assert.equal(calculateBuildBalance(reopened).data.rods[0].small,87000);
 assert.equal(readSavedBuildBalance(saved).data.rods[0].small,84000);
});
