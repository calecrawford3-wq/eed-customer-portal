
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {staffOrAutomation} from '../../shared/staffOrAutomation.ts';
const host='https://apitest.turn14.com';
const allowed=new Set(['710535','1027650','710488','1064910','1064912','618961','078595']);
const brands=['562','19','526','148'];
const key='eed-q2o-2026-12-15-d78cf46d';
const cap=(x:unknown)=>String(x??'').slice(0,140);
const digits=(x:unknown)=>/^[0-9]{1,14}$/.test(String(x??''));
class Upstream extends Error {constructor(public route:string, public status:number, public detail:unknown){super('Turn 14 '+route+' HTTP '+status);}}
export default async function(req:Request){
 const result=(o:any,status=200)=>{console.log('EED_Q2O_DEC15 '+JSON.stringify(o));return Response.json(o,{status});};
 if(req.method!=='POST'||Date.now()>=Date.parse('2026-12-15T16:45:00Z'))return Response.json({error:'Inactive'},{status:404});
 const body=await req.json().catch(()=>null);
 if(body?.authorization!==key||!await staffOrAutomation(createClientFromRequest(req)))return Response.json({error:'Not authorized'},{status:403});
 const mode=body.mode;
 if(!['discovery','single','split'].includes(mode))return Response.json({error:'Unknown test'},{status:400});
 let phase='token', quoteId='', attempted=false;
 try{
 const client_id=Deno.env.get('TURN14_CLIENT_ID'),client_secret=Deno.env.get('TURN14_CLIENT_SECRET');
 if(!client_id||!client_secret)throw Error('Sandbox account credentials not configured');
 const auth=await fetch(host+'/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret}),redirect:'manual',signal:AbortSignal.timeout(8500)});
 if(auth.status!==200)throw new Upstream('/v1/token',auth.status,'Authentication stopped without retry');
 const token=(await auth.json())?.access_token;
 if(!token)throw Error('No token returned');
 async function request(route:string,payload?:unknown) {
  if(!(route==='/v1/shipping'||/^\/v1\/inventory\/brand\/(562|19|526|148)\?page=[1-9][0-9]?$/.test(route)||route==='/v1/quote'||route==='/v1/order/from_quote'))throw Error('Blocked route');
  const rsp=await fetch(host+route,{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{}),redirect:'manual',signal:AbortSignal.timeout(12500)});
  const data=await rsp.json().catch(()=>null);
  if(rsp.status!==200) {
   const errors=(Array.isArray(data?.errors)?data.errors:[]).slice(0,5).map((e:any)=>({title:cap(e?.title),detail:cap(e?.detail),code:cap(e?.code),pointer:cap(e?.source?.pointer)}));
   const detail=errors.length?errors:cap(data?.message??data?.error_description??(typeof data?.error==='string'?data.error:'')); 
   throw new Upstream(route,rsp.status,detail);
  }
  if(data===null)throw Error('Turn 14 response was not JSON');
  return data;
 }
 if(mode==='discovery'){
  phase='shipping map';
  const s=await request('/v1/shipping');
  const map=(Array.isArray(s?.data)?s.data:[]).slice(0,45).map((x:any)=>({id:cap(x.id),name:cap(x.attributes?.name??x.attributes?.description??x.attributes?.method??x.name),code:cap(x.attributes?.shipping_code??x.attributes?.code),keys:Object.keys(x.attributes??{})}));
  phase='brand inventory';
  const found:any[]=[];let pages=0;
  for(const brand of brands){
   let total=1;
   for(let p=1;p<=total;p++){
    const d=await request('/v1/inventory/brand/'+brand+'?page='+p);
    total=Number(d.meta?.total_pages);
    if(!Array.isArray(d.data)||!Number.isInteger(total)||total<0||total>12||++pages>20)throw Error('Unexpected inventory pagination; stopped');
    for(const x of d.data){
     const id=String(x.id);if(!allowed.has(id))continue;
     const stock=Object.entries(x.attributes?.inventory??{}).map(([loc,qty])=>[loc,Number(qty)]).filter(([loc,qty])=>String(loc).length<25&&Number.isSafeInteger(qty)&&Number(qty)>0);
     found.push({id,stock});
    }
   }
  }
  return result({mode,map,pages,found});
 }
 const ids=Array.isArray(body.item_ids)?body.item_ids.map(String):[];
 const needed=mode==='single'?1:2;
 if(ids.length!==needed||new Set(ids).size!==needed||ids.some((id:string)=>!allowed.has(id)))throw Error('Select valid approved fixture items');
 if(!/^[A-Z0-9]{1,4}$/.test(String(body.revision??'')))throw Error('Missing test revision');
 const po='EED-T14-TEST-1215-'+mode.toUpperCase()+'-'+body.revision;
 phase='quote';
 const quote=await request('/v1/quote',{data:{environment:'testing',po_number:po,sales_source:2,locations:[{location:'default',combine_in_out_stock:false,items:ids.map((id:string)=>({item_identifier:id,item_identifier_type:'item_id',quantity:1}))}],recipient:{name:'Elite Sandbox Test',company:'',address:'400 Civic Center',address_2:'',city:'Tulsa',state:'OK',country:'US',zip:'74103',email_address:'eed-sandbox@example.com',phone_number:'9185550142',is_shop_address:false}}});
 quoteId=String(quote?.data?.id??'');
 const shipments=(Array.isArray(quote?.data?.attributes?.shipment)?quote.data.attributes.shipment:[]).map((x:any)=>({location:String(x.location??''),type:cap(x.type),items:(Array.isArray(x.items)?x.items:[]).map((y:any)=>({id:String(y.item_id),qty:Number(y.quantity)})),choice:{id:x.shipping?.[0]?.shipping_quote_id,code:x.shipping?.[0]?.shipping_code}}));
 const summary={mode,po,quoteId,shipments};
 const all=shipments.flatMap((s:any)=>s.items);
 if(!digits(quoteId)||shipments.length!==needed||new Set(shipments.map((s:any)=>s.location)).size!==needed||shipments.some((s:any)=>!s.location||s.items.length!==1||!digits(s.choice.id)||!digits(s.choice.code))||new Set(shipments.map((s:any)=>String(s.choice.id))).size!==needed||all.length!==needed||!ids.every((id:string)=>all.some((x:any)=>x.id===id&&x.qty===1)))return result({...summary,accepted:false,submission_attempted:false,reason:'Quote did not match the requested shipment scenario'});
 if(body.submit!==true)return result({...summary,submission_attempted:false,ready:true});
 phase='order/from_quote';attempted=true;
 console.log('EED_Q2O_DEC15 '+JSON.stringify({...summary,submission_attempted:true,status:'attempting'}));
 const order=await request('/v1/order/from_quote',{data:{environment:'testing',quote_id:Number(quoteId),po_number:po,acknowledge_prop_65:false,acknowledge_epa:false,acknowledge_carb:false,shipping:shipments.map((x:any)=>({shipping_id:Number(x.choice.id),saturday_delivery:false,signature_required:false}))}});
 const orderId=String(order?.data?.id??'');
 return result({...summary,accepted:true,status:200,orderId,returnedShipmentCount:Array.isArray(order?.data?.attributes?.shipment)?order.data.attributes.shipment.length:null});
 }catch(e){
  return result({mode,phase,quoteId,submission_attempted:attempted,accepted:false,http:e instanceof Upstream?e.status:null,details:e instanceof Upstream?e.detail:cap((e as Error)?.message),do_not_retry:attempted&&(!(e instanceof Upstream)||e.status!==400)});
 }
}
