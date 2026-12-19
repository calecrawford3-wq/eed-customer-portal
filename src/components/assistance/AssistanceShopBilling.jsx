import React,{useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import PrintableEstimate from '@/components/PrintableEstimate';
import PrintableInvoice from '@/components/PrintableInvoice';
import {formatMoney} from '@/lib/money';
import {billingAction,convertEafEstimate,entityRows,refreshEafBilling} from '@/lib/assistanceShopBilling';
import {toast} from 'sonner';

const heading='flex flex-wrap items-center justify-between gap-3 rounded border bg-white p-4 print:hidden';
function Summary({total,paid,due}){
 return <div aria-label="Payment status" className="flex flex-wrap gap-5 rounded border bg-slate-50 p-3 text-sm">
  <span>Total <strong>{formatMoney(total)}</strong></span><span>Paid <strong>{formatMoney(paid)}</strong></span><span>Balance due <strong>{formatMoney(due)}</strong></span>
 </div>;
}
export function AssistanceEstimateBilling({estimate,customer,settings,customerEngine,platform,parts}){
 const qc=useQueryClient(), navigate=useNavigate();
 const offers=useQuery({queryKey:['eaf-billing-offers',estimate.build_id,estimate.customer_id],enabled:!!estimate.build_id,
   queryFn:async()=>entityRows(await base44.entities.EngineAssistanceOffer.filter({build_id:estimate.build_id,customer_id:estimate.customer_id}))});
 const offer=offers.data?.length===1?offers.data[0]:null;
 const convert=useMutation({mutationFn:()=>convertEafEstimate(estimate,offer?.id),onSuccess:inv=>{
  refreshEafBilling(qc);toast.success('Invoice ready');navigate('/InvoiceDetail?id='+inv.id);
 },onError:e=>toast.error(e.message)});
 const doc=offer?{...estimate,amount_paid:offer.paid_amount,deposit_required:Number(offer.deposit_amount)>0,deposit_amount:offer.deposit_amount,deposit_paid:offer.deposit_verified,payments:offer.payments||[]}:estimate;
 const invoiceId=estimate.invoice_id||offer?.shop_invoice_id;
 return <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-8">
   <div className={heading}><div><h1 className="text-xl font-bold">{estimate.estimate_number}</h1><p className="text-sm text-slate-600">Engine Assistance estimate</p></div>
   <div className="flex flex-wrap gap-2">
    <Button asChild variant="outline"><Link to="/Estimates">Estimates</Link></Button>
    {offer?.job_id&&<Button asChild variant="outline"><Link to={'/JobCard?id='+offer.job_id+'&tab=billing'}>Open Job</Link></Button>}
    {invoiceId?<Button asChild><Link to={'/InvoiceDetail?id='+invoiceId}>Open Invoice</Link></Button>:
     <Button disabled={convert.isPending||!offer} onClick={()=>convert.mutate()}>{convert.isPending?'Converting…':'Convert to Invoice'}</Button>}
   </div></div>
   {offer?<Summary total={offer.total??estimate.total} paid={offer.paid_amount} due={offer.balance_due}/>:<p role="status" className="text-sm text-slate-600">{offers.isPending?'Loading payment status…':'Could not verify the linked assistance offer.'}</p>}
   <p className="text-sm text-slate-600 print:hidden">The original offer controls the award and payments. Converting carries over payments already received. In-house loan billing stays in Engine Assistance.</p>
   <div className="print:hidden">{parts}</div>
   <PrintableEstimate estimate={doc} customer={customer} settings={settings} customerEngine={customerEngine} platform={platform}/>
 </div>;
}
export function AssistanceInvoiceBilling({invoice,customer,settings,customerEngine,platform,specSheet}){
 const qc=useQueryClient();
 const [open,setOpen]=useState(false),[amount,setAmount]=useState(''),[method,setMethod]=useState('cash'),[note,setNote]=useState(''),[date,setDate]=useState(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const request=useRef(null),inFlight=useRef(false);
 const read=useQuery({queryKey:['eaf-billing-invoice',invoice.id],queryFn:()=>billingAction('sync_shop_invoice',{offer_id:invoice.assistance_offer_id,invoice_id:invoice.id}),retry:false});
 const current=read.data?.invoice||invoice;
 const record=useMutation({mutationFn:()=>billingAction('record_manual_payment',{
  offer_id:invoice.assistance_offer_id,invoice_id:invoice.id,request_id:request.current,amount:Number(amount),method,note,date,
 }),onSuccess:()=>{
  refreshEafBilling(qc);toast.success('Payment recorded');setOpen(false);setAmount('');setNote('');request.current=null;
 },onError:e=>{toast.error(e.message);refreshEafBilling(qc);},onSettled:()=>{inFlight.current=false;}});
 const valid=Number(amount)>0&&Number(amount)<=Number(current.balance_due)&&/^\d{4}-\d{2}-\d{2}$/.test(date);
 return <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-8">
  <div className={heading}><div><h1 className="text-xl font-bold">{invoice.invoice_number}</h1><p className="text-sm text-slate-600">Engine Assistance invoice · {current.status==='partial'?'Partially paid':current.status}</p></div>
  <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/Invoices">Invoices</Link></Button>
  <Button asChild variant="outline"><Link to={'/EstimateDetail?id='+invoice.estimate_id}>Open Estimate</Link></Button>
  <Button variant="outline" onClick={()=>window.print()}>Print</Button>
  <Button disabled={!(Number(current.balance_due)>0)||!read.data?.invoice||open} onClick={()=>{setAmount(String(current.balance_due));setOpen(true);}}>Record Payment</Button></div></div>
  <Summary total={current.total} paid={current.amount_paid} due={current.balance_due}/>
  <p className="text-sm text-slate-600 print:hidden">{read.isError?'Payment status could not be confirmed. Refresh before recording a payment.':'Cash and check payments record against the same EAF balance. For online payment, use the original assistance offer.'}</p>
  {open&&<form className="space-y-3 rounded border bg-white p-4 print:hidden" onSubmit={e=>{e.preventDefault();if(!valid||inFlight.current)return;inFlight.current=true;request.current??=crypto.randomUUID();record.mutate();}}>
    <div className="grid gap-2 sm:grid-cols-3">
      <label>Amount received<input required type="number" min=".01" max={current.balance_due} step=".01" value={amount} onChange={e=>{setAmount(e.target.value);request.current=null;}} disabled={record.isPending} className="block w-full rounded border p-2"/></label>
      <label>Method<select value={method} onChange={e=>{setMethod(e.target.value);request.current=null;}} disabled={record.isPending} className="block w-full rounded border p-2"><option value="cash">Cash</option><option value="check">Check</option><option value="other">Other offline</option></select></label>
      <label>Date received<input type="date" required value={date} onChange={e=>{setDate(e.target.value);request.current=null;}} disabled={record.isPending} className="block w-full rounded border p-2"/></label>
    </div>
    <label className="block">Note<input value={note} onChange={e=>setNote(e.target.value)} disabled={record.isPending} className="block w-full rounded border p-2"/></label>
    <div className="flex gap-2"><Button type="submit" disabled={!valid||record.isPending}>{record.isPending?'Recording…':'Record received payment'}</Button>
    <Button type="button" variant="outline" disabled={record.isPending} onClick={()=>{setOpen(false);request.current=null;}}>Cancel</Button></div>
  </form>}
  {!!current.payments?.length&&<div className="rounded border bg-white p-4 print:hidden"><h2 className="font-semibold">Payment history</h2>{current.payments.map((p,i)=><div key={i} className="flex justify-between gap-3 border-b py-2 text-sm"><span>{p.date||'Date not recorded'} · {p.method}</span><strong>{formatMoney(p.amount)}</strong></div>)}</div>}
  <PrintableInvoice invoice={current} customer={customer} settings={settings} customerEngine={customerEngine} platform={platform} specSheet={specSheet}/>
 </div>;
}

