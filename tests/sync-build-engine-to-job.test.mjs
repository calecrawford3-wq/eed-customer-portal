import test from 'node:test';
import assert from 'node:assert/strict';
import {syncBuildEngineToJob} from '../src/lib/syncBuildEngineToJob.js';
const build = {id:'build',customer_engine_id:'engine',customer_id:'customer'};
function setup(extra={}) {
  const writes=[];
  const job={id:'job',build_id:'build',customer_id:'customer',...extra};
  return {writes,entities:{
    Job:{filter: async q => q.build_id ? [job] : [],get: async () => job,update: async (...args) => writes.push(args)},
    CustomerEngine:{get: async () => ({id:'engine',customer_id:'customer',platform_id:'platform'})},
    Estimate:{get:async () => ({id:'estimate',customer_engine_id:''})},
  }};
}
test('links blank job without changing stage or check-in', async()=>{
 const {entities,writes}=setup({stage:'assembly',estimate_id:'estimate'});
 assert.equal(await syncBuildEngineToJob(entities,build,'job'),'job');
 assert.deepEqual(writes,[['job',{customer_engine_id:'engine',platform_id:'platform'}]]);
});
test('preserves different existing engine',async()=>{
 const {entities,writes}=setup({customer_engine_id:'other'});
 await assert.rejects(syncBuildEngineToJob(entities,build),/already linked/);
 assert.deepEqual(writes,[]);
});
test('refuses if another open job already has engine',async()=>{
 const {entities,writes}=setup();
 const filter=entities.Job.filter;
 entities.Job.filter=async q=>q.customer_engine_id?[{id:'other'}]:filter(q);
 await assert.rejects(syncBuildEngineToJob(entities,build),/another open job/);
 assert.deepEqual(writes,[]);
});
