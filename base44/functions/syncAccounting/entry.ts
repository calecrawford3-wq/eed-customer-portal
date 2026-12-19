import { isAssistanceEstimate,isAssistanceInvoice } from '../../shared/assistanceBilling.ts';
import { purchasingCommitments, reserveFunding } from '../../shared/purchasingPriority.ts';
import { allRecords, reconcileOne } from '../../shared/expensePosting.ts';
import Stripe from 'npm:stripe@13.11.0';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
const START='2026-11-18T08:08:00.000Z';
const list=(v:any):any[]=>Array.isArray(v)?v:v?.items||[];
export default async function(req:Request){
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 const sdk=createClientFromRequest(req);const user=await sdk.auth.me();
 if(user?.role!=='admin')return Response.json({error:'Admin required'},{status:403});
 const e=sdk.asServiceRole.entities;
 const accounts=list(await e.VirtualAccount.list('-created_date',500));
 const rules=list(await e.AllocationRule.list('-created_date',500)).filter((r:any)=>r.enabled).sort((a:any,b:any)=>(a.priority||100)-(b.priority||100));
 const byKind=(kind:string)=>accounts.find((a:any)=>a.kind===kind&&a.active!==false);
 const clearing=byKind('clearing');if(!clearing)return Response.json({error:'Create Revenue Clearing first'},{status:409});
 const lease=Date.now()+':'+crypto.randomUUID();
 const claim=await e.VirtualAccount.updateMany({id:clearing.id,$or:[
  {allocation_sync_lock:null},{allocation_sync_lock:''},
  {allocation_sync_lock:{$lt:String(Date.now()-10*60*1000)}},
 ]},{$set:{allocation_sync_lock:lease}});
 if(claim?.updated!==1)return Response.json({error:'Accounting is already syncing. Refresh shortly.'},{status:409});
 try{
 const ledger=await allRecords(e.VirtualLedgerEntry);

 const keys=new Set(ledger.map((x:any)=>x.transaction_key));
 const balances=new Map(accounts.map((a:any)=>[a.id,ledger.filter((x:any)=>x.account_id===a.id).reduce((s:number,x:any)=>s+Number(x.amount_cents||0),0)]));
 let posted=0,skipped=0;const errors:string[]=[];
 async function entry(key:string,accountId:string,cents:number,memo:string,sourceType:string,sourceId:string,at:string,group=''){
  if(keys.has(key))return false;
  await e.VirtualLedgerEntry.create({transaction_key:key,account_id:accountId,amount_cents:cents,memo,source_type:sourceType,source_id:sourceId,occurred_at:at,transfer_group:group});
  ledger.push({ transaction_key:key, account_id:accountId, amount_cents:cents, source_type:sourceType, source_id:sourceId, occurred_at:at });
  keys.add(key);balances.set(accountId,(balances.get(accountId)||0)+cents);posted++;return true;
 }
 async function move(key:string,from:string,to:string,cents:number,memo:string,at:string){
  if(cents<=0||from===to||keys.has(key+'-out'))return;
  if((balances.get(from)||0)<cents)return;
  await entry(key+'-out',from,-cents,memo,'virtual_allocation',key,at,key);
  await entry(key+'-in',to,cents,memo,'virtual_allocation',key,at,key);
 }
 // Monthly targets are account funding floors, not percentages of each payout.
 // Balance already held in the envelope counts toward the target. Savings is last.
 const monthlyItems=list(await e.MonthlyFundingItem.list('-created_date',500)).filter((x:any)=>x.active!==false);
 const factor=(f:string)=>f==='weekly'?52/12:f==='biweekly'?26/12:f==='semimonthly'?2:f==='quarterly'?1/3:f==='annual'?1/12:1;
 const derivedTargets=new Map(['operating','payroll','equity'].map(kind=>[kind,Math.round(monthlyItems.filter((x:any)=>x.account_kind===kind).reduce((sum:number,x:any)=>sum+Math.max(0,Number(x.amount||0))*factor(x.frequency),0)*100)]));
 const configured=rules.filter((r:any)=>r.rule_type==='monthly_target'&&Number(r.value)>0);
 // Itemized budgets override manually entered target values for their account kind.
 // Other accounts (taxes, owner draw) retain their explicitly configured targets.
 const monthly=configured.map((r:any)=>{
  const dest=accounts.find((a:any)=>a.id===r.target_account_id);
  return dest&&['operating','payroll','equity'].includes(dest.kind)&&monthlyItems.some((x:any)=>x.account_kind===dest.kind)
   ?{...r,value:(derivedTargets.get(dest.kind)||0)/100}:r;
 });
 for(const kind of ['operating','payroll','equity']){
  if(!monthlyItems.some((x:any)=>x.account_kind===kind))continue;
  if(monthly.some((r:any)=>accounts.find((a:any)=>a.id===r.target_account_id)?.kind===kind))continue;
  const dest=byKind(kind);
  if(dest)monthly.push({id:'auto-'+kind,target_account_id:dest.id,rule_type:'monthly_target',value:(derivedTargets.get(kind)||0)/100,minimum_balance:0,allow_savings_backup:kind!=='equity',priority:kind==='payroll'?20:kind==='operating'?30:90});
 }
 monthly.sort((a:any,b:any)=>{const ak=accounts.find((x:any)=>x.id===a.target_account_id)?.kind;const bk=accounts.find((x:any)=>x.id===b.target_account_id)?.kind;return (ak==='equity'?10000:a.priority||100)-(bk==='equity'?10000:b.priority||100);});
 const purchasing=byKind('reserve');
 // Repair a previously interrupted purchasing-only book transfer before allocating again.
 if(purchasing){
  for(const row of [...ledger]) {
   if(row.account_id!==clearing.id||row.source_type!=='purchasing_commitment_funding'||row.source_id!==purchasing.id||
      row.amount_cents>=0||!/^sent-po-funding:.*-out$/.test(row.transaction_key||''))continue;
   const key=row.transaction_key.slice(0,-4);
   await entry(key+'-in',purchasing.id,-row.amount_cents,'Funding for sent purchase orders (completed prior transfer)','purchasing_commitment_funding',clearing.id,row.occurred_at,key);
  }
 }
 const cutoffMs=new Date(START).getTime();
 const [manualRecords, invoiceRecords, estimateRecords, jobs, pos, expenses] = await Promise.all([
  e.ManualPayment, e.Invoice, e.Estimate, e.Job, e.PurchaseOrder, e.Expense,
 ].map(entity => allRecords(entity)));
 let fundedPurchasing=0;
 async function reserveOpenPurchasing(reference:string,at:string){
  if(!purchasing)return 0;
  const commitments=purchasingCommitments(pos,expenses,ledger).total;
  const amount=reserveFunding(commitments,balances.get(purchasing.id)||0,balances.get(clearing.id)||0);
  if(!amount)return 0;
  const key='sent-po-funding:'+reference;
  if(keys.has(key+'-out')||keys.has(key+'-in'))return 0;
  await entry(key+'-out',clearing.id,-amount,'Set aside revenue for sent POs','purchasing_commitment_funding',purchasing.id,at,key);
  await entry(key+'-in',purchasing.id,amount,'Funding for sent purchase orders','purchasing_commitment_funding',clearing.id,at,key);
  fundedPurchasing+=amount;
  return amount;
 }
 async function allocateAvailable(prefix:string,at:string){
  await reserveOpenPurchasing(prefix,at);
  if(!monthly.length)return;
  for(const r of monthly){
   const dest=accounts.find((a:any)=>a.id===r.target_account_id&&a.active!==false);
   if(!dest||dest.id===clearing.id||dest.kind==='savings'||dest.kind==='reserve')continue;
   const floor=Math.max(Number(r.value||0),Number(r.minimum_balance||0));
   const shortfall=Math.max(0,Math.round(floor*100)-(balances.get(dest.id)||0));
   const amount=Math.min(shortfall,Math.max(0,balances.get(clearing.id)||0));
   if(amount>0)await move(prefix+':target:'+r.id,clearing.id,dest.id,amount,'Monthly account funding target',at);
   // Only opt-in essential targets may draw on Savings. Never drain Savings
   // for owner distributions, purchasing, or discretionary allocations.
   if(r.allow_savings_backup===true&&['operating','payroll','tax'].includes(dest.kind)){
    const savings=byKind('savings');
    const gap=Math.max(0,Math.round(floor*100)-(balances.get(dest.id)||0));
    const backup=savings?Math.min(gap,Math.max(0,balances.get(savings.id)||0)):0;
    if(backup>0)await move(prefix+':savings-backup:'+r.id,savings.id,dest.id,backup,'Automatic Savings backup for '+dest.name,at);
   }
  }
  // Never send money to savings until every required target is funded.
  const allFunded=monthly.every((r:any)=>{
   const dest=accounts.find((a:any)=>a.id===r.target_account_id&&a.active!==false);
   if(!dest||dest.kind==='savings'||dest.kind==='reserve')return true;
   return (balances.get(dest.id)||0)>=Math.round(Math.max(Number(r.value||0),Number(r.minimum_balance||0))*100);
  });
  if(!allFunded)return;
  const savings=byKind('savings');
  if(savings){const amount=Math.max(0,balances.get(clearing.id)||0);if(amount>0)await move(prefix+':savings',clearing.id,savings.id,amount,'Surplus after monthly funding targets',at);}
 }
 const stripeKey=Deno.env.get('PORTAL_STRIPE_SECRET_KEY')||Deno.env.get('WEBSITE_STRIPE_SECRET_KEY')||Deno.env.get('STRIPE_SECRET_KEY');
 let payouts:any[]=[];
 if(stripeKey){
  try {
  const stripe=new Stripe(stripeKey);
  for await(const p of stripe.payouts.list({created:{gte:Math.floor(new Date(START).getTime()/1000)},limit:100})){
   if(p.currency!=='usd')continue;
   payouts.push({id:p.id,amount_cents:p.amount,status:p.status,arrival_date:p.arrival_date,created:p.created,method:p.method,destination:typeof p.destination==='string'?p.destination:p.destination?.id});
   // Only a paid payout is represented as sent funds; bank settlement remains unverified.
   if(p.status!=='paid'||p.amount<=0)continue;
   const at=new Date(p.created*1000).toISOString(),key='stripe-payout:'+p.id;
   if(!keys.has(key)){await entry(key,clearing.id,p.amount,'Stripe payout marked paid (bank receipt not independently verified)','stripe_payout',p.id,at);
    const reserved=await reserveOpenPurchasing('stripe:'+p.id,at);
    let remaining=Math.max(0,p.amount-reserved);
    for(const r of monthly.length?[]:rules){
     const dest=accounts.find((a:any)=>a.id===r.target_account_id&&a.active!==false);
     if(!dest||r.rule_type==='purchasing_cost'||r.rule_type==='monthly_target')continue; // needs verified job costs
     const cents=r.rule_type==='percentage'?Math.floor(remaining*Number(r.value||0)/100):Math.round(Number(r.value||0)*100);
     const actual=Math.min(remaining,Math.max(0,cents));
     if(actual){await move('allocation:'+p.id+':'+r.id,clearing.id,dest.id,actual,'Stripe payout allocation',at);remaining-=actual;}
    }
    if(monthly.length)await allocateAvailable('allocation:'+p.id,at);
   }else skipped++;
  }
  } catch(err){errors.push("Stripe payout sync: "+String(err?.message||err));}
 }
 // Manual payments are independent of Stripe payouts. Only confirmed, non-Stripe
 // receipts are credited. Pending checks and customer payment intentions are excluded.
 let manualPosted=0;
 const websiteRecords=list(await e.WebsitePartsFulfillment.list('-created_date',500));
 const validDate=(at:any)=>at&&Number.isFinite(Date.parse(at))&&Date.parse(at)>=cutoffMs;
 async function postManual(key:string,cents:number,at:string,memo:string,sourceType:string,sourceId:string){
  if(!Number.isSafeInteger(cents)||cents<=0||!validDate(at)||keys.has(key))return;
  await entry(key,clearing.id,cents,memo,sourceType,sourceId,at);
  manualPosted++;
  await allocateAvailable('manual-allocation:'+key,at);
 }
 for(const p of manualRecords){
  if(p.status!=='verified'||!validDate(p.received_at))continue;
  await postManual('manual-payment:'+p.id,Math.round(Number(p.amount||0)*100),p.received_at,'Verified manual '+(p.payment_method||'payment')+' · '+(p.document_number||''),'manual_payment',p.id);
 }
 for(const [type,docs] of [['invoice',invoiceRecords],['estimate',estimateRecords]] as const){
  for(const doc of docs){
   // EAF projections carry receipts for display, not a new posting source.
   if((type==='invoice'&&isAssistanceInvoice(doc))||(type==='estimate'&&isAssistanceEstimate(doc)))continue;
   for(let i=0;i<(doc.payments||[]).length;i++){
    const p=doc.payments[i];
    const at=p.date||p.paid_at||p.created_at;
    const method=String(p.method||p.payment_method||'').toLowerCase();
    // Card payments can originate from Stripe even if staff manually entered them.
    // Require a non-card payment method and no processor identifiers.
    if(!['cash','check','ach','bank_transfer','wire','other'].includes(method)||p.stripe_payment_intent||p.payment_intent||p.stripe_session_id||!validDate(at))continue;
    // A verified ManualPayment may also be reflected in the document payments array.
    // Treat the verified manual record as canonical to avoid double-crediting it.
    if(manualRecords.some((mp:any)=>mp.status==='verified'&&Number(mp.amount)===Number(p.amount)&&
      (type==='invoice'?mp.invoice_id===doc.id:mp.estimate_id===doc.id)&&
      (mp.payment_method===method||!mp.payment_method)&&
      Math.abs(Date.parse(mp.received_at||0)-Date.parse(at))<7*86400000))continue;
    if(type==='estimate'&&invoiceRecords.some((inv:any)=>inv.estimate_id===doc.id&&(inv.payments||[]).some((ip:any)=>String(ip.date||'')===String(at)&&Number(ip.amount)===Number(p.amount))))continue;
    const key='manual-document:'+type+':'+doc.id+':'+(p.id||p.payment_id||i);
    await postManual(key,Math.round(Number(p.amount||0)*100),at,'Manually recorded '+type+' payment · '+(doc.invoice_number||doc.estimate_number||''),'manual_document_payment',doc.id);
   }
  }
 }
 for(const order of websiteRecords){
  if(order.payment_verified!==true||!String(order.order_number||'').startsWith('MAN-')||order.invoice_id)continue;
  const reference=String(order.manual_payment_reference||'');
  if(reference.startsWith('pi_')||reference.startsWith('cs_'))continue;
  const at=order.manual_paid_at;
  const amount=Math.round(Number(order.subtotal_cents||0)+Number(order.shipping_cents||0)+Number(order.tax_cents||0));
  await postManual('manual-website-order:'+order.id,amount,at,'Verified manual website order · '+(order.order_number||''),'manual_website_payment',order.id);
 }
 const expenseLedger=await allRecords(e.VirtualLedgerEntry,{source_type:'expense'});
 for(const x of expenses){
  try {
   const changes=await reconcileOne(e,x,accounts,expenseLedger);
   for(const change of changes){ ledger.push({...change,source_type:'expense',source_id:x.id}); balances.set(change.account_id,(balances.get(change.account_id)||0)+change.amount_cents); posted++; }
  } catch(error){ errors.push('Expense '+x.id+': '+String(error?.message||error)); }
 }
 // Reconcile only explicitly funded job reserves; never infer that invoice retail
 // parts revenue equals cash reserved or that an unlinked PO is complete.
 let released=0,held=0;
 if(purchasing){
  const estimates=estimateRecords;
  const invoices=invoiceRecords;
  const funded=ledger.filter((x:any)=>x.source_type==='purchasing_reserve'&&x.source_id&&Number(x.amount_cents)>0&&new Date(x.occurred_at).getTime()>=new Date(START).getTime());
  const ids=[...new Set(funded.map((x:any)=>x.source_id))];
  for(const jobId of ids){
   const job=jobs.find((j:any)=>j.id===jobId);
   if(!job){held++;continue;}
   const linkedEstimates=estimates.filter((x:any)=>x.id===job.estimate_id||x.build_id&&x.build_id===job.build_id);
   const linkedInvoices=invoices.filter((x:any)=>(job.invoice_ids||[]).includes(x.id)||x.estimate_id&&x.estimate_id===job.estimate_id||x.build_id&&x.build_id===job.build_id);
   const linked=pos.filter((po:any)=>po.job_id===job.id||po.build_id&&po.build_id===job.build_id||linkedEstimates.some((x:any)=>po.notes==='Auto-generated from '+x.estimate_number)||linkedInvoices.some((x:any)=>po.notes==='Auto-generated from '+x.invoice_number)||po.website_order_number&&(linkedInvoices.some((x:any)=>x.invoice_number===po.website_order_number)||linkedEstimates.some((x:any)=>x.estimate_number===po.website_order_number)));
   // A job with zero linked POs cannot be considered complete; a later PO may still arrive.
   if(!linked.length||linked.some((po:any)=>po.status!=='received')){held++;continue;}
   // No release while job is waiting for parts or purchasing may still change.
   if(job.blocking_condition==='waiting_on_parts'||job.stage==='waiting_on_parts'){held++;continue;}
   const fundedCents=funded.filter((x:any)=>x.source_id===jobId).reduce((n:number,x:any)=>n+Number(x.amount_cents),0);
   const actualCents=linked.reduce((n:number,po:any)=>{
    const total=Number(po.total);
    const fallback=Number(po.subtotal||0)+Number(po.shipping_cost||0)+Number(po.tax_amount||0);
    const credits=(po.returns||[]).reduce((sum:number,r:any)=>sum+Number(r.total||0),0);
    return n+Math.max(0,Math.round((Number.isFinite(total)?total:fallback-credits)*100));
   },0);
   const alreadyReleased=ledger.filter((x:any)=>x.source_type==='purchasing_release'&&x.source_id===jobId&&Number(x.amount_cents)<0).reduce((n:number,x:any)=>n-Math.round(Number(x.amount_cents)),0);
   const surplus=Math.max(0,fundedCents-actualCents-alreadyReleased);
   if(!surplus){held++;continue;}
   const available=Math.max(0,balances.get(purchasing.id)||0);
   const cents=Math.min(surplus,available);
   if(!cents){held++;continue;}
   const fingerprint=linked.map((po:any)=>po.id+':'+po.updated_date+':'+po.total).sort().join('|');
   const key='purchasing-release:'+jobId+':'+fundedCents+':'+actualCents+':'+alreadyReleased+':'+fingerprint;
   if(keys.has(key+'-out'))continue;
   const at=new Date().toISOString();
   await entry(key+'-out',purchasing.id,-cents,'Final PO cost reconciliation · '+(job.job_number||jobId),'purchasing_release',jobId,at,key);
   await entry(key+'-in',clearing.id,cents,'Released purchasing surplus · '+(job.job_number||jobId),'purchasing_release',jobId,at,key);
   released+=cents;
   const reserved=await reserveOpenPurchasing('released:'+key,at);
   let remaining=Math.max(0,cents-reserved);
   for(const r of monthly.length?[]:rules){
    if(r.rule_type==='purchasing_cost'||r.rule_type==='monthly_target')continue;
    const dest=accounts.find((a:any)=>a.id===r.target_account_id&&a.active!==false);
    if(!dest||dest.id===clearing.id)continue;
    const proposed=r.rule_type==='percentage'?Math.floor(remaining*Number(r.value||0)/100):Math.round(Number(r.value||0)*100);
    const allocation=Math.min(remaining,Math.max(0,proposed));
    if(allocation){await move('release-rule:'+key+':'+r.id,clearing.id,dest.id,allocation,'Released purchasing surplus allocation',at);remaining-=allocation;}
   }
   if(monthly.length)await allocateAvailable('release-allocation:'+key,at);
  }
 }
 const at=new Date().toISOString();
 const snapshot=purchasingCommitments(pos,expenses,ledger);
 const periodic='periodic-target:'+at.slice(0,13);
 await reserveOpenPurchasing(periodic+':'+snapshot.total+':'+(purchasing?balances.get(purchasing.id)||0:0)+':'+(balances.get(clearing.id)||0),at);
 if(monthly.length)await allocateAvailable(periodic,at);
 return Response.json({posted,manual_posted:manualPosted,funded_purchasing_cents:fundedPurchasing,skipped,released_cents:released,held_jobs:held,open_po_commitments_cents:snapshot.total,purchasing_available_cents:(purchasing?balances.get(purchasing.id)||0:0)-snapshot.total,payouts,errors,cutoff:START,notice:'Stripe payout status is not proof of bank receipt. Sent POs use the Purchasing Reserve before monthly funding. Any unfunded commitment remains visible; no bank transfers occur.'});
 }finally{
  await e.VirtualAccount.updateMany({id:clearing.id,allocation_sync_lock:lease},{$set:{allocation_sync_lock:''}});
 }
}
