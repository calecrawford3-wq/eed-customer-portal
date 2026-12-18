import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseManualQuestion, searchManuals, suggestManualMetadata, resolveManualCoverage} from '../src/lib/shop-manual-search.js';
import {canStaffVisit, STAFF_SAFE_WORKSPACE_PAGES} from '../src/lib/staff-page-permissions.js';
const manuals = [
  {id:'r6-late',engine:'r6',firstYear:2017,lastYear:2020,pages:[
    {number:2,text:'Cylinder head cover bolts\nExample 10 N·m'},
    {number:5,text:'Cylinder head bolts\nStage A: example 25 N·m\nStage B: turn by the specified angle. Use the numbered sequence.'},
    {number:6,text:'Use the cold valve clearance table for intake and exhaust.'}]},
  {id:'r6-early',engine:'r6',firstYear:2006,lastYear:2016,pages:[{number:11,text:'Cylinder head bolts\nExample 38 N·m'}]},
  {id:'suzuki',engine:'gsxr600',firstYear:2007,lastYear:2011,pages:[{number:4,text:'Cylinder head bolts\nExample 22 N·m'}]},
];
test('natural language selects exact Yamaha document range and ranks cylinder head before cover',()=>{
  const answer = searchManuals(manuals,'What’s the head torque specs for a 2018 Yamaha Y Z F R six?');
  assert.equal(answer.hits[0].manual.id,'r6-late');
  assert.equal(answer.hits[0].page,5);
  assert.match(answer.hits[0].excerpt,/Stage A: example 25 N·m/);
  assert.ok(answer.hits.every(h=>h.manual.id==='r6-late'));
});
test('no wrong-engine answer, guessing years, conflict, or unsupported model substitution',()=>{
  assert.equal(searchManuals(manuals,'Yamaha R6 head torque').hits.length,0);
  assert.equal(searchManuals(manuals,'2018 Yamaha R6 head torque',{year:2008}).hits.length,0);
  assert.equal(searchManuals(manuals,'2018 Yamaha R1 head torque').hits.length,0);
  assert.equal(searchManuals(manuals,'2014 Suzuki head torque').hits.length,0);
  assert.equal(searchManuals(manuals,'2018 Yamaha AND Suzuki head torque').hits.length,0);
});
test('typed searches, model aliases, file suggestions, explicit staff access',()=>{
  assert.equal(searchManuals(manuals,'valve clearance',{engine:'r6',year:2019}).hits[0].page,6);
  assert.equal(parseManualQuestion('2009 G S X R six hundred head torque').engine,'gsxr600');
  assert.deepEqual(suggestManualMetadata('Yamaha_YZF-R6_service_2017-2020.pdf'),{engine:'r6',firstYear:'2017',lastYear:'2020'});
  assert.equal(canStaffVisit('ShopManuals',[]),false);
  assert.equal(canStaffVisit('ShopManuals',['ShopManuals']),true);
  assert.ok(STAFF_SAFE_WORKSPACE_PAGES.includes('ShopManuals'));
});

test('through current stores a confirmed endpoint; blanks still mean a single model year',()=>{
  const single = resolveManualCoverage({firstYear:'2017',lastYear:''},2026);
  assert.deepEqual(single,{firstYear:2017,lastYear:2017});
  const current = resolveManualCoverage({firstYear:'2017',lastYear:'2020',throughCurrent:true},2026);
  assert.deepEqual(current,{firstYear:2017,lastYear:2026});
  assert.equal(resolveManualCoverage({firstYear:'2027',throughCurrent:true},2026),null);
  const manual = {...manuals[0], ...current};
  assert.ok(searchManuals([manual],'2026 R6 head torque').hits.length);
  assert.equal(searchManuals([manual],'2027 R6 head torque').hits.length,0);
});

test('matches the spoken Suzuki question to assembly and units, not exact query words or cover fasteners',()=>{
  const source = [{id:'suzuki-2024-test', engine:'gsxr600',firstYear:2024,lastYear:2024,pages:[
    {number:2,text:'Cylinder head cover bolts\nTightening torque: 9 N·m'},
    {number:3,text:'CYLINDER HEAD INSTALLATION\nFit the head to the cylinder. Tighten the M10 bolts in numerical order.\nInitial: 25 N·m. Then turn each bolt an additional 60°.'},
    {number:4,text:'Cylinder head removal\nLoosen the bolts in stages.'},
  ]}];
  const answer=searchManuals(source,'What are the torque specs for a Suzuki 2024 cylinder head?');
  assert.equal(answer.year,2024);
  assert.equal(answer.engine,'gsxr600');
  assert.equal(answer.topicLabel,'Cylinder head fasteners');
  assert.deepEqual(answer.hits.map(h=>h.page),[3]);
  assert.match(answer.hits[0].excerpt,/Initial: 25 N·m/);
  assert.match(answer.hits[0].excerpt,/additional 60°/);
  assert.equal(searchManuals(source,'2023 Suzuki cylinder head torque').hits.length,0);
  assert.equal(searchManuals([ {...source[0],pages:[source[0].pages[0]]} ],'2024 Suzuki head torque').hits.length,0);
  assert.equal(searchManuals(source,'2024 Suzuki valve cover torque').hits[0].page,2);
});
test('finds a torque table without the word torque and recognizes a safe cross-page continuation',()=>{
  const source=[{id:'fixture',engine:'gsxr600',firstYear:2024,lastYear:2024,pages:[
    {number:10,text:'ITEM   N·m   kgf-m   lb-ft\nCyl. head mounting bolts M10   25  2.5 18'},
    {number:11,text:'ENGINE ASSEMBLY\nInstall the cylinder head. Check the dowels are in place.'},
    {number:12,text:'First stage: tighten the M10 bolts to 25 N·m in the numbered sequence, then turn 60°.'},
  ]}];
  const answer=searchManuals(source,'2024 Suzuki head bolt torque');
  assert.equal(answer.hits[0].page,10);
  assert.ok(answer.hits.some(h=>h.page===12&&h.continuation));
  assert.ok(!searchManuals([{...source[0],pages:[{number:11,text:'Cylinder head cover. Install new cover gasket.'},source[0].pages[2]]}],'2024 Suzuki head torque').hits.length);
});
test('maps shop terms like lash and oil fill to the relevant manual sections',()=>{
  const source=[{...manuals[0],pages:[
    {number:1,text:'Tappet clearance\nCheck cold with a feeler gauge. Intake and exhaust specifications follow.'},
    {number:2,text:'Engine oil quantity\nWith oil filter replacement: fixture 2.5 L.'}]}];
  assert.equal(searchManuals(source,'What is valve lash on a 2018 R6?').hits[0].page,1);
  assert.equal(searchManuals(source,'How much oil do I need for a 2018 R6?').hits[0].page,2);
});
