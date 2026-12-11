import test from 'node:test';
import assert from 'node:assert/strict';
import {collectPages,feedPath,supplierFields} from '../base44/shared/turn14FeedSync.ts';
import {turn14Request} from '../base44/shared/turn14.ts';
test('documented paths and mandatory delta windows',()=>{
 assert.equal(feedPath('items',2,'83'),'/v1/items/brand/83?page=2');
 assert.equal(feedPath('pricing',3,'83'),'/v1/pricing/brand/83?page=3');
 assert.equal(feedPath('inventory',2,'83'),'/v1/inventory/brand/83?page=2');
 assert.equal(feedPath('inventory',2,'',true),'/v1/inventory/updates?page=2&minutes=60');
 assert.equal(feedPath('items',2,'',true),'/v1/items/updates?page=2&days=1');
 assert.throws(()=>feedPath('pricing',1,'',true));
 assert.throws(()=>feedPath('items',2,'../checkout'));
});
test('2,200 items need 3 requests, not one per product',async()=>{
 const calls=[], seen=[];
 const stats=await collectPages({feed:'items',brands:['83','83'],request:async path=>{
  calls.push(path); const p=Number(path.at(-1));
  return {meta:{total_pages:3},data:Array.from({length:p<3?1000:200},(_,i)=>({id:(p-1)*1000+i}))};
 },accept:r=>seen.push(r.id)});
 assert.equal(seen.length,2200);assert.equal(new Set(seen).size,2200);
 assert.equal(calls.length,3);assert.deepEqual(stats,{pages:3,rows:2200});
});
test('powersports requires confirmed boolean flag',async()=>{
 const selected=[];
 await collectPages({feed:'items',powersports:true,request:async()=>({meta:{total_pages:1},data:[true,false,'true',null].map((x,i)=>({id:i,attributes:{powersports_indicator:x}}))}),accept:r=>selected.push(r.id)});
 assert.deepEqual(selected,[0]);
});
test('page or upstream failure ends immediately without retry',async()=>{
 const calls=[];
 await assert.rejects(collectPages({feed:'inventory',brands:['83','84'],request:async path=>{
  calls.push(path);
  if(calls.length===2)throw Error('429');
  return {meta:{total_pages:2},data:[]};
 },accept:()=>{}}),/429/);
 assert.equal(calls.length,2);assert.match(calls.at(-1),/83\?page=2/);
 await assert.rejects(collectPages({feed:'pricing',request:async()=>({data:[]}),accept:()=>{}}),/pagination/);
 await assert.rejects(collectPages({feed:'pricing',maxPages:1,request:async()=>({meta:{total_pages:2},data:[]}),accept:()=>{}}),/budget/);
});
test('prices and warehouse counts update only their own supplier fields',()=>{
 assert.deepEqual(supplierFields('pricing',{attributes:{purchase_cost:10,has_map:true,can_purchase:false,pricelists:[{name:'map',price:12}]}}),
   {turn14_purchase_cost:10,turn14_map_price:12,turn14_can_purchase:false});
 assert.deepEqual(supplierFields('inventory',{attributes:{inventory:{'01':3,'04':0}}}),{turn14_available_quantity:3});
 assert.throws(()=>supplierFields('pricing',{attributes:{purchase_cost:null,has_map:false}}),/Invalid/);
 assert.throws(()=>supplierFields('inventory',{attributes:{inventory:{'01':null}}}),/Invalid/);
 assert.throws(()=>supplierFields('inventory',{attributes:{}}),/Missing/);
});
test('strict client counts auth and page calls, never follows redirect, aborts on non-200',async()=>{
 const originalFetch=globalThis.fetch; const deno=globalThis.Deno; const seen=[];
 globalThis.Deno={env:{get:()=>'mock'}};
 globalThis.fetch=async(url,init)=>{
  assert.equal(new URL(url).hostname,'apitest.turn14.com');
  assert.equal(init.redirect,'manual');
  return url.endsWith('/token')?Response.json({access_token:'mock',expires_in:3600}):new Response('',{status:201});
 };
 try{
  await assert.rejects(turn14Request('/v1/items/brand/83?page=1','GET',undefined,{strict200:true,onRequest:p=>seen.push(p)}),/HTTP 201/);
  assert.deepEqual(seen,['/v1/token','/v1/items/brand/83?page=1']);
 }finally{globalThis.fetch=originalFetch;globalThis.Deno=deno;}
});

test('inventory delta uses the same overlap window on every page',async()=>{
 const paths=[];
 await collectPages({feed:'inventory',delta:true,minutes:480,request:async p=>{paths.push(p);return {meta:{total_pages:2},data:[]};},accept:()=>{}});
 assert.deepEqual(paths,['/v1/inventory/updates?page=1&minutes=480','/v1/inventory/updates?page=2&minutes=480']);
 assert.throws(()=>feedPath('inventory',1,'',true,90));
});
