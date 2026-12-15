// Internal checkout rules. Do not expose warehouse amounts, supplier IDs,
// landed cost, quote IDs or shipment selections in shopper responses.
const positiveCents=(amount:unknown)=>typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>0;
const validItem=(id:unknown)=>/^[1-9]\d{0,14}$/.test(String(id??''));
const MAX_AGE_MS=30*60*60*1000;

export function supplierPartEligibility(part:any, record:any, checkedAt:unknown, quantity=1, now=Date.now()){
 const age=now-Date.parse(String(checkedAt??''));
 const qty=record?.quantity;
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)return {eligible:false,reason:'quantity'};
 if(!part||part.website_published!==true||part.status==='discontinued'||part.website_inventory_policy==='unlimited'||part.website_variants?.length||!validItem(part.turn14_item_id)||
    String(part.id)!==String(record?.partId??'')||String(part.turn14_item_id)!==String(record?.item??'')||String(part.part_number)!==String(record?.sku??''))return {eligible:false,reason:'mapping'};
 if(!Number.isFinite(age)||age<0||age>MAX_AGE_MS)return {eligible:false,reason:'stale'};
 if(record.canPurchase!==true)return {eligible:false,reason:'not_orderable'};
 if(!Number.isSafeInteger(qty)||qty<quantity)return {eligible:false,reason:'stock'};
 return {eligible:true,reason:'warehouse_stock'};
}

export type ConfirmedGroundShipment={
 items:{itemId:string,quantity:number}[];
 shippingId:string;
 shippingCents:number;
 isStandardGround:boolean;
 destinationEligible:boolean;
};

export function verifiedSupplierGroundQuote(wanted:{itemId:string,quantity:number}[],shipments:ConfirmedGroundShipment[]){
 const requested=new Map<string,number>(),quoted=new Map<string,number>(),shippingIds=new Set<string>();
 let carrierCents=0;
 const count=(map:Map<string,number>,line:{itemId:string,quantity:number})=>{
  if(!validItem(line?.itemId)||!Number.isSafeInteger(line?.quantity)||line.quantity<1||line.quantity>99)throw Error('Invalid item quantity');
  map.set(String(line.itemId),(map.get(String(line.itemId))||0)+line.quantity);
 };
 if(!wanted.length||!Array.isArray(shipments)||!shipments.length)throw Error('No shipping quote for this cart');
 wanted.forEach(line=>count(requested,line));
 for(const s of shipments){
  if(!s?.destinationEligible||!s.isStandardGround||!validItem(s.shippingId)||shippingIds.has(String(s.shippingId))||
     !Array.isArray(s.items)||!s.items.length||!Number.isSafeInteger(s.shippingCents)||s.shippingCents<0)throw Error('Shipping must be verified for every shipment');
  shippingIds.add(String(s.shippingId));carrierCents+=s.shippingCents;
  s.items.forEach(line=>count(quoted,line));
 }
 if(!Number.isSafeInteger(carrierCents)||quoted.size!==requested.size||[...requested].some(([id,qty])=>quoted.get(id)!==qty))throw Error('Not all items can ship to this address');
 return {carrierCents,shippingIds:[...shippingIds]};
}

export function supplierShippingCharge({itemSubtotalCents,landedCostCents,carrierCents,freeThresholdCents,state,eligibleForPromotion}:{
 itemSubtotalCents:number;landedCostCents:number;carrierCents:number;freeThresholdCents:number;state:string;eligibleForPromotion:boolean;
}){
 if(!positiveCents(itemSubtotalCents)||!positiveCents(landedCostCents)||!Number.isSafeInteger(carrierCents)||carrierCents<0)throw Error('Missing verified checkout costs');
 // Require a positive margin even if the shopper is paying actual freight.
 // Conservatively reserve processing fees and a profit cushion before subsidizing freight.
 const chargedFees=Math.ceil((itemSubtotalCents+carrierCents)*0.035)+30;
 if(itemSubtotalCents-landedCostCents-chargedFees<=0)throw Error('Price needs shop review');
 const promotionMargin=itemSubtotalCents-landedCostCents-carrierCents-Math.ceil(itemSubtotalCents*0.035)-30;
 const lower48=/^(AL|AZ|AR|CA|CO|CT|DE|DC|FL|GA|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$/.test(state);
 const free=lower48&&eligibleForPromotion===true&&positiveCents(freeThresholdCents)&&itemSubtotalCents>=freeThresholdCents&&
  carrierCents<=1500&&promotionMargin>=Math.max(2500,Math.ceil(itemSubtotalCents*0.10));
 return {shippingCents:free?0:carrierCents,free};
}
