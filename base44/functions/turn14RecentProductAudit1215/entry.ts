
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com';
const fair=new Set(['6-1002-FRB-66','6-1002-FRB-86','6-1001-FRB','6-1001-FRO','6-1001-FRT','6-1000-FRB','8-03-110-040','8-03-110-040K','8-03-110-010K','8-02-110-040','9-250','9-250-1000','9-250-101','6-01-G']);
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const b=await req.json().catch(()=>null),sdk=createClientFromRequest(req);
 if(b?.authorization!=='eed-order-audit-159c'||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 const mode=b.mode==='invoice'?'invoice':'dw_opportunities';let phase='token';const at=new Date().toISOString();
 const finish=async(o:any)=>{await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:mode,status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:at,finished_at:new Date().toISOString(),summary:JSON.stringify({mode,phase,...o})});return Response.json(o);};
 try{
 const client_id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');
 if(!client_id||!client_secret)throw Error('Credentials unavailable');
 const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');const jwt=(await a.json()).access_token;
 if(!jwt)throw Error('Authentication response had no token');
 async function read(route:string){phase=route;const h=await fetch(host+route,{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(9000)});if(h.status!==200){await h.body?.cancel().catch(()=>{});throw Error('HTTP '+h.status+'; stopped');}return h.json();}
 if(mode==='invoice'){
  const raw=await read('/v1/invoices/17398460');const d=Array.isArray(raw?.data)?raw.data[0]:raw?.data;const attrs=d?.attributes??{};
  const itemGroups=[attrs.items,attrs.line_items,attrs.products,d?.relationships?.items?.data,attrs.shipment?.flatMap((x:any)=>x.items??[])];
  const found=itemGroups.find(x=>Array.isArray(x)&&x.length)||[];
  return finish({invoice:String(d?.id??''),date:attrs.invoice_date??attrs.date??null,keys:Object.keys(attrs),lineKeys:Object.keys(found[0]??{}),items:found.slice(0,35).map((x:any)=>{const v=x.attributes??x;return {part:String(v.part_number??v.sku??v.manufacturer_part_number??''),id:String(v.item_id??x.id??''),description:String(v.part_description??v.description??v.product_name??'').slice(0,160),qty:v.quantity??v.qty??v.quantity_shipped??null};})});
 }
 async function pages(endpoint:string){let total=1;const all=[];for(let p=1;p<=total;p++){const q=await read('/v1/'+endpoint+'/brand/19?page='+p);total=Number(q.meta?.total_pages);if(!Array.isArray(q.data)||!Number.isSafeInteger(total)||total<0||total>6)throw Error('Unexpected DW pagination');all.push(...q.data);}return all;}
 const selected=(await pages('items')).filter((r:any)=>{const t=r.attributes??{}, s=String(t.mfr_part_number??'').toUpperCase(), n=String(t.part_description??'');return t.active===true&&(fair.has(s)||/40\s*(?:micron|mic)|pump bracket/.test(n.toLowerCase())&&/8-|9-/.test(s));}).slice(0,25);
 const ids=new Set(selected.map((x:any)=>String(x.id)));
 const pricing=new Map((await pages('pricing')).filter((x:any)=>ids.has(String(x.id))).map((x:any)=>[String(x.id),x.attributes]));
 const inventory=new Map((await pages('inventory')).filter((x:any)=>ids.has(String(x.id))).map((x:any)=>[String(x.id),x.attributes]));
 return finish({found:selected.map((x:any)=>{const t=x.attributes??{}, p=pricing.get(String(x.id))??{},i=inventory.get(String(x.id))??{};return {id:String(x.id),mpn:t.mfr_part_number,description:t.part_description,units:t.units_per_sku,stock:Object.values(i.inventory??{}).reduce((s:any,n:any)=>s+Number(n),0),map:p.pricelists?.find((v:any)=>String(v.name).toLowerCase()==='map')?.price,retail:p.pricelists?.find((v:any)=>String(v.name).toLowerCase()==='retail')?.price,canPurchase:p.can_purchase};})});
 }catch(e){return finish({error:String((e as Error).message).slice(0,150)});}
}
