import {assertEquals,assertMatch} from 'jsr:@std/assert';
import {checkoutSupplierQuote,matchingSupplierEvidence} from '../base44/shared/websiteSupplierCheckoutLive.ts';

Deno.test('shipping latency: cached token, shared contact, and no automatic retry on 401',async()=>{
 const initial=Deno.env.get('EED_TURN14_CHECKOUT_ENABLED'), oldFetch=globalThis.fetch;
 Deno.env.set('EED_TURN14_CHECKOUT_ENABLED','true');
 const oldId=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID'),oldSecret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET');
 Deno.env.set('TURN14_PRODUCTION_CLIENT_ID','fake-id');
 Deno.env.set('TURN14_PRODUCTION_CLIENT_SECRET','fake-secret');
 let holder:any={id:'gate',hold_until:'',lock:''};
 const status:any[]=[];const timings:any[]=[];let contactReads=0,denyQuote=false;
 const svc={entities:{
  WebsiteSupplierQuoteGate:{filter:async()=>[holder],get:async()=>holder,updateMany:async(_filter:any,doc:any)=>{holder={...holder,...doc.$set};return {modified_count:1}}},
  WebsiteSupplierQuoteAttempt:{filter:async()=>[],create:async()=>({id:'attempt'}),update:async(_id:string,doc:any)=>{status.push(doc.status);timings.push(doc.timings);}},
  AppSettings:{filter:async()=>{contactReads++;throw Error('Unexpected extra contact read');}},
 }};
 const calls:string[]=[];
 globalThis.fetch=async(input,init)=>{
  const url=String(input);calls.push(url);
  if(url.endsWith('/v1/token'))return Response.json({access_token:'sandbox-mock',expires_in:3600});
  if(denyQuote)return new Response('',{status:401});
  const request=JSON.parse(String(init?.body));
  assertEquals(request.data.recipient.state,'OK');
  assertEquals(request.data.recipient.email_address,'shop@example.com');
  assertEquals(request.data.locations[0].items[0].quantity,1);
  return Response.json({data:{id:311,attributes:{shipment:[{type:'in_stock',shipping:[{shipping_code:27,shipping_quote_id:701,cost:12.93}],items:[{item_id:3048,quantity:1,unit_price:82.08,core_charge:0,line_total:82.08}]}]}}});
 };
 try{
  const req=new Request('https://eliteenginedevelopment.com/',{headers:{origin:'https://eliteenginedevelopment.com'}});
  const lines=[{itemId:'3048',quantity:1,allowedStates:['OK']}];
  const address={line1:'400 Civic Center',city:'Tulsa',state:'OK',postal_code:'74103',country:'US'};
  const args={svc,req,buyer:{name:'Preview Only',email:'preview@example.com'},ref:'EC-PREVIEWONLY1',address,lines,subtotalCents:10495,settings:{freeThresholdCents:25000,supplierReceivingEmail:'shop@example.com',supplierReceivingPhone:'9185550142'}};
  const restricted=await checkoutSupplierQuote({...args,address:{...address,state:'NY',postal_code:'10001'}});
  assertMatch(restricted.error!,/cannot be sold/);
  const california=await checkoutSupplierQuote({...args,address:{...address,state:'CA',postal_code:'90210'}});
  assertMatch(california.error!,/cannot be sold/);assertEquals(calls.length,0);
  const result=await checkoutSupplierQuote(args);
  assertEquals(calls.map(x=>new URL(x).pathname),['/v1/token','/v1/quote']);
  assertEquals(result.evidence?.shippingCents,2378);
  assertEquals(status,['quoted']);assertEquals(holder.lock,'');
  assertEquals(matchingSupplierEvidence(result.evidence,lines,address,10495),true);
  assertEquals(matchingSupplierEvidence(result.evidence,[{...lines[0],allowedStates:[]}],address,10495),false);
  assertEquals(matchingSupplierEvidence(result.evidence,lines,{...address,postal_code:'74047'},10495),false);
  assertEquals(matchingSupplierEvidence(result.evidence,lines,address,10995),false);
  await checkoutSupplierQuote({...args,ref:'second'});
  assertEquals(calls.map(x=>new URL(x).pathname),['/v1/token','/v1/quote','/v1/quote']);
  assertEquals(timings.map(x=>x.token_cached),[false,true]);assertEquals(contactReads,0);
  denyQuote=true;
  const denied=await checkoutSupplierQuote({...args,ref:'third'});
  assertEquals(denied.status,409);assertEquals(calls.length,4);
  denyQuote=false;
  const refreshed=await checkoutSupplierQuote({...args,ref:'fourth'});
  assertEquals(refreshed.evidence?.shippingCents,2378);
  assertEquals(calls.slice(-2).map(x=>new URL(x).pathname),['/v1/token','/v1/quote']);
  assertEquals(status,['quoted','quoted','stopped','quoted']);
  assertEquals(holder.lock,'');
 }finally{
  globalThis.fetch=oldFetch;
  for(const [key,value] of [['EED_TURN14_CHECKOUT_ENABLED',initial],['TURN14_PRODUCTION_CLIENT_ID',oldId],['TURN14_PRODUCTION_CLIENT_SECRET',oldSecret]])if(value===undefined)Deno.env.delete(key!);else Deno.env.set(key!,value);
 }
});
