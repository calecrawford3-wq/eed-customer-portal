import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizePartPlan, orderQuantity, checklistKey, documentPartRows, estimatePartsProfit } from '../src/lib/documentPartPlan.js';
const part=(id, quantity, unit_cost, shipping_cost=0)=>({part_id:id,item_name:id,quantity,unit_cost,shipping_cost});
const covered=(id,quantity)=>({part_key:'id:'+id,quantity});
test('marking stock or purchased quantities changes spend left, not full landed parts cost',()=>{
  const lines=[part('seal',4,10,2),part('bearing',2,15)];
  const result=summarizePartPlan(lines,[covered('seal',2),covered('bearing',2)]);
  assert.equal(result.fullCost,78);
  assert.equal(result.coveredCost,54);
  assert.equal(result.remainingCost,24);
  assert.equal(result.breakdown[0].remaining,2);
  assert.equal(result.breakdown[1].remaining,0);
  assert.equal(lines[0].quantity,4);
});
test('duplicates and kit components share one stock quantity, and the kit cost is not double counted',()=>{
  const lines=[part('bolt',2,3),{item_name:'Kit',is_kit:true,quantity:2,unit_cost:20,kit_components:[
    {part_id:'bolt',name:'bolt',quantity:3,unit_cost:2},{part_id:'cap',name:'cap',quantity:1,unit_cost:4},
  ]}];
  const result=summarizePartPlan(lines,[covered('bolt',4)]);
  assert.deepEqual(result.breakdown.map(r=>[r.partId,r.required,r.cost,r.remaining]), [['bolt',8,30,4],['cap',2,16,2]]);
  assert.equal(result.fullCost,46);
  assert.equal(result.remainingCost,31);
});
test('cost allocation conserves a kit price that divides unevenly',()=>{
  const result=summarizePartPlan([{item_name:'Kit',is_kit:true,quantity:1,unit_cost:100,kit_components:['one','two','three'].map(id=>({part_id:id,name:id,quantity:1,unit_cost:1}))}]);
  assert.equal(result.fullCost,100);
});
test('optional add-ons, credits and zero quantities do not create purchasing demand',()=>{
  const selected=documentPartRows([part('zero',0,100),{...part('credit',1,99),is_core_credit:true}],[
    {selection_state:'preselected',line_items:[part('bought',2,10)]},
    {selection_state:'optional',line_items:[part('not-selected',1,40)]},
  ]);
  const result=summarizePartPlan(selected,[covered('bought',50)]);
  assert.equal(result.breakdown.length,1);
  assert.equal(result.breakdown[0].covered,2);
  assert.equal(result.remainingCost,0);
});
test('blank costs are flagged, and the purchasing modes never order checked-off units',()=>{
  assert.equal(summarizePartPlan([part('missing',1,0)]).breakdown[0].missingCost,true);
  assert.equal(orderQuantity(8,6,1,'all'),2);
  assert.equal(orderQuantity(8,6,6,'shortages'),2);
  assert.equal(orderQuantity(8,2,6,'shortages'),2);
  assert.equal(orderQuantity(8,8,0,'shortages'),0);
});
test('converted invoices share a saved estimate checklist while standalone and combined invoices do not',()=>{
  assert.equal(checklistKey('estimate','e1'),'estimate:e1');
  assert.equal(checklistKey('invoice','i1','e1',false),'estimate:e1');
  assert.equal(checklistKey('invoice','i1','e1',true),'invoice:i1');
  assert.equal(checklistKey('invoice','i1'),'invoice:i1');
  assert.equal(checklistKey('estimate',''),'');
});

test('covering parts improves cash left after purchasing but not profit after all parts',()=>{
  const doc={subtotal:1000,discount_amount:100,applied_credits:25,tax_amount:79,shipping_cost:20,amount_paid:400};
  const lines=[part('valves',4,50)];
  const before=estimatePartsProfit(doc,summarizePartPlan(lines));
  const after=estimatePartsProfit(doc,summarizePartPlan(lines,[covered('valves',3)]));
  assert.deepEqual(before,{revenue:875,profitAfterAllParts:675,afterRemainingPartsSpend:675});
  assert.deepEqual(after,{revenue:875,profitAfterAllParts:675,afterRemainingPartsSpend:825});
});
test('the profit views can show a loss and do not include tax, shipping or deposits',()=>{
  const doc={subtotal:100,discount_amount:10,tax_amount:10,shipping_cost:10,amount_paid:100};
  const plan=summarizePartPlan([part('kit',1,150)],[covered('kit',1)]);
  assert.deepEqual(estimatePartsProfit(doc,plan),{revenue:90,profitAfterAllParts:-60,afterRemainingPartsSpend:90});
});
