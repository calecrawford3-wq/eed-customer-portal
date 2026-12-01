import {PDFDocument,degrees} from 'npm:pdf-lib@1.17.1';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
const rows=(v:any):any[]=>Array.isArray(v)?v:v?.items||[];
const fail=(message:string,status=400)=>Response.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
export default async function(req:Request){
 if(req.method!=='POST')return fail('Method not allowed',405);
 try{
 const sdk=createClientFromRequest(req),user=await sdk.auth.me().catch(()=>null);
 if(user?.role!=='admin')return fail('Admin required',403);
 const b=await req.json(),svc=sdk.asServiceRole;
 if(typeof b.job_id!=='string'||b.job_id.length>150)return fail('Invalid job');
 const job=rows(await svc.entities.Job.filter({id:b.job_id}))[0];
 if(!job||job.job_type!=='machining')return fail('Machining-only job required',409);
 const existing=rows(await svc.entities.JobReturnShipment.filter({job_id:job.id}));
 const purchased=existing.find(x=>x.status==='purchased');
 const unresolved=existing.find(x=>['purchase_pending','purchase_review'].includes(x.status));
 const invalidated=existing.filter(x=>x.status==='invalid_test').sort((a,b)=>String(b.purchased_at||'').localeCompare(String(a.purchased_at||'')))[0];
 const alreadyBilled=existing.some(x=>x.shipping_already_charged===true);
 if(b.action==='status')return Response.json({purchased:purchased||null,unresolved:unresolved||null,invalidated:invalidated||null,shipping_already_charged:alreadyBilled,quotes:existing.filter(x=>x.status==='quoted'&&x.provider_mode==='production').slice(-5)});
 if(b.action==='print_label'){
  if(!purchased||purchased.provider_mode!=='production')return fail('Only verified production labels can be printed.',409);
  if(!['top','bottom'].includes(b.position))return fail('Choose top or bottom label.',400);
  const key=Deno.env.get('EASYPOST_API_KEY');if(!key)return fail('EasyPost API key not configured',503);
  const response=await fetch('https://api.easypost.com/v2/shipments/'+encodeURIComponent(purchased.shipment_id),{headers:{Authorization:'Basic '+btoa(key+':')}});
  const shipment=await response.json().catch(()=>({}));
  if(!response.ok||shipment.mode!=='production'||shipment.tracking_code!==purchased.tracking_code||shipment.refund_status&&shipment.refund_status!=='not_requested')return fail('Carrier label could not be verified as valid production postage.',409);
  const label=shipment.postage_label||{};
  const address=label.label_url||label.label_pdf_url;
  if(!address||!/^https:\/\//i.test(address))return fail('Carrier label unavailable',409);
  // Base44 supports manual redirects, not redirect:error. Reject redirects explicitly.
  const asset=await fetch(address,{redirect:'manual'});
  if(asset.status>=300&&asset.status<400)return fail('Carrier label URL redirects. Open the original carrier label instead.',502);
  if(!asset.ok)return fail('Carrier label could not be retrieved',502);
  const bytes=new Uint8Array(await asset.arrayBuffer());
  if(bytes.length>10000000)return fail('Carrier label too large',502);
  const doc=await PDFDocument.create();
  const page=doc.addPage([612,792]);
  const y=b.position==='top'?450:54;
  // Rotate a full, undistorted 4 x 6 label to landscape within the half sheet.
  const draw={x:90+432,y,width:288,height:432,rotate:degrees(90)};
  let embedded;
  if(bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70){
    const source=await PDFDocument.load(bytes);
    if(source.getPageCount()!==1)return fail('Use the original carrier label for this multi-page document.',409);
    embedded=await doc.embedPage(source.getPage(0));
  }else if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)embedded=await doc.embedPng(bytes);
  else if(bytes[0]===255&&bytes[1]===216)embedded=await doc.embedJpg(bytes);
  else return fail('Unsupported label format; open the original carrier label.',409);
  const ratio=embedded.width/embedded.height;
  if(Math.abs(ratio-2/3)<0.035){
    const opts={...draw,x:522,y,width:288,height:432,rotate:degrees(90)};
    // PDF positive rotation extends left of the origin.
    if(bytes[0]===37)page.drawPage(embedded,opts);else page.drawImage(embedded,opts);
  }else if(Math.abs(ratio-1.5)<0.06){
    const opts={x:90,y,width:432,height:288};
    if(bytes[0]===37)page.drawPage(embedded,opts);else page.drawImage(embedded,opts);
  }else return fail('Carrier label is not a standard 4 x 6 layout. Open the original rather than resizing its barcode.',409);
  const pdf=await doc.save();
  // JSON avoids SDK binary response handling; no public storage or new purchase.
  let binary='';for(let i=0;i<pdf.length;i+=8192)binary+=String.fromCharCode(...pdf.subarray(i,i+8192));
  return Response.json({pdf_base64:btoa(binary)},{headers:{'Cache-Control':'no-store'}});
 }
 if(purchased)return fail('A return label has already been purchased for this job. Use the existing label.',409);
 if(unresolved)return fail('A previous label purchase is pending or needs review. Check EasyPost before creating another label.',409);
 const key=Deno.env.get('EASYPOST_API_KEY');if(!key)return fail('EasyPost API key not configured',503);
 const headers={Authorization:'Basic '+btoa(key+':'),'Content-Type':'application/json'};
 if(b.action==='quote'){
  const origin=rows(await svc.entities.ShippingOrigin.list())[0];if(!origin)return fail('Configure Shipping Origin first',409);
  const customer=rows(await svc.entities.Customer.filter({id:job.customer_id}))[0];if(!customer)return fail('Customer missing',404);
  const dest=b.to_address||{};
  const from={name:origin.name,company:origin.company||'',street1:origin.street1,street2:origin.street2||'',city:origin.city,state:origin.state,zip:origin.zip,country:origin.country||'US',phone:origin.phone||''};
  const to={name:String(dest.name||`${customer.first_name||''} ${customer.last_name||''}`).trim(),street1:String(dest.street1||''),street2:String(dest.street2||''),city:String(dest.city||''),state:String(dest.state||''),zip:String(dest.zip||''),country:'US',phone:String(dest.phone||customer.phone||'')};
  if(!from.street1||!from.city||!from.state||!from.zip||!to.name||!to.street1||!to.city||!to.state||!/^\d{5}(-\d{4})?$/.test(to.zip))return fail('Complete shipping address and US ZIP required',400);
  const parcel={length:Number(b.length),width:Number(b.width),height:Number(b.height),weight:Number(b.weightOz)};
  if(!Object.values(parcel).every(x=>Number.isFinite(x)&&x>0&&x<=1000))return fail('Valid package dimensions (inches) and weight (ounces) required',400);
  const response=await fetch('https://api.easypost.com/v2/shipments',{method:'POST',headers,body:JSON.stringify({shipment:{from_address:from,to_address:to,parcel}})});
  const data=await response.json().catch(()=>({}));if(!response.ok)return fail('EasyPost rate request failed: '+String(data?.error?.message||response.status).slice(0,150),502);
  if(data.mode!=='production')return fail('EasyPost is not in production mode. Configure the production API key before purchasing postage.',409);
  if(!/^shp_[a-zA-Z0-9]+$/.test(String(data.id||'')))return fail('EasyPost did not return a valid shipment.',502);
  const record=await svc.entities.JobReturnShipment.create({job_id:job.id,customer_id:job.customer_id,shipment_id:data.id,status:'quoted',provider_mode:'production',shipping_already_charged:alreadyBilled||b.shipping_already_charged===true,replacement_for_id:invalidated?.id||'',to_address:to,parcel});
  return Response.json({quote_id:record.id,rates:(data.rates||[]).map((r:any)=>({id:r.id,carrier:r.carrier,service:r.service,rate:r.rate,delivery_days:r.delivery_days}))});
 }
 if(b.action==='buy'){
  const quote=existing.find(x=>x.id===b.quote_id&&x.status==='quoted'&&x.provider_mode==='production');if(!quote)return fail('Valid quote required',409);
  const skipBilling=alreadyBilled||quote.shipping_already_charged===true||b.shipping_already_charged===true;
  const rateId=String(b.rate_id||'');if(!/^rate_[a-zA-Z0-9]+$/.test(rateId))return fail('Invalid EasyPost rate',400);
  // Confirm the shipment and rate still belong to the production environment.
  const check=await fetch('https://api.easypost.com/v2/shipments/'+encodeURIComponent(quote.shipment_id),{headers});
  const current=await check.json().catch(()=>({}));
  if(!check.ok||current.mode!=='production'||!Array.isArray(current.rates)||!current.rates.some(r=>r.id===rateId))return fail('Production quote or rate is no longer valid. Get fresh rates.',409);
  if(current.postage_label||current.selected_rate)return fail('This shipment may already have postage. Check EasyPost before buying again.',409);
  // Atomic claim avoids two simultaneous purchases of the same quote.
  const claim=await svc.entities.JobReturnShipment.updateMany({id:quote.id,status:'quoted',provider_mode:'production'},{$set:{status:'purchase_pending',rate_id:rateId,shipping_already_charged:skipBilling}});
  if(!Number(claim?.updated??claim?.modified_count??0))return fail('This quote is already being purchased. Refresh shipment status.',409);
  const response=await fetch(`https://api.easypost.com/v2/shipments/${encodeURIComponent(quote.shipment_id)}/buy`,{method:'POST',headers,body:JSON.stringify({rate:{id:rateId}})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){await svc.entities.JobReturnShipment.update(quote.id,{status:'purchase_review',error:'Purchase response '+response.status});return fail('Label purchase not confirmed. Check EasyPost before retrying; no automatic retry.',502)}
  const label=data.postage_label?.label_url||data.postage_label?.label_pdf_url||'';
  if(data.mode!=='production'||!label||!data.tracking_code||!data.selected_rate||!Number.isFinite(Number(data.selected_rate.rate))){
    await svc.entities.JobReturnShipment.update(quote.id,{status:data.mode==='test'?'invalid_test':'purchase_review',provider_mode:data.mode||'',error:'Postage response was not verified as production'});
    return fail('No valid production label was confirmed. Check EasyPost before retrying.',502);
  }
  const shippingAmount=Number(data.selected_rate.rate);
  await svc.entities.JobReturnShipment.update(quote.id,{status:'purchased',provider_mode:'production',carrier:data.selected_rate?.carrier||'',service:data.selected_rate?.service||'',rate_amount:shippingAmount,tracking_code:data.tracking_code||'',label_url:label,purchased_at:new Date().toISOString()});
  // A purchased label is the source of truth. Add its actual cost to the linked
  // estimate's shipping line exactly once, without resetting existing shipping.
  let estimateUpdated=false,estimateWarning='';
  if(!skipBilling&&job.estimate_id){
   try{
    const estimate=rows(await svc.entities.Estimate.filter({id:job.estimate_id}))[0];
    if(estimate){
     const marker='[EasyPost return label '+quote.id+']';
     if(!String(estimate.internal_notes||'').includes(marker)){
      const existingShipping=Number(estimate.shipping_cost)||0;
      const nextShipping=Math.round((existingShipping+shippingAmount)*100)/100;
      const existingTotal=Number(estimate.total);
      const nextTotal=Number.isFinite(existingTotal)?Math.round((existingTotal+shippingAmount)*100)/100:null;
      const tracking=data.tracking_code||'Pending';
      const note=marker+' '+(data.selected_rate?.carrier||'')+' '+(data.selected_rate?.service||'')+' | Tracking: '+tracking+' | Shipping: $'+shippingAmount.toFixed(2);
      const patch:any={shipping_cost:nextShipping,internal_notes:[estimate.internal_notes,note].filter(Boolean).join('\n')};
      if(nextTotal!==null){
       patch.total=nextTotal;
       const paid=Number(estimate.amount_paid)||0;
       patch.amount_due=Math.max(0,Math.round((nextTotal-paid)*100)/100);
      }
      await svc.entities.Estimate.update(estimate.id,patch);
     }
     estimateUpdated=true;
    }else estimateWarning='Linked estimate not found';
   }catch(error){console.error('[jobReturnShipping] Estimate shipping sync failed',error);estimateWarning='Shipping label purchased, but estimate shipping could not be updated';}
  }else if(!skipBilling)estimateWarning='Job has no linked estimate';
  return Response.json({success:true,label_url:label,tracking_code:data.tracking_code||'',estimate_updated:estimateUpdated,shipping_already_charged:skipBilling,estimate_warning:estimateWarning});
 }
 return fail('Invalid action');
 }catch(e){console.error('[jobReturnShipping]',String(e?.message||e));return fail('Shipping request failed; check shipping history before retrying',503)}
}
