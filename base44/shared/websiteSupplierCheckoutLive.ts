import {supplierPartEligibility,normalizeTurn14CheckoutQuote,supplierShippingCharge,turn14BatteryGroundCodes,AG1601_PART_ID,AG1601_ITEM_ID,DEFAULT_TURN14_GROUND_CENTS,turn14FlatRateHasMargin} from './websiteSupplierCheckout.ts';
import {MANUFACTURER_GROUND_CENTS,MANUFACTURER_GROUND_KIND,manufacturerGroundAddress} from './websiteManufacturerGround.ts';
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
 if(lines.some(l=>l.manualGround===true))return lines.length===1&&manufacturerGroundAddress(address)&&
   Number.isFinite(age)&&age>=0&&age<5*60_000&&stored?.kind===MANUFACTURER_GROUND_KIND&&
   stored.shippingCents===MANUFACTURER_GROUND_CENTS&&stored.fingerprint===supplierCheckoutKey(lines,address,subtotalCents);
 if(stored?.kind===MANUFACTURER_GROUND_KIND)return false;
 if(stored?.kind===backupGroundKind)return supplierCheckoutEnabled()&&
   approvedBackup(lines,String(address?.state??'').trim().toUpperCase(),subtotalCents)&&
   Number.isFinite(age)&&age>=0&&age<5*60_000&&stored.shippingCents===DEFAULT_TURN14_GROUND_CENTS&&
   stored.fingerprint===supplierCheckoutKey(lines,address,subtotalCents);
 if(lines.some(l=>l.batteryGround===true)){
  if(lines.length!==1||!batteryLine(lines[0])||stored?.kind!==batteryGroundKind||stored.shippingCents!==0)return false;
 }else if(stored?.kind===batteryGroundKind)return false;
 return supplierCheckoutEnabled()&&destinationCleared(lines,String(address?.state??'').trim().toUpperCase())&&Number.isFinite(age)&&age>=0&&age<5*60_000&&
   stored?.fingerprint===supplierCheckoutKey(lines,address,subtotalCents)&&
   Number.isSafeInteger(stored.shippingCents)&&stored.shippingCents>=0&&Array.isArray(stored.shippingIds)&&stored.shippingIds.length>0;
}

