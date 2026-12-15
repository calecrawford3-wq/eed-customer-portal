import {supplierPartEligibility,normalizeTurn14CheckoutQuote,supplierShippingCharge} from './websiteSupplierCheckout.ts';
const rows=(result:any):any[]=>Array.isArray(result)?result:result?.items||[];
const root='https://api.turn14.com';
const approvedOrigin=/^https:\/\/(?:www\.)?eliteenginedevelopment\.com$/i;
const lower48Launch=/^(AL|AZ|AR|CA|CO|CT|DE|DC|FL|GA|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$/;
export const supplierCheckoutEnabled=()=>Deno.env.get('EED_TURN14_CHECKOUT_ENABLED')==='true';
export function reviewedSupplierStock(part:any, snapshot:any, quantity=1){
 const record=snapshot?.byPart.get(String(part?.id??''));
 return supplierCheckoutEnabled()&&part?.website_supplier_checkout_reviewed===true&&part?.website_quote_only===true&&
  supplierPartEligibility(part,record,snapshot?.checkedAt,quantity).eligible;
}
export async function readReviewedSupplierStock(svc:any) {
 try{
  const check=rows(await svc.entities.Turn14StoreStockCheck.filter({status:'success'},'-finished_at',1))[0];
  if(!check)return null;
  const items=JSON.parse(check.summary||'{}')?.records;
  if(!Array.isArray(items))return null;
  return {checkedAt:check.finished_at,byPart:new Map(items.map((r:any)=>[String(r.partId),r]))};
 }catch{return null;}
}
const itemsFor=(lines:any[])=>lines.map((l:any)=>({itemId:String(l.itemId),quantity:Number(l.quantity)})).sort((a,b)=>a.itemId.localeCompare(b.itemId));
const addrFor=(a:any)=>[a.line1,a.line2,a.city,String(a.state??'').toUpperCase(),a.postal_code,String(a.country??'').toUpperCase()].map(x=>String(x??'').trim());
export function supplierCheckoutKey(lines:any[],address:any,subtotalCents:number){
 return JSON.stringify({items:itemsFor(lines),address:addrFor(address),subtotalCents});
}
const destinationCleared=(lines:any[],state:string)=>lines.every((line:any)=>Array.isArray(line.allowedStates)?line.allowedStates.includes(state):state!=='CA');
export function matchingSupplierEvidence(stored:any,lines:any[],address:any,subtotalCents:number){
 const age=Date.now()-Date.parse(String(stored?.createdAt??''));
 return supplierCheckoutEnabled()&&destinationCleared(lines,String(address?.state??'').trim().toUpperCase())&&Number.isFinite(age)&&age>=0&&age<5*60_000&&
   stored?.fingerprint===supplierCheckoutKey(lines,address,subtotalCents)&&
   Number.isSafeInteger(stored.shippingCents)&&stored.shippingCents>=0&&Array.isArray(stored.shippingIds)&&stored.shippingIds.length>0;
}

export async function checkoutSupplierQuote({svc,req,ref,buyer,address,lines,subtotalCents,settings}:any){
 if(!supplierCheckoutEnabled()||!approvedOrigin.test(req.headers.get('origin')||''))return {error:'Shipping checkout is not available here.',status:403};
 const [line1,line2,city,state,zip,country]=addrFor(address);
 if(country!=='US'||!lower48Launch.test(state)||!line1||!city||!/^\d{5}(-\d{4})?$/.test(zip)||/\bP\.?\s*O\.?\s+Box\b/i.test(line1))return {error:'Online shipping is not available for this address. Contact Elite for help.',status:409};
 if(!destinationCleared(lines,state))return {error:'An item in this cart cannot be sold to the selected state. Your card wasn’t charged.',status:409};
 const wanted=itemsFor(lines);
 if(!wanted.length||wanted.length>12||new Set(wanted.map(x=>x.itemId)).size!==wanted.length)return {error:'Please separate this cart into smaller orders.',status:409};
 const gateEntity=svc.entities.WebsiteSupplierQuoteGate;
 const gates=rows(await gateEntity.filter({key:'global'},'id',2));
 const tooBusy={error:'Shipping checks are temporarily busy. Please try again in a moment.',status:429};
 if(gates.length!==1)return {error:'Online shipping is not yet configured.',status:503};
 const gate=gates[0],lock=crypto.randomUUID(),now=new Date().toISOString();
 await gateEntity.updateMany({id:gate.id,$or:[{hold_until:{$lte:now}},{hold_until:''},{hold_until:null},{hold_until:{$exists:false}}]},{$set:{lock,hold_until:new Date(Date.now()+35000).toISOString()}});
 const recheck=await gateEntity.get(gate.id);
 if(recheck?.lock!==lock)return tooBusy;
 const attempts=svc.entities.WebsiteSupplierQuoteAttempt;
 let phase='admission',attempt:any;
 try{
  const before=new Date(Date.now()-60_000).toISOString(),lockout=new Date(Date.now()-30*60_000).toISOString();
  const buyerKey=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(buyer.email)))].map(v=>v.toString(16).padStart(2,'0')).join('');
  const [globalRecent,ownRecent,blocked]=await Promise.all([
   attempts.filter({created_date:{$gte:before}},'-created_date',4),
   attempts.filter({buyer_key:buyerKey,created_date:{$gte:lockout}},'-created_date',3),
   attempts.filter({status:'rate_limited',created_date:{$gte:lockout}},'-created_date',1),
  ]);
  if(rows(globalRecent).length>=4||rows(ownRecent).length>=3||rows(blocked).length)return tooBusy;
  attempt=await attempts.create({buyer_key:buyerKey,status:'started'});
  phase='auth';
  const id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID'),secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET');
  const client_id=id&&secret?id:Deno.env.get('TURN14_CLIENT_ID'),client_secret=id&&secret?secret:Deno.env.get('TURN14_CLIENT_SECRET');
  if(!client_id||!client_secret)throw Error('Missing wholesale checkout authentication');
  const response=await fetch(root+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
  if(response.status!==200)throw Error('HTTP '+response.status);
  const token=(await response.json()).access_token;
  if(typeof token!=='string'||!token)throw Error('No token');
  phase='quote';
  const receiving=rows(await svc.entities.AppSettings.filter({key:'global'}))[0]||{};
  const email=String(receiving.turn14_receiving_email||'').trim(),phone=String(receiving.turn14_receiving_phone||'').trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||phone.replace(/\D/g,'').length<10)throw Error('Missing verified shop receiving contact');
  const quote=await fetch(root+'/v1/quote',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({data:{environment:'production',po_number:ref,sales_source:2,locations:[{location:'default',combine_in_out_stock:false,items:wanted.map(x=>({item_identifier:x.itemId,item_identifier_type:'item_id',quantity:x.quantity}))}],recipient:{name:buyer.name,company:'',address:line1,address_2:line2,city,state,zip,country,email_address:email,phone_number:phone,is_shop_address:false}}}),redirect:'manual',signal:AbortSignal.timeout(11000)});
  if(quote.status!==200) throw Error('HTTP '+quote.status);
  const validated=normalizeTurn14CheckoutQuote(await quote.json(),wanted);
  const paid=supplierShippingCharge({itemSubtotalCents:subtotalCents,landedCostCents:validated.landedCostCents,carrierCents:validated.carrierCents,freeThresholdCents:settings.freeThresholdCents,state,eligibleForPromotion:lines.every((r:any)=>r.freeShippingEligible===true)});
  await attempts.update(attempt.id,{status:'quoted'});
  return {evidence:{...validated,shippingCents:paid.shippingCents,createdAt:new Date().toISOString(),fingerprint:supplierCheckoutKey(lines,address,subtotalCents)}};
 }catch(e){
  const failure=String((e as Error)?.message||'unknown');
  const throttled=failure==='HTTP 429';
  if(attempt?.id)await attempts.update(attempt.id,{status:throttled?'rate_limited':'stopped',reason:phase+': '+failure.slice(0,100)}).catch(()=>{});
  return {error:'We couldn’t verify shipping for this order. Your card wasn’t charged.',status:throttled?429:409};
 }finally{await gateEntity.updateMany({id:gate.id,lock},{$set:{lock:'',hold_until:''}}).catch(()=>{});}
}
