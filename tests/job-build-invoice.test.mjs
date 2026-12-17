import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveJobBuildInvoice } from '../src/lib/jobBuildInvoice.js';
const job = { id:'job', customer_id:'customer', build_id:'build', estimate_id:'estimate', invoice_ids:['i1'] };
const build = { id:'build', customer_id:'customer' };
const i1 = { id:'i1', invoice_number:'INV-326519', customer_id:'customer', estimate_id:'estimate', build_id:'', status:'sent' };
const i2 = { ...i1, id:'i2', invoice_number:'INV-2' };
test('recognizes the existing invoice linked to the job even though its build ID is blank',()=>{
  assert.equal(resolveJobBuildInvoice({job,build,invoices:[i1]}),i1);
});
test('ignores void, archived, wrong-customer and wrong-build invoices',()=>{
  for(const changes of [{status:'void'}, {archived:true}, {customer_id:'elsewhere'}, {build_id:'elsewhere'}]){
    assert.equal(resolveJobBuildInvoice({job,build,invoices:[{...i1,...changes}]}),null);
  }
});
test('uses the estimate invoice or an exact build match when uniquely established, otherwise leaves blank',()=>{
  const multi = {...job,invoice_ids:['i1','i2']};
  assert.equal(resolveJobBuildInvoice({job:multi,build,invoices:[i1,i2]}),null);
  assert.equal(resolveJobBuildInvoice({job:multi,build,estimate:{id:'estimate',invoice_id:'i1'},invoices:[i2,i1]}),i1);
  const direct = {...i2,build_id:'build'};
  assert.equal(resolveJobBuildInvoice({job:multi,build,invoices:[i1,direct]}),direct);
});
test('never autofills a superseded member unless the combined invoice is explicitly linked',()=>{
  const member = {...i1,combined_parent_id:'parent'};
  const parent = {...i2,id:'parent',is_combined:true,estimate_id:''};
  assert.equal(resolveJobBuildInvoice({job,build,invoices:[member,parent]}),null);
  assert.equal(resolveJobBuildInvoice({job:{...job,invoice_ids:['i1','parent']},build,invoices:[member,parent]}),parent);
});
