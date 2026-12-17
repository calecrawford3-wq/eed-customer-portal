import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {quoteWebsiteCart} from '../../shared/websiteCartQuote.ts';
import {websiteStoreSettings} from '../../shared/websiteCartPricing.ts';
import {PROTECTED_GROUND_THRESHOLD_CENTS} from '../../shared/websiteProtectedShipping.ts';
const fail=(error:string,status=400)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export default async function(req:Request){
 if(req.method!=='POST')return fail('Method not allowed',405);
 try{
  const body=await req.json().catch(()=>({}));
  const svc=createClientFromRequest(req).asServiceRole;
  const [quoted,settings]=await Promise.all([quoteWebsiteCart(svc,body?.items),websiteStoreSettings(svc)]);
  if(quoted.error)return fail(quoted.error,quoted.status);
  const quote:any=quoted.quote;
  return Response.json({...quote,taxRatePercent:settings.adaptiveTaxEnabled?null:settings.taxRatePercent,addressBasedTax:settings.adaptiveTaxEnabled,calculatedShipping:settings.calculatedGroundEnabled,protectedShipping:settings.protectedGroundEnabled,flatShippingCents:settings.protectedGroundEnabled?null:settings.flatShippingCents,freeShippingThresholdCents:settings.protectedGroundEnabled?PROTECTED_GROUND_THRESHOLD_CENTS:settings.freeThresholdCents,checkoutEnabled:settings.checkoutEnabled},{headers:{'Cache-Control':'no-store'}});
 }catch{return fail('Unable to verify cart pricing',503)}
}