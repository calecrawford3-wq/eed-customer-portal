import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const base='https://apitest.turn14.com';
export default async function(req:Request){
 if(req.method!=='POST'||Date.now()>Date.parse('2026-12-16T00:00:00Z'))return new Response(null,{status:404});
 const sdk=createClientFromRequest(req);
 if(!await staffOrAutomation(sdk))return new Response(null,{status:403});
 const previous=await sdk.asServiceRole.entities.Turn14FeedRun.filter({mode:'eed_checkout_freight_fixture'});
 if((Array.isArray(previous)?previous:[]).length)return Response.json({message:'Sandbox quote already attempted'});
 const row=await sdk.asServiceRole.entities.Turn14FeedRun.create({mode:'eed_checkout_freight_fixture',feed:'sandbox_quote',status:'running',test_environment:true,started_at:new Date().toISOString()});
 let phase='token';
 try{
 const a=await fetch(base+'/v1/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(9000),headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id:Deno.env.get('TURN14_CLIENT_ID')||'',client_secret:Deno.env.get('TURN14_CLIENT_SECRET')||''})});
 if(a.status!==200)throw Error('HTTP '+a.status+'; stopped');
 const token=(await a.json()).access_token;if(!token)throw Error('No token');
 phase='sandbox quote';
 const q=await fetch(base+'/v1/quote',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+token},body:JSON.stringify({data:{environment:'testing',po_number:'EED-TEST-FREIGHT-1215',sales_source:2,locations:[{location:'default',combine_in_out_stock:false,items:[{item_identifier:'710535',item_identifier_type:'item_id',quantity:1}]}],recipient:{name:'Elite Sandbox Test',company:'',address:'400 Civic Center',address_2:'',city:'Tulsa',state:'OK',country:'US',zip:'74103',email_address:'eed-sandbox@example.com',phone_number:'9185550142',is_shop_address:false}}})});
 if(q.status!==200)throw Error('HTTP '+q.status+'; stopped');
 const d=(await q.json()).data;
 const shipments=(d?.attributes?.shipment||[]).map((s:any)=>({type:s.type,keys:Object.keys(s),items:(s.items||[]).map((i:any)=>({id:i.item_id,quantity:i.quantity,keys:Object.keys(i)})),shipping:(s.shipping||[]).slice(0,8).map((o:any)=>Object.fromEntries(Object.entries(o).filter(([k,v])=>/price|cost|charge|status|ground|avail|method|code|total|fee|time|type/i.test(k)&&['string','number','boolean'].includes(typeof v))))}));
 await sdk.asServiceRole.entities.Turn14FeedRun.update(row.id,{status:'success',finished_at:new Date().toISOString(),summary:JSON.stringify({quotePresent:!!d?.id,keys:Object.keys(d?.attributes||{}),shipments})});
 return Response.json({captured:true,shipments:shipments.length,test_only:true,submitted_orders:0});
 }catch(e){await sdk.asServiceRole.entities.Turn14FeedRun.update(row.id,{status:'failed',error:phase+': '+String((e as Error).message).slice(0,100),finished_at:new Date().toISOString()});return Response.json({error:'Sandbox quote stopped',phase},{status:502});}
}