const batteryGroundKind='battery_verified_ground';
const backupGroundKind='warehouse_ground_manual';
function approvedBackup(lines:any[],state:string,subtotal:number){
 // Require one separately shipped, explicitly destination-reviewed warehouse line.
 const l=lines[0];
 return lines.length===1&&l?.batteryGround!==true&&l?.manualGround!==true&&
  String(l?.itemId)!==AG1601_ITEM_ID&&/^[1-9]\d{0,14}$/.test(String(l?.itemId??''))&&
  Array.isArray(l.allowedStates)&&l.allowedStates.includes(state)&&
  Number.isSafeInteger(l.quantity)&&l.quantity>=1&&l.quantity<=4&&
  Number.isSafeInteger(l.fallbackUnitCostCents)&&l.fallbackUnitCostCents>0&&
  turn14FlatRateHasMargin(subtotal,l.fallbackUnitCostCents*l.quantity);
}
function backupEvidence(lines:any[],address:any,subtotal:number){
 return {kind:backupGroundKind,shippingCents:DEFAULT_TURN14_GROUND_CENTS,carrierCostEstimated:true,createdAt:new Date().toISOString(),fingerprint:supplierCheckoutKey(lines,address,subtotal)};
}
const batteryLine=(l:any)=>l?.batteryGround===true&&l.partId===AG1601_PART_ID&&l.itemId===AG1601_ITEM_ID&&l.quantity===1;
let batteryCodes:{token:string;codes:Set<string>;validUntil:number}|null=null;
async function batteryGroundCodes(token:string){
 if(batteryCodes?.token===token&&batteryCodes.validUntil>Date.now())return batteryCodes.codes;
 const res=await fetch(root+'/v1/shipping',{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(res.status!==200)throw Error('HTTP '+res.status);
 const codes=turn14BatteryGroundCodes(await res.json());
 if(!codes.size)throw Error('No verified battery ground carriers');
 batteryCodes={token,codes,validUntil:Date.now()+300_000};
 return codes;
}
type CachedToken={clientId:string;secret:string;token:string;usableUntil:number};
let quoteToken:CachedToken|null=null;
async function getSupplierToken(clientId:string,secret:string){
 if(quoteToken?.clientId===clientId&&quoteToken.secret===secret&&Date.now()<quoteToken.usableUntil)
  return {token:quoteToken.token,cached:true};
 quoteToken=null;
 const started=Date.now();
 const response=await fetch(root+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id:clientId,client_secret:secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(response.status!==200)throw Error('HTTP '+response.status);
 const auth=await response.json();
 const token=auth?.access_token;
 if(typeof token!=='string'||!token)throw Error('No token');
 const expires=Number(auth?.expires_in);
 // Only reuse when the provider states the expiry. Keep a safety interval and a short cap.
 if(Number.isFinite(expires)&&expires>30)quoteToken={clientId,secret,token,usableUntil:started+Math.min(300_000,expires*1000-30_000)};
 return {token,cached:false};
}
const elapsed=(start:number)=>Math.max(0,Math.round(performance.now()-start));
const contactValid=(email:string,phone:string)=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)&&phone.replace(/\D/g,'').length>=10;

export async function checkoutSupplierQuote({svc,req,ref,buyer,address,lines,subtotalCents,settings}:any){
 if(lines.some((l:any)=>l.manualGround===true)){
  if(!approvedOrigin.test(req.headers.get('origin')||'')||lines.length!==1)return {error:'Shipping checkout is not available here.',status:403};
  if(!manufacturerGroundAddress(address))return {error:'An item in this cart cannot be shipped to the selected address. Your card wasn’t charged.',status:409};
  return {evidence:{kind:MANUFACTURER_GROUND_KIND,shippingCents:MANUFACTURER_GROUND_CENTS,createdAt:new Date().toISOString(),fingerprint:supplierCheckoutKey(lines,address,subtotalCents)}};
 }
 if(!supplierCheckoutEnabled()||!approvedOrigin.test(req.headers.get('origin')||''))return {error:'Shipping checkout is not available here.',status:403};
 const [line1,line2,city,state,zip,country]=addrFor(address);
 if(country!=='US'||!lower48Launch.test(state)||!line1||!city||!/^\d{5}(-\d{4})?$/.test(zip)||/\bP\.?\s*O\.?\s+Box\b/i.test(line1))return {error:'Online shipping is not available for this address. Contact Elite for help.',status:409};
 if(!destinationCleared(lines,state))return {error:'An item in this cart cannot be sold to the selected state. Your card wasn’t charged.',status:409};
 const battery=lines.some((l:any)=>l.batteryGround===true);
 if(battery&&(lines.length!==1||!batteryLine(lines[0])))return {error:'Please order one battery separately.',status:409};
 if(battery&&(subtotalCents<Math.max(25000,Number(settings.freeThresholdCents)||0)||!subtotalCents))return {error:'Battery shipping needs a separate review.',status:409};
 const canUseBackup=!battery&&approvedBackup(lines,state,subtotalCents);
 const wanted=itemsFor(lines);
 if(!wanted.length||wanted.length>12||new Set(wanted.map(x=>x.itemId)).size!==wanted.length)return {error:'Please separate this cart into smaller orders.',status:409};
 const started=performance.now();
 const timings:Record<string,number|boolean>={};
 const gateEntity=svc.entities.WebsiteSupplierQuoteGate;
 const gates=rows(await gateEntity.filter({key:'global'},'id',2));
 const tooBusy={error:'Shipping checks are temporarily busy. Please try again in a moment.',status:429};
 if(gates.length!==1)return {error:'Online shipping is not yet configured.',status:503};
 const gate=gates[0],lock=crypto.randomUUID(),now=new Date().toISOString();
 await gateEntity.updateMany({id:gate.id,$or:[{hold_until:{$lte:now}},{hold_until:''},{hold_until:null},{hold_until:{$exists:false}}]},{$set:{lock,hold_until:new Date(Date.now()+35000).toISOString()}});
 const recheck=await gateEntity.get(gate.id);
 if(recheck?.lock!==lock)return tooBusy;
 timings.gate_ms=elapsed(started);
 const attempts=svc.entities.WebsiteSupplierQuoteAttempt;
 let phase='admission',attempt:any;
 try{
  const admissionStarted=performance.now();
  const before=new Date(Date.now()-60_000).toISOString(),lockout=new Date(Date.now()-30*60_000).toISOString();
  const buyerKey=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(buyer.email)))].map(v=>v.toString(16).padStart(2,'0')).join('');
  const [globalRecent,ownRecent,blocked]=await Promise.all([
   attempts.filter({created_date:{$gte:before}},'-created_date',4),
   attempts.filter({buyer_key:buyerKey,created_date:{$gte:lockout}},'-created_date',3),
   attempts.filter({status:'rate_limited',created_date:{$gte:lockout}},'-created_date',1),
  ]);
  if(rows(globalRecent).length>=4||rows(ownRecent).length>=3||rows(blocked).length)return tooBusy;
  attempt=await attempts.create({buyer_key:buyerKey,status:'started'});
  timings.admission_ms=elapsed(admissionStarted);
  phase='auth';
  const id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID'),secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET');
  const client_id=id&&secret?id:Deno.env.get('TURN14_CLIENT_ID'),client_secret=id&&secret?secret:Deno.env.get('TURN14_CLIENT_SECRET');
  if(!client_id||!client_secret)throw Error('Missing wholesale checkout authentication');
  const authStarted=performance.now();
  const auth=await getSupplierToken(client_id,client_secret);
  const token=auth.token;
  timings.auth_ms=elapsed(authStarted); timings.token_cached=auth.cached;
  const groundCodes=battery?await batteryGroundCodes(auth.token):undefined;
  phase='quote';
  let email=String(settings.supplierReceivingEmail||'').trim(),phone=String(settings.supplierReceivingPhone||'').trim();
  if(!contactValid(email,phone)){
   const receiving=rows(await svc.entities.AppSettings.filter({key:'global'}))[0]||{};
   email=String(receiving.turn14_receiving_email||'').trim(); phone=String(receiving.turn14_receiving_phone||'').trim();
  }
  if(!contactValid(email,phone))throw Error('Missing verified shop receiving contact');
  // Never send a quote if the lease could expire before the bounded supplier request completes.
  if(Date.parse(recheck.hold_until)-Date.now()<12_000)throw Error('Checkout shipping lease nearly expired');
  const quoteStarted=performance.now();
  const quote=await fetch(root+'/v1/quote',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({data:{environment:'production',po_number:ref,sales_source:2,locations:[{location:'default',combine_in_out_stock:false,items:wanted.map(x=>({item_identifier:x.itemId,item_identifier_type:'item_id',quantity:x.quantity}))}],recipient:{name:buyer.name,company:'',address:line1,address_2:line2,city,state,zip,country,email_address:email,phone_number:phone,is_shop_address:false}}}),redirect:'manual',signal:AbortSignal.timeout(11000)});
  timings.quote_ms=elapsed(quoteStarted);
  if(quote.status===401&&quoteToken?.token===token)quoteToken=null;
  if(quote.status!==200)throw Error('HTTP '+quote.status);
  const validated=normalizeTurn14CheckoutQuote(await quote.json(),wanted,groundCodes,!battery);
  if(battery&&subtotalCents-validated.landedCostCents-validated.carrierCents-Math.ceil(subtotalCents*.035)-30<Math.max(2500,Math.ceil(subtotalCents*.10))){
   throw Error('Battery ground rate needs staff review');
  }
  if(settings.calculatedGroundEnabled===true){
   if(!battery&&validated.carrierCostEstimated===true&&!turn14FlatRateHasMargin(subtotalCents,validated.landedCostCents,validated.carrierCents))throw Error('Ground shipping needs staff review');
   await attempts.update(attempt.id,{status:'quoted',timings:{...timings,total_ms:elapsed(started)}});
   return {evidence:{...validated,...(battery?{kind:batteryGroundKind}:{}),shippingCents:battery?0:validated.carrierCostEstimated===true?DEFAULT_TURN14_GROUND_CENTS:validated.carrierCents,createdAt:new Date().toISOString(),fingerprint:supplierCheckoutKey(lines,address,subtotalCents)}};
  }
  const paid=supplierShippingCharge({itemSubtotalCents:subtotalCents,landedCostCents:validated.landedCostCents,carrierCents:validated.carrierCents,freeThresholdCents:settings.freeThresholdCents,state,eligibleForPromotion:lines.every((r:any)=>r.freeShippingEligible===true)});
  const flat=!battery&&(validated.carrierCostEstimated===true||subtotalCents<(Number(settings.freeThresholdCents)||25000));
  if(flat&&!turn14FlatRateHasMargin(subtotalCents,validated.landedCostCents,validated.carrierCents))throw Error('Ground shipping needs staff review');
  await attempts.update(attempt.id,{status:'quoted',timings:{...timings,total_ms:elapsed(started)}});
  return {evidence:{...validated,...(battery?{kind:batteryGroundKind}:{}),shippingCents:battery?0:flat?DEFAULT_TURN14_GROUND_CENTS:paid.shippingCents,createdAt:new Date().toISOString(),fingerprint:supplierCheckoutKey(lines,address,subtotalCents)}};
 }catch(e){
  const failure=String((e as Error)?.message||'unknown');
  const throttled=failure==='HTTP 429';
  if(attempt?.id)await attempts.update(attempt.id,{status:throttled?'rate_limited':'stopped',reason:phase+': '+failure.slice(0,100),timings:{...timings,total_ms:elapsed(started)}}).catch(()=>{});
  // Do not convert supplier rejections, restricted addresses, invalid quotes,
  // missing quantities, or a cost/margin warning into payable orders.
  const temporary=phase==='quote'&&(/^(?:HTTP (?:500|502|503|504)|The operation was aborted due to timeout|The operation was aborted|fetch failed)$/i.test(failure)||
    ['TimeoutError','AbortError'].includes(String((e as Error)?.name)));
  if(temporary&&canUseBackup)return {evidence:backupEvidence(lines,address,subtotalCents)};
  return {error:'We couldn’t verify shipping for this order. Your card wasn’t charged.',status:throttled?429:409};
 }finally{await gateEntity.updateMany({id:gate.id,lock},{$set:{lock:'',hold_until:''}}).catch(()=>{});}
}
