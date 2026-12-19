const rows=(r:any)=>Array.isArray(r)?r:r?.items||[];
export const isAssistanceInvoice=(doc:any)=>!!doc?.assistance_offer_id || /^INV-EAF-\d{4}-\d+$/.test(doc?.invoice_number||'');
export const isAssistanceEstimate=(doc:any)=>/^EST-EAF-\d{4}-\d+$/.test(doc?.estimate_number||'');
export const assistancePaymentMessage='Use the original Engine Assistance offer for online payment.';

export function assistanceInvoiceFields(offer:any,t:any){
  const standard=new Set(['cash','check','card','us_bank_account','affirm','other']);
  const payments=(offer.payments||[]).map((p:any)=>({
    amount:Number(p.amount), method:standard.has(p.method)?p.method:'other',
    note:p.note||(!standard.has(p.method)?String(p.method||''):''),
    ...(p.date?{date:String(p.date).slice(0,10)}:{}),
    ...(p.stripe_session_id?{stripe_session_id:p.stripe_session_id}:{}),
    ...(p.stripe_payment_intent?{stripe_payment_intent:p.stripe_payment_intent}:{}),
  }));
  return {
    line_items:t.line_items,
    labor_items:(t.labor_items||[]).map((l:any)=>({...l,name:l.name||l.item_name||'Labor'})),
    machining_items:(t.machining_items||[]).map((l:any)=>({...l,name:l.name||l.item_name||'Machining'})),
    subtotal:t.subtotal,pricing_allowance_rate:t.pricing_allowance_rate,pricing_allowance_amount:t.pricing_allowance_amount,
    tax_rate:t.tax_rate,tax_amount:t.tax_amount,shipping_cost:t.shipping_cost,
    discount_type:'amount',discount_value:t.assistance_amount,discount_amount:t.assistance_amount,
    total:t.total,amount_paid:t.paid_amount,balance_due:t.balance_due,payments,
    status:t.balance_due===0?'paid':t.paid_amount>0?'partial':'sent',
  };
}
export async function projectAssistanceInvoice(svc:any,offer:any,totals:(o:any)=>any){
  if(!offer.shop_invoice_id)return null;
  const inv=rows(await svc.Invoice.filter({id:offer.shop_invoice_id}))[0];
  if(!inv||inv.assistance_offer_id!==offer.id||inv.customer_id!==offer.customer_id||inv.build_id!==offer.build_id||inv.status==='void')return null;
  const current=rows(await svc.EngineAssistanceOffer.filter({id:offer.id}))[0];
  if(!current||current.shop_invoice_id!==inv.id)return null;
  const patch=assistanceInvoiceFields(current,totals(current));
  // An older webhook must not overwrite a newer projection.
  if(Number(inv.amount_paid||0)>patch.amount_paid)return inv;
  if(inv.status===patch.status&&inv.amount_paid===patch.amount_paid&&inv.balance_due===patch.balance_due&&inv.total===patch.total
    &&(inv.payments||[]).length===patch.payments.length)return inv;
  const saved=await svc.Invoice.updateMany({id:inv.id,assistance_offer_id:offer.id,amount_paid:inv.amount_paid,status:inv.status},{$set:patch});
  if(saved?.updated!==1)return rows(await svc.Invoice.filter({id:inv.id}))[0]||null;
  return {...inv,...patch};
}

