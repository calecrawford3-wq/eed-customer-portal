import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEstimateLeaseGateway } from './gateway.mjs';

const estimateId = 'abc123456789012345678901';
const session = '10000000-0000-4000-8000-000000000000';
const estimate = { id:estimateId, status:'draft', notes:'internal', updated_date:'1' };
const admin = { id:'verified-staff', email:'STAFF@example.test', full_name:'Verified Staff',role:'admin' };
const request = body => new Request('https://example.test/internal-gateway',{method:'POST',body:JSON.stringify(body)});
function setup({user=admin, hr=[], unavailable=false, fail=false, initial=estimate}={}) {
  let current = initial;
  let entityReads = 0;
  let updates = 0;
  const api = {
    auth:{me:async()=>user},
    asServiceRole:{entities:{
      HRWorker:{filter:async(query)=>query.email==='staff@example.test'?hr:[]},
      Estimate:{
        filter:async()=>{entityReads++; return [current];},
        updateMany:async(_query,{$set})=>{updates++;if(fail)throw Error('comms failure');current={...current,...$set,updated_date:'2'};return {updated:1};},
      },
    }},
  };
  const gateway=makeEstimateLeaseGateway({authenticatedClient:async()=>api,enabled:()=>!unavailable,nonce:()=>'server-nonce',clock:()=>10000});
  return {gateway, result:()=>({entityReads,updates,current})};
}
const acquire = {estimateId,session,action:'acquire',actor:{id:'forged'},nonce:'forged'};
test('the uninstalled/default-off gateway and unauthorized/terminated identities do not read Estimate or update it',async()=>{
  for(const opts of [{unavailable:true},{user:null},{user:{...admin,role:'user'}},{hr:[{status:'terminated'}]},{hr:[{status:'active'},{status:'active'}]}]){
    const f=setup(opts);
    assert.ok([403,404].includes((await f.gateway(request(acquire))).status));
    assert.equal(f.result().entityReads,0);
    assert.equal(f.result().updates,0);
  }
});
test('gateway derives writer identity and server nonce/time and does not expose them to nonholders',async()=>{
  const f=setup();
  const result=await f.gateway(request(acquire));
  assert.equal(result.status,200);
  const body=await result.json();
  assert.equal(body.status,'acquired');
  assert.equal(body.baseline.staff_edit_lease,undefined);
  assert.equal(body.activity,'server-nonce');
  assert.equal(f.result().current.staff_edit_lease.holder,'verified-staff');
  const observer=await f.gateway(request({...acquire,action:'observe',session:'20000000-0000-4000-8000-000000000000'}));
  assert.equal(observer.status,423);
  const seen=await observer.json();
  assert.equal(seen.presence.editor,'Verified Staff');
  assert.equal(seen.presence.lastActivity,10000);
  assert.equal(seen.presence.session,undefined);
  assert.equal(seen.activity,undefined);
  assert.equal(seen.baseline,undefined);
  assert.equal(f.result().updates,1);
});
test('gateway does not permit lifecycle changes or confirm a write on network failure',async()=>{
  const issued=setup({initial:{...estimate,status:'sent'}});
  assert.equal((await issued.gateway(request(acquire))).status,409);
  assert.equal(issued.result().updates,0);
  const failed=setup({fail:true});
  const unconfirmed=await failed.gateway(request(acquire));
  assert.equal(unconfirmed.status,503);
  assert.deepEqual(await unconfirmed.json(),{status:'unconfirmed'});
});
