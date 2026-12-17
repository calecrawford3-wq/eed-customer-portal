export const WEBSITE_FALLBACK_SHIPPING_CENTS=2378;
export const WEBSITE_FREE_SHIPPING_CENTS=25000;
export const WEBSITE_GROUND_RATE_VERSION='calculated-ground-v1';
export function shippingSelectionKey(lines:any[]){
 return JSON.stringify(lines.map(l=>[l.type,l.partId??'',l.parentId??'',l.quantity,l.type==='engine'?l.platform:'',l.type==='engine'?l.stage:0,l.totalCents,
  (l.kitComponents||[]).map((c:any)=>[c.id,c.quantity,c.unitCents]).sort((a:any,b:any)=>String(a[0]).localeCompare(String(b[0]))) ]));
}
const rows=(v:any)=>Array.isArray(v)?v:v?.items||[];
const ground=/^(?:(?:fedex|ups|ontrac|gls)?ground(?:advantage|home|economy)?|homedelivery|groundadvantagecommercial|parcel(select)?|surepost|firstclass)$/i;
export function websitePartParcel(p:any){
 const [weight,length,width,height]=[p?.website_shipping_weight_oz,p?.website_shipping_length_in,p?.website_shipping_width_in,p?.website_shipping_height_in];
 if(![weight,length,width,height].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||weight>2400||Math.max(length,width,height)>108)return null;
 return {weight,length,width,height};
}
export function standardWebsiteShipping(partsSubtotal:number,rate:number|null){
 if(partsSubtotal<=0||partsSubtotal>=WEBSITE_FREE_SHIPPING_CENTS)return 0;
 return Number.isSafeInteger(rate)&&Number(rate)>=0?Number(rate):WEBSITE_FALLBACK_SHIPPING_CENTS;
}
export async function calculateWebsiteLocalRate(svc:any,address:any,parcels:any[],unrated:boolean,request=fetch){
 const key=Deno.env.get('EASYPOST_API_KEY');
 // No guessed package dimensions or ship-from addresses. Bound carrier requests.
 if(!key||!parcels.length||parcels.length>4)return WEBSITE_FALLBACK_SHIPPING_CENTS;
 try{
  const from=rows(await svc.entities.ShippingOrigin.list('id',1))[0];
  if(!from?.street1||!from.city||!from.state||!from.zip)return WEBSITE_FALLBACK_SHIPPING_CENTS;
  const to={street1:address.line1,street2:address.line2,city:address.city,state:address.state,zip:address.postal_code,country:'US',residential:true};
  const origin={street1:from.street1,street2:from.street2,city:from.city,state:from.state,zip:from.zip,country:'US'};
  const results=await Promise.allSettled(parcels.map(async parcel=>{
   const r=await request('https://api.easypost.com/v2/shipments',{method:'POST',redirect:'error',signal:AbortSignal.timeout(3500),headers:{Authorization:'Basic '+btoa(key+':'),'Content-Type':'application/json'},body:JSON.stringify({shipment:{from_address:origin,to_address:to,parcel}})});
   if(!r.ok)throw new Error('Carrier quote unavailable');
   const data=await r.json();
   const rates=(Array.isArray(data?.rates)?data.rates:[]).filter((v:any)=>v.currency==='USD'&&ground.test(String(v.service||'').replace(/[^a-zA-Z]/g,''))).map((v:any)=>Math.round(Number(v.rate)*100)).filter((v:number)=>Number.isSafeInteger(v)&&v>0);
   if(!rates.length)throw new Error('No ground quote');
   return Math.min(...rates);
  }));
  return results.reduce((n,v)=>n+(v.status==='fulfilled'?v.value:0),0)+(unrated||results.some(v=>v.status==='rejected')?WEBSITE_FALLBACK_SHIPPING_CENTS:0);
 }catch{return WEBSITE_FALLBACK_SHIPPING_CENTS;}
}
