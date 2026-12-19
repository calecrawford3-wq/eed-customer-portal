import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateBuildBalance,readBalanceDraft,encodeBuildBalance,readSavedBuildBalance,validBalanceRecord} from '../src/lib/engineBalanceLayout.js';
import {persistShopEdits,BUILD_AUTOSAVE_FIELDS} from '../src/lib/shopRecordAutosave.js';
import {allowlistBuild} from '../base44/shared/portalAllowlists.ts';
function fixture(){
 const d=readBalanceDraft(null);
 d.recTarget='.100';d.rotTarget='.200';d.locked=false;
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:String(194+i*.3),rings:'9.93',locks:'1.10',limit:'.5'}));
 d.pins.forEach((p,i)=>p.mass=String(53+(i*.25)));
 d.rods.forEach((r,i)=>Object.assign(r,{big:'177.1',small:'84.4',total:'261.5'}));
 d.bearings.forEach(b=>b.mass='9.50');
 return d;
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
 assert.equal(readSavedBuildBalance(raw.replace('"v":1','"v":99')),null);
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
test('native tab appears in job build sheet and full build; only internal print call sites opt in',()=>{
 for(const file of ['../src/components/jobs/JobBuildTab.jsx','../src/pages/BuildDetail.jsx']){
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  assert.match(source,/<TabsTrigger value="balance">Engine Balance/);
  assert.match(source,/internalBalanceLayout=\{build.balance_layout_json\}/);
 }
 const customer=readFileSync(new URL('../src/pages/CustomerPortal.jsx',import.meta.url),'utf8');
 assert.match(customer,/<PrintableBuildSheet/);assert.doesNotMatch(customer,/internalBalanceLayout/);
});

test('the Engineering bench route is separate, authenticated, and uses only tab-local draft state',()=>{
 const launcher=readFileSync(new URL('../src/components/navigation/AppLauncher.jsx',import.meta.url),'utf8');
 const routes=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 const page=readFileSync(new URL('../src/pages/EngineBalance.jsx',import.meta.url),'utf8');
 const widget=readFileSync(new URL('../src/components/builds/BuildBalanceTab.jsx',import.meta.url),'utf8');
 assert.match(launcher,/name:'Engineering'[^\n]+\['EngineBalance','Engine Balance'\]/);
 assert.match(routes,/<Route path="EngineBalance"/);
 assert.match(page,/sessionStorage/);
 assert.match(page,/key=\{owner\}/);
 assert.match(page,/<BuildBalanceTab editor=\{sessionEditor\} unlinked/);
 assert.doesNotMatch(page,/base44|\.save\(|\.update\(/);
 assert.match(widget,/unlinked&&plan/);
 assert.match(widget,/Print layout/);
});
