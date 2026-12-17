import {assertEquals,assertThrows} from 'jsr:@std/assert';
import {AG1601_ITEM_ID,AG1601_PART_ID,normalizeTurn14CheckoutQuote,turn14BatteryGroundCodes} from '../base44/shared/websiteSupplierCheckout.ts';
import {checkoutSupplierQuote,matchingSupplierEvidence} from '../base44/shared/websiteSupplierCheckoutLive.ts';

const methods={data:[{id:'33',attributes:{name:'FedEx 2 Day'}},{id:'13',attributes:{name:'FedEx Ground Home Delivery'}},{id:'14',attributes:{shipping_description:'UPS Ground'}},{id:'15',attributes:{name:'Ground Saver'}}]};
const rates=[{shipping_code:33,shipping_quote_id:777,cost:7},{shipping_code:13,shipping_quote_id:778,cost:42.60}];
const needs=[{itemId:AG1601_ITEM_ID,quantity:1}];
const makeQuote=(shipping:any[])=>({data:{id:300,attributes:{shipment:[{type:'in_stock',shipping,items:[{item_id:AG1601_ITEM_ID,quantity:1,unit_price:180.02,core_charge:0,line_total:180.02}]}]}}});
Deno.test('a battery requires an explicitly recognized ground option in its live quote',()=>{
 const ground=turn14BatteryGroundCodes(methods);
 assertEquals([...ground],['13','14']);
 assertEquals(normalizeTurn14CheckoutQuote(makeQuote(rates),needs,ground).shippingIds,['778']);
 assertThrows(()=>normalizeTurn14CheckoutQuote(makeQuote([rates[0]]),needs,ground));
 assertThrows(()=>normalizeTurn14CheckoutQuote(makeQuote(rates),needs,new Set()));
 const missingPrice={shipping_code:13,shipping_quote_id:778};
 const fallback=normalizeTurn14CheckoutQuote(makeQuote([missingPrice]),needs,ground);
 assertEquals(fallback.carrierCents,2378);
 assertEquals(fallback.carrierCostEstimated,true);
 assertEquals(normalizeTurn14CheckoutQuote(makeQuote([{...missingPrice,cost:0}]),needs,ground).carrierCents,0);
 assertThrows(()=>normalizeTurn14CheckoutQuote(makeQuote([missingPrice]),needs));
 assertThrows(()=>normalizeTurn14CheckoutQuote(makeQuote([{shipping_code:13}]),needs,ground));
 assertThrows(()=>normalizeTurn14CheckoutQuote(makeQuote([{...missingPrice,cost:'unknown'}]),needs,ground));
});
Deno.test('battery ground is free at threshold but not if freight erases margin; no quote on a mixed cart',async()=>{
 const env=['EED_TURN14_CHECKOUT_ENABLED','TURN14_PRODUCTION_CLIENT_ID','TURN14_PRODUCTION_CLIENT_SECRET'];
 const old=env.map(k=>Deno.env.get(k));env.forEach((k,i)=>Deno.env.set(k,['true','battery-test','fake'][i]));
 const prior=globalThis.fetch;const calls:string[]=[];let cost:number|undefined=42.60;
 globalThis.fetch=async input=>{
  const p=new URL(String(input)).pathname;calls.push(p);
  if(p==='/v1/token')return Response.json({access_token:'battery-mock',expires_in:600});
  if(p==='/v1/shipping')return Response.json(methods);
  return Response.json(makeQuote([rates[0],{...rates[1],cost}]));
 };
 let gate:any={id:'gate',lock:'',hold_until:''};
 const svc={entities:{
  WebsiteSupplierQuoteGate:{filter:async()=>[gate],get:async()=>gate,updateMany:async(_:any,v:any)=>{gate={...gate,...v.$set}}},
  WebsiteSupplierQuoteAttempt:{filter:async()=>[],create:async()=>({id:'attempt'}),update:async()=>({})},
 }};
 const req=new Request('https://eliteenginedevelopment.com',{headers:{origin:'https://eliteenginedevelopment.com'}});
 const address={line1:'175 E 2nd St',city:'Tulsa',state:'OK',postal_code:'74103',country:'US'};
 const lines=[{...needs[0],partId:AG1601_PART_ID,batteryGround:true}];
 const args={req,svc,buyer:{name:'Preview Only',email:'preview@example.com'},ref:'EC-TESTBATTERY0',address,lines,subtotalCents:28999,settings:{freeThresholdCents:25000,supplierReceivingEmail:'shop@example.com',supplierReceivingPhone:'9185550100'}};
 try{
  assertEquals((await checkoutSupplierQuote({...args,subtotalCents:24999})).status,409);
  assertEquals((await checkoutSupplierQuote({...args,lines:[...lines,{itemId:'99',quantity:1}]})).status,409);
  assertEquals(calls,[]);
  const result=await checkoutSupplierQuote(args);
  assertEquals(calls,['/v1/token','/v1/shipping','/v1/quote']);
  assertEquals(result.evidence && "shippingIds" in result.evidence ? result.evidence.shippingIds : undefined,['778']);
  assertEquals(result.evidence?.shippingCents,0);
  assertEquals(matchingSupplierEvidence(result.evidence,lines,address,28999),true);
  assertEquals(matchingSupplierEvidence({...result.evidence,kind:undefined},lines,address,28999),false);
  cost=undefined;
  const estimated=await checkoutSupplierQuote(args);
  assertEquals(estimated.evidence?.shippingCents,0);
  assertEquals(estimated.evidence&&'carrierCents' in estimated.evidence?estimated.evidence.carrierCents:undefined,2378);
  assertEquals(estimated.evidence&&'carrierCostEstimated' in estimated.evidence?estimated.evidence.carrierCostEstimated:undefined,true);
  cost=105;
  assertEquals((await checkoutSupplierQuote(args)).status,409);
 }finally{
  globalThis.fetch=prior;env.forEach((k,i)=>old[i]===undefined?Deno.env.delete(k):Deno.env.set(k,old[i]!));
 }
});
