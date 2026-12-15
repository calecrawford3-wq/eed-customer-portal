// Staff-verified, single local parcel pilot; all monetary inputs are server-owned.
export const PROTECTED_GROUND_THRESHOLD_CENTS=25000;
const LOWER_48=new Set('AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
export const PROTECTED_SHIPPING_MESSAGE='This order needs a shipping quote. Contact Elite for a shipping price or choose local pickup.';
const cents=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0?v:0;
export function protectedGroundDecision(input:any,now=Date.now()){
 const manual={kind:'manual_quote_required',amountCents:null};
 if(!LOWER_48.has(String(input.state??'').trim().toUpperCase())||!input.evidence)return manual;
 const e=input.evidence,cost=cents(e.landedUnitCostCents),postage=cents(e.maxGroundPostageCents),subtotal=cents(input.partsSubtotalCents);
 const expiration=Date.parse(String(e.verifiedThrough??''));
 // Postage is the maximum verified ground rate to any lower-48 ZIP, not one prior parcel rate.
 if(!cost||!postage||!subtotal||!Number.isFinite(expiration)||expiration<=now||expiration>now+45*864e5||postage>1500)return manual;
 const fee=Math.ceil(subtotal*0.035)+30;
 const contribution=subtotal-cost-postage-fee;
 if(subtotal>=PROTECTED_GROUND_THRESHOLD_CENTS&&contribution>=2500&&contribution>=Math.ceil(subtotal*.10))return {kind:'free_ground',amountCents:0};
 // Even customer-paid shipping cannot rescue a loss-making cart.
 if(contribution+1500-53<=0)return manual;
 return {kind:'paid_ground',amountCents:1500};
}
