import React,{useEffect,useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {toast} from 'sonner';

const label={estimate:'estimate',invoice:'invoice',additional_work:'approval link'};
const errorFor=(err)=>err?.response?.data?.error||err?.message||'Texting is temporarily unavailable.';

export default function DocumentTextDialog({draft,onClose,onSent}){
 const {kind,documentId}=draft||{};
 const [preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[outcome,setOutcome]=useState('');
 const lock=useRef(false),copyField=useRef(null);
 const [confirmedPermission,setConfirmedPermission]=useState(false);
 useEffect(()=>{
  let active=true;
  setPreview(null);setError('');setOutcome('');setConfirmedPermission(false);
  if(!documentId)return;
  base44.functions.invoke('documentSms',{kind,documentId,action:'preview'})
   .then(r=>{if(active)(r.data?.review||r.data?.copyOnly)?setPreview(r.data):setError(r.data?.error||'Could not open the preview.');})
   .catch(e=>{if(active)setError(errorFor(e));});
  return ()=>{active=false;};
 },[kind,documentId]);
 const prepareCopy=async()=>{
  if(!preview?.copyOnly||!preview.needsPreparation||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const {data}=await base44.functions.invoke('documentSms',{kind,documentId,action:'prepare_copy',confirmPublish:preview.needsPublish===true});
   if(!data?.copyOnly||data.needsPreparation)throw new Error(data?.error||'Could not prepare the customer link.');
   setPreview(data);onSent?.();
  }catch(e){setError(errorFor(e));}finally{setBusy(false);lock.current=false;}
 };
 const copyText=async()=>{
  if(!preview?.copyOnly||preview.needsPreparation||!preview.body)return;
  try{
   if(!navigator.clipboard?.writeText)throw new Error('Clipboard not available');
   await navigator.clipboard.writeText(preview.body);
   toast.success('Text copied. Nothing was sent.');
  }catch{
   const field=copyField.current;
   if(field){field.focus();field.select();field.setSelectionRange(0,field.value.length);}
   toast.info('Text selected. Use your device’s Copy command.');
  }
 };
 const send=async()=>{
  if(preview?.copyOnly||!preview?.review||lock.current||outcome||(preview.needsPermission&&!confirmedPermission))return;
  lock.current=true;setBusy(true);setError('');
  try{
   const {data}=await base44.functions.invoke('documentSms',{kind,documentId,action:'send',review:preview.review,requestId:crypto.randomUUID(),confirmedPermission});
   if(['sent','unknown','failed'].includes(data?.status))onSent?.(data);
   if(data?.status==='sent'){
    toast.success('Text accepted by the shop phone provider.');
    if(!data.logged)toast.warning('Text accepted, but the conversation log could not be saved.');
    onClose();
   }else if(data?.status==='unknown'){
    setOutcome('unknown');setError('Delivery wasn’t confirmed. It may still arrive. Check the text inbox with Cale before retrying.');
   }else if(data?.status==='failed'){
    setOutcome('failed');setError('The phone provider rejected the text. Check the customer’s number before trying again.');
   }else{setOutcome('unknown');setError(data?.error||'Delivery could not be confirmed. Check the inbox before retrying.');}
  }catch(e){
   setOutcome('error');setError(errorFor(e));
  }finally{setBusy(false);lock.current=false;}
 };
 return <Dialog open={!!draft} onOpenChange={open=>{if(!open&&!busy)onClose();}}>
  <DialogContent className="sm:max-w-lg" onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onInteractOutside={e=>{if(busy)e.preventDefault();}}>
   <DialogHeader><DialogTitle>Text {label[kind]||'document'}</DialogTitle>
    <DialogDescription>{preview?.copyOnly?'Copy the message and share it manually with your customer.':'Send from the Elite shop number without opening your phone’s Messages app.'}</DialogDescription>
   </DialogHeader>
   {!preview&&!error&&<p className="text-sm text-slate-500">Preparing the text…</p>}
   {preview&&<div className="space-y-3">
    <p className="text-sm"><span className="font-medium">To:</span> {preview.recipient} {preview.to}</p>
    {preview.copyOnly?<><p className="text-sm text-amber-800">The shop number supports US and Canadian numbers only. Share with the customer through an agreed channel.</p>
     <textarea ref={copyField} readOnly value={preview.body} aria-label="Message to copy" rows={5} className="w-full rounded-lg border bg-slate-50 p-3 text-sm resize-y"/>
     {preview.needsPublish&&<p className="text-sm text-slate-600">Make this draft available to the customer first (changes status to Sent). No SMS is sent.</p>}
    </>:<div className="whitespace-pre-wrap break-words rounded-lg border bg-slate-50 p-3 text-sm">{preview.body}</div>}
   </div>}
   {preview?.needsPermission&&!outcome&&<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmedPermission} onChange={e=>setConfirmedPermission(e.target.checked)} disabled={busy}/><span>The customer agreed to receive this document by text. This does not turn on future notifications.</span></label>}
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <DialogFooter>
    <Button variant="outline" onClick={onClose} disabled={busy}>{outcome?'Close':'Cancel'}</Button>
    {preview?.copyOnly?(
     preview.needsPreparation?<Button className="bg-[#e20404] text-white" disabled={busy} onClick={prepareCopy}>{busy?'Preparing…':preview.needsPublish?'Make link available':'Prepare customer link'}</Button>
      :<Button className="bg-[#e20404] text-white" disabled={busy} onClick={copyText}>Copy Text</Button>
    ):!outcome&&<Button className="bg-[#e20404] text-white" disabled={busy||!preview||(preview.needsPermission&&!confirmedPermission)} onClick={send}>{busy?'Sending…':'Send from shop number'}</Button>}
   </DialogFooter>
  </DialogContent>
 </Dialog>;
}
