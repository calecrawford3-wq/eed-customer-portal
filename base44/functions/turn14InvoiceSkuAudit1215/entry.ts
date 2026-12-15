
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com',norm=(s:any)=>String(s??'').trim().toUpperCase().replace(/\s+/g,'');
const wanted=[{part:'25-302BK',supplier:'AEM25-302BK',brand:/^AEM(?: Electronics| Performance Electronics)?$/i},{part:'GSL392',supplier:'WALGSL392',brand:/Walbro|TI Automotive|TI Fluid/i},{part:'3737',supplier:'INN3737',brand:/Innovate/i}];
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const b=await req.json().catch(()=>null),sdk=createClientFromRequest(req);
 if(b?.authorization!=='eed-screen-sku-4b8a1'||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 let phase='token';const at=new Date().toISOString(),matches:any[]=[];
 const finish=async(o:any)=>{await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:'invoice_screen',status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:at,finished_at:new Date().toISOString(),summary:JSON.stringify({phase,matches,...o})});return Response.json(o);};
 try{
 const client_id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');if(!client_id||!client_secret)throw Error('Credentials unavailable');
 const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');const jwt=(await a.json()).access_token;if(!jwt)throw Error('No access token');
 async function read(route:string){phase=route;const h=await fetch(host+route,{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});if(h.status!==200)throw Error('HTTP '+h.status+'; stopped');const v=await h.json();if(!Array.isArray(v.data))throw Error('Invalid catalog');return v;}
 const all=(await read('/v1/brands')).data;
 async function pages(feed:'items'|'pricing'|'inventory',brand:string,pred:(row:any)=>boolean){
  let t=1;const found=[];for(let p=1;p<=t;p++){const q=await read('/v1/'+feed+'/brand/'+brand+'?page='+p);t=Number(q.meta?.total_pages);if(!Number.isSafeInteger(t)||t<0||t>7)throw Error('Unexpected brand page count');found.push(...q.data.filter(pred));}return found;
 }
 for(const req of wanted){
  const choices=all.filter((x:any)=>req.brand.test(String(x.attributes?.name))).slice(0,4);
  let hits=[];for(const bb of choices){const brand=String(bb.id);if(!/^\d+$/.test(brand))throw Error('Invalid brand ID');const exact=await pages('items',brand,(x:any)=>{const z=x.attributes??{};return norm(z.part_number)===req.supplier||norm(z.mfr_part_number)===req.part;});hits.push(...exact.map((x:any)=>({x,brand,name:bb.attributes.name}))); }
  if(hits.length!==1){matches.push({requested:req.part,brands:choices.map((x:any)=>x.attributes.name),hits:hits.map(x=>String(x.x.id))});continue;}
  const {x,brand,name}=hits[0],t=x.attributes??{},id=String(x.id);
  const p=(await pages('pricing',brand,r=>String(r.id)===id))[0]?.attributes,i=(await pages('inventory',brand,r=>String(r.id)===id))[0]?.attributes;
  matches.push({requested:req.part,id,brand,brandName:name,mpn:t.mfr_part_number,sku:t.part_number,detail:t.part_description,units:t.units_per_sku,active:t.active,photo:t.thumbnail,dimensions:t.dimensions,airRestricted:t.air_freight_prohibited,freight:t.ltl_freight_required,carb:t.not_carb_approved,direct:t.dropship_controller_id,stock:i?.inventory,canPurchase:p?.can_purchase,cost:p?.purchase_cost,hasMAP:p?.has_map,prices:p?.pricelists});
 }
 return finish({success:true});
 }catch(e){return finish({error:String((e as Error).message).slice(0,160)});}
}
