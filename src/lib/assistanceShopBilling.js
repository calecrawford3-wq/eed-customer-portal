import { base44 } from '@/api/base44Client';
export const isEafEstimate = doc => /^EST-EAF-\d{4}-\d+$/.test(doc?.estimate_number||'');
export const isEafInvoice = doc => !!doc?.assistance_offer_id || /^INV-EAF-\d{4}-\d+$/.test(doc?.invoice_number||'');
export const entityRows = r => Array.isArray(r)?r:r?.items||[];
export async function billingAction(action,data){
  try{
    const r=await base44.functions.invoke('engineAssistanceAdmin',{action,data});
    const d=r?.data||r;
    if(d?.error)throw Error(d.error);
    return d;
  }catch(e){throw Error(e?.response?.data?.error||e.message||'Engine Assistance billing is unavailable.');}
}
export async function convertEafEstimate(estimate,offerId=''){
  if(!offerId){
    const offers=entityRows(await base44.entities.EngineAssistanceOffer.filter({build_id:estimate.build_id,customer_id:estimate.customer_id}));
    if(offers.length!==1)throw Error('This estimate needs exactly one linked Engine Assistance offer.');
    offerId=offers[0].id;
  }
  const result=await billingAction('convert_shop_estimate',{estimate_id:estimate.id,offer_id:offerId});
  if(!result?.invoice?.id)throw Error('Could not verify the invoice. Refresh and retry.');
  return result.invoice;
}
export function refreshEafBilling(qc){
  for(const key of ['estimate','estimates','invoice','invoices','job','job-invoices','job-assistance-offer','pickup-check-invoices','eaf-billing-offers','eaf-billing-invoice'])qc.invalidateQueries({queryKey:[key]});
}

