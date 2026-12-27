import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {transform} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const file=new URL('../src/components/builds/CustomerBalanceReport.jsx',import.meta.url);
const jsx=readFileSync(file,'utf8').replace('"react"',JSON.stringify(import.meta.resolve('react'))).replace('"../../lib/engineBalanceLayout.js"',JSON.stringify(new URL('../../lib/engineBalanceLayout.js',file).href));
const {code}=await transform(jsx,{loader:'jsx',format:'esm'});
const {default:Report,customerBalancePrintStyle}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const plan={delta:[0,0,0,0],final:[312300,312400,312250,312150],rot:[182100,182250,182000,182050],recSpread:250,rotSpread:250,recExcess:0,rotExcess:0,internalNotes:'CONFIDENTIAL',removal:386,p:['part A']};
test('customer report includes visible branding and cylinder weights, never shop fields',()=>{
 const markup=renderToStaticMarkup(createElement(Report,{plan,logoUrl:'https://example.com/logo.svg',reference:{jobNumber:'JOB-10',serial:'R6-A',engine:'Yamaha R6'},printed:'December 19, 2026'}));
 for(const x of ['Elite Engine Development','Engine Balance Report','JOB-10','R6-A','Yamaha R6','312.30','182.25','heaviest − lightest'])assert.ok(markup.includes(x),x);
 for(const x of ['CONFIDENTIAL','part A','386','Piston trim','Approved trim cap'])assert.ok(!markup.includes(x),x);
 assert.match(customerBalancePrintStyle,/size: letter portrait/);
});
test('projected reports are labeled and disclose misses without claiming dynamic balance',()=>{
 const markup=renderToStaticMarkup(createElement(Report,{plan:{...plan,delta:[10,0,0,0],rotExcess:5}}));
 assert.match(markup,/not assigned to a build/);assert.match(markup,/not post-adjustment measurements/);
 assert.match(markup,/rotating spread is above the worksheet target/);
 assert.match(markup,/not dynamic crankshaft balancing/);
});
test('both build surfaces use the shared report; private shop data is not added to the customer portal',()=>{
 for(const path of ['../src/components/jobs/JobBuildTab.jsx','../src/pages/BuildDetail.jsx'])assert.match(readFileSync(new URL(path,import.meta.url),'utf8'),/reportReference=/);
 const widget=readFileSync(new URL('../src/components/builds/BuildBalanceTab.jsx',import.meta.url),'utf8');
 assert.match(widget,/layoutJson===confirmedLayout\?saved\?\.plan/);
 assert.match(widget,/Print shop worksheet/);assert.match(widget,/Print customer report/);
 assert.doesNotMatch(readFileSync(new URL('../src/pages/CustomerPortal.jsx',import.meta.url),'utf8'),/CustomerBalanceReport|balance_layout_json/);
});

const {calculateBuildBalance,readBalanceDraft,encodeBuildBalance,readSavedBuildBalance}=await import('../src/lib/engineBalanceLayout.js');
const expanded=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const components=expanded.customerBalanceComponents;

function measuredFixture() {
 const d=readBalanceDraft(null);
 d.recTarget='.50';d.rotTarget='.50';d.locked=false;
 d.pistons.forEach((p,i)=>Object.assign(p,{mass:String(115+i),limit:'5',allowed:String(i+1)}));
 d.pins.forEach((p,i)=>Object.assign(p,{mass:String(32+i/10),allowed:String(4-i)}));
 d.rods.forEach((r,i)=>Object.assign(r,{big:String(176+i/10),total:String(240+i/10),allowed:String(4-i)}));
 d.hardware.forEach((h,i)=>h.rings=String(9+i/10));
 d.locks.forEach((l,i)=>Object.assign(l,{mass:(.4+i/10).toFixed(1),allowed:String(4-i)}));
 d.bearings.forEach((b,i)=>Object.assign(b,{mass:String(18+i/10),allowed:String(4-i)}));
 d.bolts.forEach((b,i)=>Object.assign(b,{mass:String(36+i/10),allowed:String(i+1)}));
 return d;
}
test('component breakdown matches actual assigned cylinder totals, including separate bolts and calculated rod end',()=>{
 const d=measuredFixture();
 const {data,plan}=readSavedBuildBalance(encodeBuildBalance(d,'baseline'));
 const rows=components(data,plan);
 assert.ok(rows);
 assert.equal(rows[0].barePiston,115000);
 assert.equal(rows[0].pins,32300);
 assert.equal(rows[0].smallEnd,64000);
 assert.equal(rows[0].bigEnd,176300);
 assert.equal(rows[0].rings,9000);
 assert.equal(rows[0].locks,700);
 assert.equal(rows[0].shells,18300);
 assert.equal(rows[0].bolts,36000);
 for(let i=0;i<4;i++){
  const r=rows[i];
  assert.equal(r.adjustedPiston+r.pins+r.rings+r.locks+r.smallEnd,plan.final[i]);
  assert.equal(r.bigEnd+r.shells+r.bolts,plan.rot[i]);
 }
 const html=renderToStaticMarkup(createElement(Report,{data,plan,reference:{customerName:"Example Customer",serial:"AB123"}}));
 for(const label of ['Example Customer','Matching summary','Within target','Above target','Piston','Wrist pin','Ring pack','Pin locks / buttons','Rod small end (calculated)','Bearing shell pair','Rod bolt set','Difference from lightest','Opposing-cylinder pair difference'])assert.ok(html.includes(label),label);
});
test('planned masses explicitly labeled and bolt-installed report never double counts bolts',()=>{
 const d=measuredFixture();d.rodBoltsIncluded=true;d.rods.forEach(r=>r.total=String(Number(r.total)+36));
 const {data,plan}=readSavedBuildBalance(encodeBuildBalance(d,'planned'));
 assert.ok(plan.delta.some(n=>n>0));const rows=components(data,plan);assert.ok(rows);
 for(let i=0;i<4;i++){
  assert.equal(rows[i].adjustedPiston,rows[i].barePiston-plan.delta[i]);
  assert.equal(rows[i].bolts,null);
  assert.equal(rows[i].bigEnd+rows[i].shells,plan.rot[i]);
 }
 const html=renderToStaticMarkup(createElement(Report,{data,plan}));
 assert.match(html,/Piston \(recorded\)/);assert.match(html,/Piston \(projected\)/);assert.match(html,/not post-adjustment measurements/);
 assert.match(html,/included in the measured rod weights/);assert.doesNotMatch(html,/>Rod bolt set</);
});
test('legacy hardware follows the actual saved assignment, not a v5 assumption',()=>{
 const d=measuredFixture();
 d.v=3;d.pairedPistonParts=false;d.hardware.forEach((h,i)=>h.locks=(.1*(i+1)).toFixed(1));d.rods.forEach(r=>r.small='64');
 const {data,plan}=readSavedBuildBalance(encodeBuildBalance(d,'baseline'));
 const rows=components(data,plan);
 assert.ok(rows);assert.equal(rows[0].rings,9000);assert.equal(rows[0].locks,100);assert.equal(rows[0].shells,18000);
 assert.equal(rows[0].bolts,null);
});
