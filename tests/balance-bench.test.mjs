import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readBalanceDraft,readSavedBuildBalance} from '../src/lib/engineBalanceLayout.js';
import {assignBenchWorksheet,benchAssignment,namedWorksheet} from '../src/lib/balanceBench.js';

function measured() {
  const d=readBalanceDraft(null);
  for(const p of d.pistons)p.mass='196';
  for(const h of d.hardware)h.rings='11';
  for(const p of d.pins)p.mass='55';
  for(const l of d.locks)l.mass='1';
  for(const r of d.rods){r.total='255';r.big='170';}
  for(const b of d.bearings)b.mass='10';
  for(const t of d.bolts)t.mass='4';
  return d;
}
const build={id:'build-bench-target',updated_date:'revision',engine_serial_number:'dummy'};
test('name and save a partial worksheet with the chosen view without requiring a job',()=>{
 const draft=readBalanceDraft(null);draft.rods[0].small='84';
 const payload=namedWorksheet('  R6 spare motor  ',JSON.stringify(draft),'planned');
 assert.equal(payload.name,'R6 spare motor');
 assert.equal(payload.preferred_mode,'planned');
 assert.equal(readBalanceDraft(payload.draft_json).rods[0].small,'84');
 assert.throws(()=>namedWorksheet('  ',payload.draft_json),/name/);
});
test('assignment copies worksheet and selected layout into only the selected build fields',async()=>{
 const draft=JSON.stringify(measured());
 const assignment=benchAssignment(build,draft,'planned');
 assert.equal(assignment.layout,true);
 assert.equal(assignment.replaces,false);
 let written;
 const entity={get:async id=>{assert.equal(id,build.id);return build;},
 updateMany:async(where,patch)=>{assert.equal(where.id,build.id);written=patch.$set;return {updated:1};}};
 await assignBenchWorksheet({entity,build,assignment});
 assert.deepEqual(Object.keys(written).sort(),['balance_draft_json','balance_layout_json']);
 assert.equal(readSavedBuildBalance(written.balance_layout_json).mode,'planned');
 assert.equal(readBalanceDraft(written.balance_draft_json).bolts[0].mass,'4');
});
test('incomplete draft can attach to an empty build, not overwrite a completed layout',()=>{
 const draft=readBalanceDraft(null);draft.rods[0].small='84';
 const assignment=benchAssignment(build,JSON.stringify(draft),'auto');
 assert.equal(assignment.layout,false);
 assert.deepEqual(Object.keys(assignment.edits),['balance_draft_json']);
 assert.throws(()=>benchAssignment({...build,balance_layout_json:'existing'},JSON.stringify(draft),'auto'),/already has a saved layout/);
});
test('an existing layout requires replacement consent; concurrent edits cannot be overwritten',async()=>{
 const draft=JSON.stringify(measured());
 const prior={...build,balance_draft_json:'prior'};
 const assignment=benchAssignment(prior,draft,'auto');
 assert.equal(assignment.replaces,true);
 await assert.rejects(assignBenchWorksheet({entity:{get:async()=>({...prior,balance_draft_json:'newer'}),updateMany:async()=>assert.fail('no write')},build:prior,assignment}),/changed the same field/);
});
test('saved worksheets are owner-scoped and delete never targets an EngineBuild',()=>{
 const schema=JSON.parse(readFileSync(new URL('../base44/entities/EngineBalanceWorksheet.jsonc',import.meta.url)));
 for(const op of ['read','update','delete'])assert.ok(schema.rls[op].$and.some(x=>x.created_by_id==='{{user.id}}'));
 const ui=readFileSync(new URL('../src/pages/EngineBalance.jsx',import.meta.url),'utf8');
 assert.match(ui,/worksheet\.delete\(row\.id\)/);assert.doesNotMatch(ui,/builds\.delete/);
});
