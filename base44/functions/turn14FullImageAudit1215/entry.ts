
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://api.turn14.com',groups:Record<string,string[]>={"1":["9636"],"19":["1097225","1097224","1097223","1064912","4379252","1064910","1027650"],"64":["3048"],"107":["259641"],"382":["464750"],"526":["747295","747294","652595","652592","652591","652588","652585","619012","618988","618986","618985","618975","618951","618912","618903","618866","1085364","618961"],"562":["711458","710833","710557","710535","710488"]};
const text=(v:unknown)=>String(v??'').replace(/[\r\n\t]/g,' ').slice(0,125);
const imageURL=(v:unknown)=>{try{const u=new URL(String(v??''));return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&/\.(?:jpe?g|png|webp|avif)$/i.test(u.pathname)?u.href:'';}catch{return '';}};
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T02:00:00Z'))return new Response(null,{status:404});
 const b=await req.json().catch(()=>null),sdk=createClientFromRequest(req);
 if(b?.authorization!=='eed-images-original-512fe'||!await staffOrAutomation(sdk))return new Response(null,{status:403});
 const brand=String(b.brand??''),target=groups[brand];
 if(!target?.length)return new Response(null,{status:400});
 let phase='token',pages=0;const at=new Date().toISOString();const found:any[]=[];
 const finish=async(o:any)=>{await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'catalog_listing_research_1215',feed:'full_images',status:o.error?'failed':'success',test_environment:false,dry_run:true,started_at:at,finished_at:new Date().toISOString(),summary:JSON.stringify({brand,phase,pages,found,...o})});return Response.json(o);};
 try{
 const client_id=Deno.env.get('TURN14_PRODUCTION_CLIENT_ID')||Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_PRODUCTION_CLIENT_SECRET')||Deno.env.get('TURN14_CLIENT_SECRET');if(!client_id||!client_secret)throw Error('Credentials unavailable');
 const a=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');
 const jwt=(await a.json()).access_token;if(!jwt)throw Error('No token');
 let total=1;const seen=new Set<string>();
 for(let p=1;p<=total;p++){
  if(Date.now()-Date.parse(at)>49000)throw Error('Image request time budget reached');
  phase='/v1/items/data/brand/'+brand+'?page='+p;
  const r=await fetch(host+phase,{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(12500)});
  if(r.status!==200)throw Error('HTTP '+r.status+'; stopped');
  const q=await r.json(),list=q?.data;
  if(!Array.isArray(list))throw Error('Invalid product data feed');
  total=Number(q.meta?.total_pages);if(!Number.isSafeInteger(total)||total<0||total>24)throw Error('Unexpected data page count');pages++;
  for(const row of list){
   const id=String(row?.id??'');if(!target.includes(id)||seen.has(id))continue;seen.add(id);
   const raw=Array.isArray(row?.files)?row.files:Array.isArray(row?.attributes?.files)?row.attributes.files:[];
   const files=raw.slice(0,32).map((f:any)=>({type:text(f.type??f.asset_type??f.assetType),name:text(f.name??f.filename??f.description),urls:[...new Set((Array.isArray(f.links)?f.links:[f]).map((l:any)=>imageURL(l?.url??l?.href)).filter(Boolean))].slice(0,5)})).filter((x:any)=>x.urls.length).slice(0,8);
   found.push({id,files,keys:Object.keys(row)});
  }
  if(seen.size===target.length)break;
 }
 return finish({success:true,matched:seen.size,target:target.length});
 }catch(e){return finish({error:String((e as Error).message).slice(0,145)});}
}
