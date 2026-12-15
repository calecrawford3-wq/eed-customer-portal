
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com';
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const b=await req.json().catch(()=>null), sdk=createClientFromRequest(req);
 if(b?.authorization!=='eed-suzuki-tall-dfa20'||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 let phase='token'; const at=new Date().toISOString();
 const finish=async (o:any)=>{const p={production:true,phase,...o};await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:'suzuki_injectors',status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:at,finished_at:new Date().toISOString(),summary:JSON.stringify(p)});return Response.json(p);};
 try{
  const client_id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');
  if(!client_id||!client_secret)throw Error('Credentials unavailable');
  const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
  if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');const jwt=(await a.json()).access_token;if(!jwt)throw Error('No token');
  async function read(route:string){phase=route;const h=await fetch(host+route,{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(9000)});if(h.status!==200)throw Error('HTTP '+h.status+'; stopped');const x=await h.json();if(!Array.isArray(x.data))throw Error('Bad rows');return x;}
  const brand='19';
  async function find(feed:'items'|'pricing'|'inventory',pred:(x:any)=>boolean){
   let total=1;const result=[];for(let p=1;p<=total;p++){
    const rs=await read('/v1/'+feed+'/brand/'+brand+'?page='+p);total=Number(rs.meta?.total_pages);if(!Number.isSafeInteger(total)||total<0||total>5)throw Error('Unexpected page count');
    result.push(...rs.data.filter(pred));
   }return result;
  }
  const items=await find('items',x=>/^FI114961-60T(?:-[468])?$/i.test(String(x.attributes?.mfr_part_number??'').trim()));
  if(!items.length)return finish({brand,matchCount:0});
  const ids=new Set(items.map((x:any)=>String(x.id)));
  const pricing=await find('pricing',r=>ids.has(String(r.id)));
  const inventory=await find('inventory',r=>ids.has(String(r.id)));
  return finish({brand,found:items.map((item:any)=>{
   const id=String(item.id),x=item.attributes,c=pricing.find((r:any)=>String(r.id)===id)?.attributes,i=inventory.find((r:any)=>String(r.id)===id)?.attributes;
   return {id,mpn:x.mfr_part_number,sku:x.part_number,detail:x.part_description,active:x.active,photo:x.thumbnail,pack:x.units_per_sku,dimensions:x.dimensions,airRestricted:x.air_freight_prohibited,freight:x.ltl_freight_required,carb:x.not_carb_approved,stock:i?.inventory,canPurchase:c?.can_purchase,cost:c?.purchase_cost,hasMAP:c?.has_map,prices:c?.pricelists};
  })});
 }catch(e){return finish({error:String((e as Error).message).slice(0,160)});}
}