export async function convertAssistanceEstimate(svc:any,estimate:any,offer:any,totals:(o:any)=>any,date:string){
  if(!isAssistanceEstimate(estimate)||estimate.archived||['expired','declined'].includes(estimate.status)||
     !offer?.build_id||!offer.job_id||!offer.customer_engine_id||
     !['sent','viewed','accepted','partially_paid','paid'].includes(offer.status)||
     estimate.build_id!==offer.build_id||estimate.customer_id!==offer.customer_id||estimate.customer_engine_id!==offer.customer_engine_id)
    throw new Error('The assistance estimate and active offer do not match.');
  const job=rows(await svc.Job.filter({id:offer.job_id}))[0];
  if(!job||job.archived||job.estimate_id!==estimate.id||job.build_id!==offer.build_id||job.customer_id!==offer.customer_id)
    throw new Error('Link the assistance estimate to its existing job before converting.');
  const loans=rows(await svc.EngineAssistanceInternalLoan.filter({offer_id:offer.id}));
  if(loans.some((loan:any)=>['pending_approval','approved','active','completed'].includes(loan.status)))
    throw new Error('This offer has an in-house plan. Keep its loan and installment billing in Engine Assistance.');
  const number=estimate.estimate_number.replace(/^EST-/,'INV-');
  const same=rows(await svc.Invoice.filter({invoice_number:number}));
  const related=rows(await svc.Invoice.filter({estimate_id:estimate.id})).filter((i:any)=>i.status!=='void');
  const otherBuildInvoices=rows(await svc.Invoice.filter({build_id:offer.build_id})).filter((i:any)=>i.status!=='void');
  if(same.length>1||related.some((i:any)=>i.id!==same[0]?.id)||
     otherBuildInvoices.some((i:any)=>i.id!==same[0]?.id)||
     (estimate.invoice_id && estimate.invoice_id!==same[0]?.id)||
     (offer.shop_invoice_id && offer.shop_invoice_id!==same[0]?.id))
    throw new Error('An invoice is already linked or uses this number. Review it before converting again.');
  let invoice=same[0];
  if(invoice && (invoice.assistance_offer_id!==offer.id||invoice.estimate_id!==estimate.id||
    invoice.customer_id!==offer.customer_id||invoice.build_id!==offer.build_id||invoice.status==='void'))
    throw new Error('The existing invoice does not match this estimate.');
  if(!invoice)invoice=await svc.Invoice.create({
    invoice_number:number,assistance_offer_id:offer.id,estimate_id:estimate.id,customer_id:offer.customer_id,
    customer_engine_id:offer.customer_engine_id,build_id:offer.build_id,issue_date:date,
    notes:'Engine Assistance build. Payments shown here are from the same Engine Assistance offer.',
    applied_credits:0,due_on_completion:!job.completed_at&&!['complete','completed','picked_up','ready_for_pickup'].includes(job.stage),...assistanceInvoiceFields(offer,totals(offer)),
  });
  if(!invoice?.id)throw new Error('Could not confirm the invoice.');
  if(estimate.invoice_id!==invoice.id)await svc.Estimate.update(estimate.id,{invoice_id:invoice.id});
  if(!(job.invoice_ids||[]).includes(invoice.id)){
    const old=job.invoice_ids ?? null;
    const linked=await svc.Job.updateMany({id:job.id,invoice_ids:old},{$set:{invoice_ids:[...(old||[]),invoice.id]}});
    if(linked?.updated!==1)throw new Error('The job invoice list changed. Refresh and retry to finish linking.');
  }
  if(offer.shop_invoice_id!==invoice.id)await svc.EngineAssistanceOffer.update(offer.id,{shop_invoice_id:invoice.id});
  return await projectAssistanceInvoice(svc,{...offer,shop_invoice_id:invoice.id},totals)||invoice;
}


// Draft edits never mutate the accepted offer, existing invoice, payment
// records, approvals, or the engine/job links.
export function assistanceEstimateDraftPatch(data:any) {
  const patch:any={};
  for(const key of ['line_items','labor_items','machining_items','addons','initial_findings']){
    if(data[key]===undefined)continue;
    if(!Array.isArray(data[key])||data[key].length>500||data[key].some((l:any)=>!l||typeof l!=='object'||Array.isArray(l)))
      throw new Error('The shop estimate has invalid line items.');
    patch[key]=data[key];
  }
  for(const key of ['subtotal','tax_rate','tax_amount','total','discount_value','discount_amount','pricing_allowance_rate','pricing_allowance_amount','shipping_cost']){
    if(data[key]===undefined)continue;
    const n=Number(data[key]);
    if(!Number.isFinite(n)||Math.abs(n)>10000000)throw new Error('The shop estimate has an invalid amount.');
    patch[key]=n;
  }
  if(['none','percent','amount'].includes(data.discount_type))patch.discount_type=data.discount_type;
  for(const key of ['notes','internal_notes'])if(typeof data[key]==='string')patch[key]=data[key].slice(0,12000);
  return patch;
}
export async function saveAssistanceEstimateDraft(svc:any,estimateId:string,data:any){
  const estimate=rows(await svc.Estimate.filter({id:estimateId}))[0];
  if(!isAssistanceEstimate(estimate)||estimate.archived||!estimate.build_id||!estimate.customer_id||!estimate.customer_engine_id)
    throw new Error('An active linked Engine Assistance estimate is required.');
  const matches=rows(await svc.EngineAssistanceOffer.filter({build_id:estimate.build_id,customer_id:estimate.customer_id}))
    .filter((o:any)=>o.customer_engine_id===estimate.customer_engine_id&&!!o.job_id);
  if(matches.length!==1)throw new Error('The estimate needs one linked assistance offer.');
  const job=rows(await svc.Job.filter({id:matches[0].job_id}))[0];
  if(!job||job.archived||job.estimate_id!==estimate.id||job.build_id!==estimate.build_id||job.customer_id!==estimate.customer_id)
    throw new Error('This estimate is not linked to the active job.');
  return svc.Estimate.update(estimate.id,assistanceEstimateDraftPatch(data||{}));
}


