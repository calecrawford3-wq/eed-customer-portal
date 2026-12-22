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
 const [confirmedPermission,setConfirmedPermission]=useState(false),[editedText,setEditedText]=useState('');
 useEffect(()=>{setEditedText(preview?.body||'');},[preview]);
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
  if(!preview?.needsPreparation||lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   const {data}=await base44.functions.invoke('documentSms',{kind,documentId,action:'prepare_copy',confirmPublish:preview.needsPublish===true});
   if(!data?.copyReady||data.needsPreparation)throw new Error(data?.error||'Could not prepare the customer link.');
   setPreview(data);onSent?.();
  }catch(e){setError(errorFor(e));}finally{setBusy(false);lock.current=false;}
 };
 const copyText=async()=>{
  if(!preview?.copyReady||!editedText.trim())return;
  try{
   if(!navigator.clipboard?.writeText)throw new Error('Clipboard not available');
   await navigator.clipboard.writeText(editedText);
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
  <DialogContent className="min-w-0 gap-3 rounded-xl p-4 sm:p-6" style={{width:'min(32rem, calc(100vw - 24px))',maxWidth:'calc(100vw - 24px)',maxHeight:'calc(100dvh - 24px)',gridTemplateColumns:'minmax(0, 1fr)',overflowY:'auto',overflowX:'hidden',overflowWrap:'anywhere'}} onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onInteractOutside={e=>{if(busy)e.preventDefault();}}>
   <DialogHeader className="min-w-0 pr-6 text-left"><DialogTitle>Text {label[kind]||'document'}</DialogTitle>
    <DialogDescription>{preview?.copyOnly?'Copy the message and share it manually with your customer.':'Send from the shop number or copy the message to share yourself.'}</DialogDescription>
   </DialogHeader>
   {!preview&&!error&&<p className="text-sm text-slate-500">Preparing the text…</p>}
   {preview&&<div className="min-w-0 space-y-3">
    <p className="min-w-0 text-sm [overflow-wrap:anywhere]"><span className="font-medium">To:</span> {preview.recipient} {preview.to}</p>
    {preview.copyOnly&&<p className="text-sm text-amber-800">{preview.copyReason||'Shop texting is unavailable for this customer.'} Share through an agreed channel.</p>}
    <label className="block min-w-0 text-sm font-medium" htmlFor="document-text-copy">Message</label>
    <textarea id="document-text-copy" ref={copyField} readOnly={!preview.copyReady} value={editedText} onChange={e=>setEditedText(e.target.value)} aria-label="Message to edit and copy" rows={5} className="block w-full min-w-0 max-w-full rounded-lg border bg-slate-50 p-3 text-base resize-y [overflow-wrap:anywhere]"/>
    {!preview.copyOnly&&preview.copyReady&&<p className="text-xs text-slate-500">Edit the text for copying. Shop SMS sends the original message.</p>}
    {preview.needsPublish&&<p className="text-sm text-slate-600">Make this draft available first (changes status to Sent). No SMS is sent.</p>}
   </div>}
   {preview?.needsPermission&&!preview.copyOnly&&!outcome&&<label className="flex min-w-0 items-start gap-2 text-sm"><input className="mt-1 shrink-0" type="checkbox" checked={confirmedPermission} onChange={e=>setConfirmedPermission(e.target.checked)} disabled={busy}/><span className="min-w-0">The customer agreed to receive this document by text. This does not turn on future notifications.</span></label>}
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <DialogFooter className="min-w-0 gap-2 sm:flex-wrap sm:space-x-0">
    <Button variant="outline" className="w-full sm:w-auto" onClick={onClose} disabled={busy}>{outcome?'Close':'Cancel'}</Button>
    {preview&&(preview.needsPreparation?<Button variant="outline" className="w-full sm:w-auto whitespace-normal h-auto min-h-10" disabled={busy} onClick={prepareCopy}>{busy?'Preparing…':preview.needsPublish?'Make link available':'Prepare customer link'}</Button>
      :<Button variant={preview.copyOnly?'default':'outline'} className={`w-full sm:w-auto ${preview.copyOnly?'bg-[#e20404] text-white':''}`} disabled={busy||!preview.copyReady||!editedText.trim()} onClick={copyText}>Copy Text</Button>)}
    {!preview?.copyOnly&&!outcome&&<Button className="w-full sm:w-auto whitespace-normal h-auto min-h-10 bg-[#e20404] text-white" disabled={busy||!preview?.review||(preview.needsPermission&&!confirmedPermission)} onClick={send}>{busy?'Sending…':'Send from shop number'}</Button>}
   </DialogFooter>
  </DialogContent>
 </Dialog>;
}
