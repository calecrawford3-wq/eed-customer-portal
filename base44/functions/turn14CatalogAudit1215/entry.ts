
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com', pass='eed-catalog-audit-1215-0a971';
const allowBrand=/hiflo|ngk|maxima|deatsch|rick.?s.*motor|barnett|vance|cometic|fueltech|cp.?carrillo|wiseco|wix|bosch|kibble|hot cams|pro.?x|radium|suzuki|yamaha|kawasaki|k.?n|fire.?power|athena|race.?tech|king.*bear|dynojet|driven racing|all balls|motion pro|twin air|web cam|speed.?pro|aprilia/i;
const norm=(s:unknown)=>String(s??'').trim().toUpperCase();
const clean=(x:unknown,n=130)=>String(x??'').replace(/[\r\n\t]/g,' ').slice(0,n);
const okId=(x:string)=>/^[0-9]{1,12}$/.test(x);
const rows=(p:any)=>Array.isArray(p?.data)?p.data:[];

export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const body=await req.json().catch(()=>null);
 const sdk=createClientFromRequest(req);
 if(body?.authorization!==pass||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 const send=async (o:any)=>{const summary=JSON.stringify(o);console.log('EED_CATALOG_1215 '+summary);await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:o.mode,status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:new Date().toISOString(),finished_at:new Date().toISOString(),summary});return Response.json(o);};
 const mode=String(body.mode??''), brand=String(body.brand??'');
 const requested:Array<string>=Array.isArray(body.skus)?[...new Set<string>(body.skus.map(norm))]:[];
 const ids:Array<string>=Array.isArray(body.ids)?[...new Set<string>(body.ids.map((x:any)=>String(x)))]:[];
 if(!['brands','match','pricing','inventory'].includes(mode)||(mode!=='brands'&&!okId(brand))||requested.length>100||ids.length>45||ids.some(x=>!okId(x))||requested.some(x=>!x||x.length>75))return new Response(null,{status:400});
 const secretId=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID');
 const secretValue=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');
 const started=Date.now();let phase='token',pages=0,received=0;
 try {
 if(!secretId||!secretValue)throw Error('No Turn 14 credentials configured');
 const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id:secretId,client_secret:secretValue}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(a.status!==200)throw Error('HTTP '+a.status+' on authentication; stopped');
 const token=(await a.json()).access_token;if(!token)throw Error('No access token');
 async function read(route:string){
  if(!/^\/v1\/(brands|(items|pricing|inventory)\/brand\/[0-9]{1,12}\?page=[0-9]{1,3})$/.test(route))throw Error('Unapproved data route');
  if(Date.now()-started>42000)throw Error('Time cap reached');
  phase=route;
  const r=await fetch(host+route,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(9500)});
  if(r.status!==200){await r.body?.cancel().catch(()=>{});throw Error('HTTP '+r.status+'; stopped');}
  const payload=await r.json();
  if(!Array.isArray(payload?.data))throw Error('Unexpected production feed response');
  return payload;
 }
 if(mode==='brands'){
  const p=await read('/v1/brands');
  return send({mode,production:true,brandCount:rows(p).length,brands:rows(p).filter((x:any)=>allowBrand.test(String(x.attributes?.name??''))).map((x:any)=>({id:String(x.id),name:clean(x.attributes.name)}))});
 }
 const maxProducts=mode==='match'&&brand==='526'&&body.maximaLines===true;
 if(mode==='match'?(!requested.length&&!maxProducts):!ids.length)throw Error('Missing filters');
 let total=1,found:any[]=[];
 for(let p=1;p<=total;p++){
  if(p>28)throw Error('Page cap reached'); 
  const data=await read('/v1/'+(mode==='match'?'items':mode)+'/brand/'+brand+'?page='+p);
  total=Number(data.meta?.total_pages);
  if(!Number.isSafeInteger(total)||total<0||total>28)throw Error('Invalid or oversized page count');
  pages++;received+=rows(data).length;
  for(const x of rows(data)){
   const t=x.attributes??{}, id=String(x.id), mpn=norm(t.mfr_part_number??t.manufacturer_part_number), sku=norm(t.part_number);
   if(mode==='match'){const label=String(t.product_name??'')+' '+String(t.part_description??'');const maxima=maxProducts&&/pro\s*plus|fab[ -]*1|(^|\W)sc[ -]*1(\W|$)|break[ -]+in/i.test(label)&&!/(bundle|oil change kit|maintenance kit)/i.test(label);if(!requested.includes(mpn)&&!requested.includes(sku)&&!maxima)continue;
    const thumb=String(t.thumbnail??'');
    found.push({id,mpn,sku,brandId:String(t.brand_id??brand),active:t.active??null,name:clean(t.product_name??t.part_description??t.name),detail:clean(t.part_description,210),thumbnail:/^https:\/\//i.test(thumb)?thumb.slice(0,600):'',dimensions:t.dimensions??null,units:t.units_per_sku??t.units_per_package??t.selling_quantity??t.case_lot_quantity??t.quantity_per_package??null,originalSku:clean(t.part_number),airRestricted:t.air_freight_prohibited??null,freight:t.ltl_freight_required??null,carbRestricted:t.not_carb_approved??null,gtin:clean(t.gtin??t.upc??t.barcode,20),powersports:t.powersports_indicator??null});
   }else if(ids.includes(id)){
    if(mode==='pricing')found.push({id,cost:t.purchase_cost,hasMAP:t.has_map,canPurchase:t.can_purchase,prices:t.pricelists?.map((z:any)=>({name:clean(z.name),price:z.price})),core:t.core_charge??null});
    else found.push({id,stock:t.inventory??{},eta:t.eta??null});
   }
  }
 }
 return send({mode,production:true,brand,pages,received,found:found.slice(0,48),foundTotal:found.length});
 }catch(e){return send({mode,brand,phase,pages,received,error:clean((e as Error).message)});}
}