// Only project verified receipts. The offer remains canonical and no ledger
// entry, payment request, customer acceptance, or job stage is created here.
export function verifiedAssistanceDeposit(offer:any,t:any){
 const amount=Number(offer?.deposit_amount);
 const paid=Number(t?.paid_amount);
 return offer?.deposit_verified===true&&Number.isFinite(amount)&&amount>0&&Number.isFinite(paid)&&Math.round(paid*100)>=Math.round(amount*100);
}
export async function projectAssistanceShopStatus(svc:any,offer:any,totals:(o:any)=>any,estimateId:string){
 if(!estimateId||!offer?.job_id)return null;
 const est=rows(await svc.Estimate.filter({id:estimateId}))[0];
 const job=rows(await svc.Job.filter({id:offer.job_id}))[0];
 if(!isAssistanceEstimate(est)||est.archived||['expired','declined'].includes(est.status)||
    !job||job.archived||job.estimate_id!==est.id||job.build_id!==offer.build_id||
    est.build_id!==offer.build_id||job.customer_id!==offer.customer_id||est.customer_id!==offer.customer_id||
    est.customer_engine_id!==offer.customer_engine_id)return null;
 const t=totals(offer);
 const depositMet=verifiedAssistanceDeposit(offer,t);
 const app=rows(await svc.EngineAssistanceApplication.filter({id:offer.application_id}))[0];
 if(!app||app.test_archived||!['approved','funded'].includes(app.status)||app.customer_id!==offer.customer_id||
    (app.offer_id&&app.offer_id!==offer.id)|| (app.job_id&&app.job_id!==job.id))return null;
 const estimatePatch:any={
   amount_paid:t.paid_amount,amount_due:t.balance_due,
   deposit_amount:Number(offer.deposit_amount)||0,deposit_required:Number(offer.deposit_amount)>0,deposit_paid:depositMet,
 };
 if(depositMet&&['cash',''].includes(offer.shop_billing_mode||'')&&offer.shop_invoice_id)estimatePatch.status='approved';
 if(Object.entries(estimatePatch).some(([k,v])=>est[k]!==v)){
   await svc.Estimate.updateMany({id:est.id,build_id:offer.build_id,customer_id:offer.customer_id,amount_paid:est.amount_paid??null},{$set:estimatePatch});
 }
 if(depositMet){
   const jobPatch:any={deposit_required:true,deposit_amount:Number(offer.deposit_amount),deposit_met:true,
     secondary_tags:(job.secondary_tags||[]).filter((tag:string)=>tag!=='awaiting_deposit'),
   };
   if(!job.deposit_met_at&&offer.deposit_verified_at)jobPatch.deposit_met_at=offer.deposit_verified_at;
   if(Object.entries(jobPatch).some(([k,v])=>JSON.stringify(job[k])!==JSON.stringify(v))){
     await svc.Job.updateMany({id:job.id,estimate_id:est.id,build_id:job.build_id,secondary_tags:job.secondary_tags??null},{$set:jobPatch});
   }
 }
 return {estimate:{...est,...estimatePatch},deposit_met:depositMet};
}

