
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com';
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const b=await req.json().catch(()=>null), sdk=createClientFromRequest(req);
 if(b?.authorization!=='eed-1601-032c5'||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 let phase='token'; const at=new Date().toISOString();
 const finish=async (o:any)=>{const p={production:true,phase,...o};await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:'battery',status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:at,finished_at:new Date().toISOString(),summary:JSON.stringify(p)});return Response.json(p);};
 try{
  const client_id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');
  if(!client_id||!client_secret)throw Error('Credentials unavailable');
  const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
  if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');const jwt=(await a.json()).access_token;if(!jwt)throw Error('No token');
  async function read(route:string){phase=route;const h=await fetch(host+route,{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(9000)});if(h.status!==200)throw Error('HTTP '+h.status+'; stopped');const x=await h.json();if(!Array.isArray(x.data))throw Error('Bad rows');return x;}
  const brands=await read('/v1/brands');const brand=String(brands.data.find((x:any)=>/^antigravity(?: batteries)?$/i.test(String(x.attributes?.name)))?.id??'');
  if(!/^\d{1,9}$/.test(brand))throw Error('No Antigravity brand in account');
  async function find(feed:'items'|'pricing'|'inventory',pred:(x:any)=>boolean){
   let total=1;const result=[];for(let p=1;p<=total;p++){
    const rs=await read('/v1/'+feed+'/brand/'+brand+'?page='+p);total=Number(rs.meta?.total_pages);if(!Number.isSafeInteger(total)||total<0||total>5)throw Error('Unexpected page count');
    result.push(...rs.data.filter(pred));
   }return result;
  }
  const items=await find('items',x=>/^AG-?1601$/i.test(String(x.attributes?.mfr_part_number??'').trim()));
  if(items.length!==1)return finish({brand,matchCount:items.length});
  const item=items[0], id=String(item.id), x=item.attributes;
  const pricing=(await find('pricing',r=>String(r.id)===id))[0]?.attributes;
  const inventory=(await find('inventory',r=>String(r.id)===id))[0]?.attributes;
  return finish({brand,id,mpn:x.mfr_part_number,sku:x.part_number,detail:x.part_description,active:x.active,photo:x.thumbnail,pack:x.units_per_sku,dimensions:x.dimensions,airRestricted:x.air_freight_prohibited,freight:x.ltl_freight_required,prop65:x.prop_65,stock:inventory?.inventory,canPurchase:pricing?.can_purchase,cost:pricing?.purchase_cost,hasMAP:pricing?.has_map,prices:pricing?.pricelists});
 }catch(e){return finish({error:String((e as Error).message).slice(0,160)});}
}
