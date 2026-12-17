// Shared pricing rules for the public Elite website store checkout.
// Every amount is computed on the server from catalog records and settings.
import {standardWebsiteShipping,WEBSITE_FREE_SHIPPING_CENTS,WEBSITE_FALLBACK_SHIPPING_CENTS} from './websiteCalculatedShipping.ts';
import {protectedGroundDecision} from './websiteProtectedShipping.ts';
import {websiteAdaptiveTaxEnabled,type WebsiteDestinationTax} from './websiteDestinationTax.ts';
const rows = (value: any): any[] => Array.isArray(value) ? value : value?.items || [];
const cents = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
};

export async function websiteStoreSettings(svc: any) {
  const [storeRows,appRows] = await Promise.all([svc.entities.WebsiteStoreSettings.filter({key:'global'}),svc.entities.AppSettings.filter({key:'global'})]);
  const store=rows(storeRows)[0]||{}, app=rows(appRows)[0]||{};
  const taxRatePercent = Number(app.default_tax_rate);
  return {
    adaptiveTaxEnabled: websiteAdaptiveTaxEnabled(),
    // These are internal only. Public functions explicitly project output fields.
    supplierReceivingEmail: typeof app.turn14_receiving_email==='string'?app.turn14_receiving_email.trim():'',
    supplierReceivingPhone: typeof app.turn14_receiving_phone==='string'?app.turn14_receiving_phone.trim():'',
    pickupTaxAddress: {line1:String(app.company_address||'').split(/[,\n]/)[0].trim(),city:String(app.company_city||''),state:String(app.company_state||''),postal_code:String(app.company_zip||'').trim(),country:'US'},
    protectedGroundEnabled: Deno.env.get('EED_PROTECTED_SHIPPING_ENABLED') === 'true',
    checkoutEnabled: store.checkout_enabled === true && !!Deno.env.get('PORTAL_STRIPE_SECRET_KEY'),
    calculatedGroundEnabled:true,
    flatShippingCents: WEBSITE_FALLBACK_SHIPPING_CENTS,
    freeThresholdCents: WEBSITE_FREE_SHIPPING_CENTS,
    pickupInstructions: String(store.pickup_instructions || ''),
    taxRatePercent: Number.isFinite(taxRatePercent) && taxRatePercent >= 0 ? taxRatePercent : 0,
  };
}

// Parts are paid in full and taxed; engine deposits are collected now and freight is billed later.
export function settleWebsiteCart(quote: any, method: 'ship' | 'pickup', state: string, settings: any, shippingEvidence: any = null, supplierShippingCents: number|null=null, taxDecision:WebsiteDestinationTax|null=null, localShippingCents:number|null=null) {
  const lines = Array.isArray(quote?.lines) ? quote.lines : [];
  const partsSubtotalCents = lines.filter((line: any) => line.type === 'part').reduce((sum: number, line: any) => sum + cents(line.totalCents), 0);
  const engineDueCents = lines.filter((line: any) => line.type === 'engine').reduce((sum: number, line: any) => sum + cents(line.dueCents), 0);
  let shippingCents = 0;
  let shippingQuoteRequired = false;
  if (quote?.shipsOnly===true) {
    shippingQuoteRequired=method!=='ship'||!Number.isSafeInteger(supplierShippingCents)||Number(supplierShippingCents)<0;
    shippingCents=shippingQuoteRequired?0:settings.calculatedGroundEnabled===true?standardWebsiteShipping(partsSubtotalCents,supplierShippingCents):Number(supplierShippingCents);
  } else if (method === 'ship' && partsSubtotalCents > 0) {
    if (settings.protectedGroundEnabled === true) {
      const decision=protectedGroundDecision({state,partsSubtotalCents,evidence:shippingEvidence});
      shippingQuoteRequired=decision.amountCents===null;
      shippingCents=decision.amountCents??0;
    } else if(settings.calculatedGroundEnabled===true){
      shippingCents=standardWebsiteShipping(partsSubtotalCents,localShippingCents);
    } else {
      const free = settings.freeThresholdCents > 0 && partsSubtotalCents >= settings.freeThresholdCents;
      shippingCents = free ? 0 : cents(settings.flatShippingCents);
    }
  }
  // Separately stated retail delivery is not incoming inventory freight.
  const taxLookupRequired=settings.adaptiveTaxEnabled===true&&partsSubtotalCents>0&&(!taxDecision||taxDecision.method!==method||(state==='OK'?taxDecision.source!=='ok-otc-quarterly':taxDecision.source!=='out_of_state'));
  const taxRate = taxDecision ? taxDecision.rateMilliPercent/1000 : settings.adaptiveTaxEnabled===true ? 0 : settings.taxRatePercent;
  const taxableCents=state==='OK'?(partsSubtotalCents+(settings.adaptiveTaxEnabled===true?0:shippingCents)):0;
  const taxCents = taxDecision ? Math.round(taxableCents*taxDecision.rateMilliPercent/100000) : Math.round(taxableCents*(Number(taxRate)||0)/100);
  return {
    partsSubtotalCents,
    engineDueCents,
    shippingCents,
    shippingQuoteRequired,
    taxCents,
    taxRate,
    taxLookupRequired,
    taxedState: state === 'OK' ? state : '',
    totalCents: partsSubtotalCents + engineDueCents + shippingCents + taxCents,
  };
}