import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import OfferPaymentStages from "@/components/assistance/OfferPaymentStages";
import React, { useEffect, useMemo, useState, useRef } from "react";
import { useParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, CheckCircle2, Clock, Info, Loader2, ShieldCheck } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { parseOfferDate } from "@/lib/offerDate";
import { formatMoney } from "@/lib/money";
import PublicAssistanceShell from "@/components/assistance/PublicAssistanceShell";
import PlanSummary from "@/components/assistance/PlanSummary";
import PaymentsHistory from "@/components/assistance/PaymentsHistory";
import StatusBadge from "@/components/assistance/StatusBadge";
import FinancingJourney from "@/components/assistance/wizard/FinancingJourney";
import JourneyErrorBoundary from "@/components/assistance/wizard/JourneyErrorBoundary";
import LoanScheduleCard from "@/components/assistance/LoanScheduleCard";

// Only plain strings are ever handed to JSX from this payload.
const asText = (value) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

export default function EngineAssistanceOffer() {
  const { token } = useParams();
  const [requestRemainder, setRequestRemainder] = useState(false);
  const [paying, setPaying] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [banner, setBanner] = useState("");
  const [returnModal,setReturnModal]=useState(null);
  const [returnOutcome,setReturnOutcome]=useState("");
  const [approvedAmount,setApprovedAmount]=useState("");
  const [payerUrl,setPayerUrl]=useState("");
  const [sharing,setSharing]=useState(false);
  const [returnSaving,setReturnSaving]=useState(false);
  const checkedReturns=useRef(new Set());
  const [acornModal,setAcornModal]=useState(null);
  const [acornExpanded,setAcornExpanded]=useState(false);
  const acornFrame=useRef(null);
  useEffect(()=>{
    const receive=event=>{
      if(event.source===acornFrame.current?.contentWindow&&event.data?.type==="eed-acorn-preview-open")setAcornExpanded(true);
    };
    window.addEventListener("message",receive);
    return ()=>window.removeEventListener("message",receive);
  },[]);
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["engine-assistance-offer", token],
    queryFn: async () => {
      const res = await base44.functions.invoke("getPublicEngineAssistanceOffer", { token });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data;
    },
    retry: false,
  });

  useEffect(() => {
    if (params.get("payment") === "success") setBanner("success");
    if (params.get("payment") === "canceled") setBanner("canceled");
    if (params.get("autopay") === "canceled") setBanner("autopay_canceled");
  }, [params]);

  // Returning from the provider's hosted page is not proof of anything: the
  // server re-reads the session, then the offer is reloaded.
  const refreshIdentity = async () => {
    try {
      await base44.functions.invoke("engineAssistanceIdentity", { token, action: "status" });
    } catch {
      /* the stored status still renders */
    }
    await refetch();
  };

  useEffect(() => {
    if (params.get("identity") !== "done") return undefined;
    setBanner("identity");
    refreshIdentity();
    return undefined;
  }, [params, token]);

  // Returning from the provider's card setup proves nothing on its own: the
  // server reads that session back from Stripe before storing a method.
  useEffect(() => {
    if (params.get("autopay") !== "complete") return undefined;
    let live = true;
    (async () => {
      try {
        const res = await base44.functions.invoke("engineAssistanceFinancing", {
          token, action: "autopay_status", session_id: params.get("session_id") || "",
        });
        if (res.data?.error) throw new Error(res.data.error);
        if (live) setBanner(res.data?.autopay ? "autopay" : "autopay_pending");
      } catch (error) {
        toast.error(error?.message || "The saved payment method could not be confirmed");
      } finally {
        if (live) await refetch();
      }
    })();
    return () => { live = false; };
  }, [params, token, refetch]);

  // A success redirect is not proof of payment. Re-read the offer for a short
  // while so the page shows only what the provider actually confirmed.
  useEffect(() => {
    if (banner !== "success") return undefined;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      refetch();
      if (ticks >= 6) clearInterval(timer);
    }, 5000);
    return () => clearInterval(timer);
  }, [banner, refetch]);

  const offer = data?.offer;
  const loan = offer?.internal_loan;
  const loanActive = !!loan && ["active", "completed"].includes(loan.status);
  const returnVerified=!!offer?.verified_lender_session_ids?.includes(returnModal?.session_id);

  const checkout = async (pathway, consent, lender, partialSource, smallerAmountCents) => {
    setPaying(pathway);
    try {
      const res = await base44.functions.invoke("startEngineAssistanceCheckout", { token, pathway, consent: consent === true, lender, partial_source_session_id:partialSource||undefined, smaller_amount_cents:smallerAmountCents, guided: !!lender, replace_existing: true });
      if (res.data?.error) throw new Error(res.data.error);
      if (res.data?.checkout_url) {
        if(lender&&res.data?.session_id&&offer?.id)try{sessionStorage.setItem("eed-lender-return:"+offer.id,res.data.session_id);}catch{}
        window.location.href = res.data.checkout_url;
      }
      else throw new Error("Checkout could not be started");
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || "Checkout could not be started");
      await refetch();
    } finally {
      setPaying("");
    }
  };

  const sharePayment=async()=>{
    setSharing(true);
    try{const res=await base44.functions.invoke("engineAssistanceFinancing",{token,action:"share_payment"});if(res.data?.error)throw Error(res.data.error);const url=new URL(res.data.payment_path,window.location.origin);if(url.origin!==window.location.origin||!/^\/engine-assistance\/pay\/[a-f0-9]{64}$/.test(url.pathname))throw Error("Invalid payment link");setPayerUrl(url.href);}
    catch(e){toast.error(e?.response?.data?.error||e.message||"Unable to create payment link");}
    finally{setSharing(false);}
  };

  const reviewCheckoutReturn=async(sessionId,force=false)=>{
    if(!sessionId||(!force&&checkedReturns.current.has(sessionId)))return;
    checkedReturns.current.add(sessionId);
    try{
      const res=await base44.functions.invoke("engineAssistanceFinancing",{token,action:"checkout_return",session_id:sessionId});
      if(res.data?.error)throw new Error(res.data.error);
      if(res.data?.reported){try{sessionStorage.removeItem("eed-lender-return:"+offer.id);}catch{}return;}
      setReturnOutcome("");
      setApprovedAmount("");
      setReturnModal({...res.data,saved:false});
      if(res.data?.payment_verified)await refetch();
    }catch(error){
      checkedReturns.current.delete(sessionId);
      if(force)toast.error(error?.response?.data?.error||error.message);
    }
  };
  useEffect(()=>{
    if(!offer?.id)return;
    let remembered="";try{if(offer?.id)remembered=sessionStorage.getItem("eed-lender-return:"+offer.id)||"";}catch{}
    const session=offer?.pending_lender_return?.session_id||remembered;
    const success=params.get("payment")==="success"?params.get("session_id"):null;
    if(session||success)reviewCheckoutReturn(session||success);
  },[offer?.id,offer?.pending_lender_return?.session_id,params,token]);
  const saveReturnOutcome=async()=>{
    if(!returnModal||!returnOutcome||returnSaving)return;
    setReturnSaving(true);
    try{
      const res=await base44.functions.invoke("engineAssistanceFinancing",{token,action:"report_lender_outcome",session_id:returnModal.session_id,lender:returnModal.lender,outcome:returnOutcome,approved_amount_cents:returnOutcome==="insufficient_amount"?Math.round(Number(approvedAmount)*100):undefined});
      if(res.data?.error)throw new Error(res.data.error);
      try{sessionStorage.removeItem("eed-lender-return:"+offer.id);}catch{}
      await refetch();
      setReturnModal(m=>m?{...m,saved:true}:null);
    }catch(error){toast.error(error?.response?.data?.error||error.message||"Outcome could not be saved");}
    finally{setReturnSaving(false);}
  };

  // On returning from the lender, refresh the saved status without guessing
  // whether a customer finished, was declined, or received funding.
  useEffect(() => {
    if (!offer?.id) return undefined;
    const refreshOnReturn=()=>{if(document.visibilityState==="visible")refetch();};
    document.addEventListener("visibilitychange",refreshOnReturn);
    window.addEventListener("pageshow",refreshOnReturn);
    return ()=>{document.removeEventListener("visibilitychange",refreshOnReturn);window.removeEventListener("pageshow",refreshOnReturn);};
  },[offer?.id,refetch]);

  const openAcorn = async () => {
    try {
      if(offer.checkout_open && !await runFinancing("close_checkout")) return;
      const res=await base44.functions.invoke("engineAssistanceFinancing",{token,action:"start_acorn",guided:true,amount_cents:Math.round(offer.acorn.amount*100),consent:true});
      if(res.data?.error)throw new Error(res.data.error);
      const url=new URL(res.data.application_url);
      if(url.origin!=="https://www.acornfinance.com")throw new Error("Invalid financing link");
      const {amount,reference}=res.data.widget||{};
      if(!Number.isInteger(amount)||!/^eed-[a-f0-9-]{36}$/.test(reference))throw new Error("Invalid widget configuration");
      setAcornExpanded(false);
      setAcornModal({amount,url:url.href,frame:"/acorn-paw.html?"+new URLSearchParams({amount:String(amount),reference})});
      await refetch();
    } catch(error){toast.error(error?.response?.data?.error||error.message||"Unable to open Acorn");}
  };

  const runFinancing = async (action, payload = {}, successMessage) => {
    if (actionBusy) return;
    setActionBusy(
      action === "request_internal" ? "request"
        : action === "sign_disclosures" ? "sign"
          : action === "change_plan" ? "change"
            : "cancel",
    );
    try {
      const res = await base44.functions.invoke("engineAssistanceFinancing", { token, action, ...payload });
      if (res.data?.error) throw new Error(res.data.error);
      if (successMessage) toast.success(successMessage);
      await refetch();
      return true;
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message || "This action could not be completed");
      return false;
    } finally {
      setActionBusy("");
    }
  };

  if (isLoading) {
    return <PublicAssistanceShell title="Your assistance offer"><div className="flex items-center gap-2 text-sm text-slate-500 py-12"><Loader2 className="h-4 w-4 animate-spin" /> Loading your offer…</div></PublicAssistanceShell>;
  }

  if (isError || !offer) {
    return (
      <PublicAssistanceShell title="Offer unavailable">
        <Card><CardContent className="p-6 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 flex-none mt-0.5" />
          <div>
            <p className="font-medium text-slate-900">This offer link is no longer active.</p>
            <p className="text-sm text-slate-600 mt-1">Contact Elite Engine Development and we will send a current offer.</p>
          </div>
        </CardContent></Card>
      </PublicAssistanceShell>
    );
  }

  const paid = offer.paid || Number(offer.balance_due) <= 0;
  const verifiedAt = parseOfferDate(offer.deposit_verified_at);

  return (
    <PublicAssistanceShell
      title={asText(offer.applicant_first_name) ? `${asText(offer.applicant_first_name)}, here is your engine assistance offer` : "Your engine assistance offer"}
      subtitle={[asText(offer.fund_name), asText(offer.offer_number) ? `Offer ${asText(offer.offer_number)}` : ""].filter(Boolean).join(" · ")}
    >
      <div className="space-y-4">
        {offer.new_internal_financing_closed && !paid && !loanActive && <p className="rounded-lg border bg-slate-50 p-3 text-sm">New Elite in-house financing and plan changes are no longer available. Financing through trusted third-party partners remains available. Existing issued agreements are subject to their terms.</p>}
        {banner === "success" && !paid && !loanActive && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 flex items-start gap-2">
            <Clock className="h-4 w-4 mt-0.5 flex-none" />
            <p>Thank you. The payment processor is confirming your payment — this page updates as soon as it is verified. You will also receive a confirmation from Elite.</p>
          </div>
        )}
        {banner === "identity" && !offer.identity?.verified && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 flex items-start gap-2">
            <Clock className="h-4 w-4 mt-0.5 flex-none" />
            <p>Thanks — the identity provider is confirming your check. This page updates when the result is verified. Nothing is owed in the meantime.</p>
          </div>
        )}
        {offer.identity?.verified && !loanActive && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 mt-0.5 flex-none" />
            <p>Your identity is verified. Continue with your agreement and deposit below.</p>
          </div>
        )}
        {banner === "autopay" && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 mt-0.5 flex-none" />
            <p>Your payment method was saved with Stripe. Nothing was charged, and Elite will contact you before any installment is collected.</p>
          </div>
        )}
        {banner === "autopay_pending" && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 flex items-start gap-2">
            <Clock className="h-4 w-4 mt-0.5 flex-none" />
            <p>Stripe has not confirmed the saved card yet. This page updates when it does.</p>
          </div>
        )}
        {banner === "autopay_canceled" && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700 flex items-start gap-2">
            <Info className="h-4 w-4 mt-0.5 flex-none" />
            <p>No card was saved. Autopay is optional and nothing else changed.</p>
          </div>
        )}
        {banner === "canceled" && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700 flex items-start gap-2">
            <Info className="h-4 w-4 mt-0.5 flex-none" />
            <p>Checkout was left before confirmation. Check the verified payment history below. Your offer is still open{parseOfferDate(offer.expires_on) ? ` through ${format(parseOfferDate(offer.expires_on), "MMM d, yyyy")}` : ""}.</p>
          </div>
        )}

        <Card><CardContent className="p-4 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={offer.status} />
            {offer.expires_on && (
              <span className="text-xs text-slate-600">
                {offer.expired ? "Expired" : "Valid through"} {format(parseOfferDate(offer.expires_on), "MMM d, yyyy")}
              </span>
            )}
            {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          </div>
          <PlanSummary offer={offer} />
        </CardContent></Card>

        {loanActive ? (
          <Card><CardContent className="p-4 sm:p-6 space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 flex-none" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">Your deposit is verified and your in-house plan is active</p>
                <p className="text-sm text-slate-600 mt-1">
                  {formatMoney(offer.deposit_amount)} deposit received{verifiedAt ? ` on ${format(verifiedAt, "MMM d, yyyy")}` : ""}. Elite finances {formatMoney(loan.principal)} — the two amounts are separate obligations and neither is charged twice.
                </p>
              </div>
            </div>
            <LoanScheduleCard loan={loan} />
            <p className="text-[11px] text-slate-500">Installments are billed directly by Elite Engine Development, not through this page.</p>
          </CardContent></Card>
        ) : paid ? (
          <Card><CardContent className="p-4 sm:p-6 flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-emerald-600 flex-none" />
            <div>
              <p className="font-semibold text-slate-900">{Number(offer.total) <= 0 ? "Fully covered by the fund" : "Paid in full"}</p>
              <p className="text-sm text-slate-600 mt-1">
                {Number(offer.total) <= 0
                  ? "Your fund assistance covers this build in full. Elite will be in touch about the build."
                  : `Your assistance is funded and Elite will be in touch about the build. Total paid ${formatMoney(offer.paid_amount)}.`}
              </p>
            </div>
          </CardContent></Card>
        ) : offer.expired ? (
          <Card><CardContent className="p-4 sm:p-6 flex items-start gap-3">
            <Clock className="h-5 w-5 text-amber-600 flex-none mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">This offer has expired</p>
              <p className="text-sm text-slate-600 mt-1">Contact Elite Engine Development and we will confirm whether the award can be extended.</p>
            </div>
          </CardContent></Card>
        ) : offer.new_internal_financing_closed && loan?.status === "pending_approval" && !loan?.signed_at ? (<div className="rounded-lg border p-4 space-y-3"><p>This pending request cannot be approved under the retired program. Withdraw the request to explore available partner financing or contact Elite.</p><Button variant="outline" onClick={() => runFinancing("cancel_request", {}, "Request withdrawn")}>Withdraw request</Button></div>) : !["pending_approval", "approved"].includes(loan?.status) && (!requestRemainder || !offer.internal_financing_unlocked) ? (
          <OfferPaymentStages offer={offer} paying={paying} onCheckout={checkout}
            onRequest={async () => {
              if (!offer.internal_financing_unlocked) return;
              if (offer.checkout_open && !await runFinancing("close_checkout")) return;
              setRequestRemainder(true);
            }}
            onSharePayment={sharePayment} sharing={sharing}
            onReviewReturn={()=>reviewCheckoutReturn(offer.pending_lender_return?.session_id,true)}
            onAcornLaunch={openAcorn}
            onAcornRefresh={refetch}
            onCancel={() => runFinancing("cancel_request", {}, "Request withdrawn")}
          />
        ) : (
          <JourneyErrorBoundary onRecover={refetch}>
            <FinancingJourney
              offer={offer}
              paying={paying}
              actionBusy={actionBusy}
              onCheckout={checkout}
              onRequest={(payload) => runFinancing("request_internal", payload || {}, "Financing application submitted. Elite will review it by hand.")}
              onSign={(payload) => runFinancing("sign_disclosures", {
                signature_name: payload?.name,
                signature_paths: payload?.signature_paths,
                esign_consent: payload?.esign_consent === true,
                accept_terms: payload?.accept_terms === true,
                terms_change_accepted: payload?.terms_change_accepted === true,
                autopay_authorized: payload?.autopay_authorized === true,
              }, "Agreement signed")}
              onChangePlan={(payload) => runFinancing("change_plan", payload || {}, "Payment plan change sent to Elite for review.")}
              onCancel={() => runFinancing("cancel_request", {}, "In-house financing request withdrawn")}
              token={token}
              onIdentityChanged={refreshIdentity}
            />
          </JourneyErrorBoundary>
        )}

        <Dialog open={!!payerUrl} onOpenChange={open=>{if(!open)setPayerUrl("");}}>
         <DialogContent className="max-w-md w-[calc(100%-24px)]"><DialogHeader><DialogTitle>Send payment request</DialogTitle><DialogDescription>Share a payment-only link for the current outstanding balance. It does not share your private application or financing results.</DialogDescription></DialogHeader>
          <input readOnly aria-label="Payment link" value={payerUrl} className="border rounded p-2 w-full text-sm"/>
          <Button onClick={async()=>{try{await navigator.clipboard.writeText(payerUrl);toast.success("Payment link copied");}catch{toast.error("Select and copy the link above");}}}>Copy payment link</Button>
          <Button variant="outline" onClick={()=>{window.location.href="mailto:?subject="+encodeURIComponent("Elite Engine Development payment request")+"&body="+encodeURIComponent("Please use this secure link to pay the outstanding balance: "+payerUrl);}}>Send by email</Button>
          {typeof navigator.share==="function"&&<Button variant="outline" onClick={()=>navigator.share({title:"Payment request",url:payerUrl}).catch(()=>{})}>Share link</Button>}
         </DialogContent>
        </Dialog>
        <Dialog open={!!returnModal} onOpenChange={open=>{if(!open&&(returnModal?.saved||returnModal?.paid_or_pending)){if(returnModal?.paid_or_pending)try{sessionStorage.removeItem("eed-lender-return:"+offer.id);}catch{}setReturnModal(null);}}}>
         <DialogContent className="w-[calc(100%-24px)] max-w-md max-h-[90dvh] overflow-y-auto rounded-xl" onInteractOutside={e=>e.preventDefault()} onEscapeKeyDown={e=>{if(!returnModal?.saved&&!returnModal?.paid_or_pending)e.preventDefault();}}>
          {returnModal&&<>
           <DialogHeader className="pr-6"><DialogTitle>{returnModal.paid_or_pending?"Payment confirmation":returnModal.saved?"Financing review updated":"What did "+returnModal.label+" decide?"}</DialogTitle><DialogDescription>{formatMoney(returnModal.amount)} · {returnModal.pathway==="deposit_lender"?"Deposit":returnModal.pathway==="remainder_affirm"?"Remaining balance":"Full balance"}</DialogDescription></DialogHeader>
           {!returnModal.saved&&!returnModal.paid_or_pending&&<>
            <p className="text-sm">Select what happened during your lender checkout. You can choose not to disclose a credit decision.</p>
            <select className="border rounded-lg p-3 w-full text-sm" value={returnOutcome} onChange={e=>setReturnOutcome(e.target.value)}><option value="">Choose outcome</option><option value="declined">Not approved</option><option value="insufficient_amount">Approved for less than requested</option><option value="approved_not_accepted">Approved, but did not accept</option><option value="unsuitable_terms">Terms were unsuitable</option><option value="technical_issue">Technical issue</option><option value="not_completed">Did not complete application</option><option value="prefer_not_to_say">Prefer not to say</option></select>
            {returnOutcome==="insufficient_amount"&&<label className="block text-sm space-y-1"><span>Amount the lender offered ($)</span><input className="w-full border rounded-lg p-3" type="number" inputMode="decimal" min="0.01" max={Math.max(0,returnModal.amount-.01)} step="0.01" value={approvedAmount} onChange={e=>setApprovedAmount(e.target.value)}/><span className="block text-xs text-slate-500">This is your reported amount, not a guaranteed approval. A new checkout may require another lender decision.</span></label>}
            <Button className="w-full" disabled={!returnOutcome||returnSaving||(returnOutcome==="insufficient_amount"&&(!Number.isFinite(Number(approvedAmount))||Number(approvedAmount)<=0||Math.round(Number(approvedAmount)*100)>=Math.round(returnModal.amount*100)))} onClick={saveReturnOutcome}>{returnSaving?"Saving…":"Save and continue"}</Button>
           </>}
           {returnModal.paid_or_pending&&!offer.paid&&!returnVerified&&<p className="text-sm">Waiting for verified payment confirmation. Do not start another checkout yet.</p>}
           {(returnModal.saved||(returnModal.paid_or_pending&&returnVerified&&!offer.paid))&&<>
            {offer.financing_guide?.next&&(offer.financing_guide.continuation!=null||offer.acorn?.review_complete!==false)?<div className="rounded-lg border p-3 space-y-2"><p className="text-xs text-slate-500">Next financing option</p><p className="font-semibold">{offer.financing_guide.next.label} · {formatMoney(offer.financing_guide.next.amount??offer.financing_guide.amount)}</p>{offer.financing_guide.next.partial&&<p className="text-xs text-slate-500">Based on your reported approval. New lender confirmation required. Estimated balance after payment: {formatMoney(Math.max(0,offer.balance_due-offer.financing_guide.next.amount))}.</p>}<Button className="w-full" disabled={!!paying} onClick={()=>checkout(offer.financing_guide.stage==="deposit"?"deposit_lender":offer.financing_guide.stage==="remainder"?"remainder_affirm":"finance_full",true,offer.financing_guide.next.type,offer.financing_guide.next.source_session_id)}>Continue to {offer.financing_guide.next.label}</Button></div>:offer.acorn?.eligible&&offer.acorn?.review_complete===false&&offer.financing_guide?.continuation==null?<div className="rounded-lg border p-3 space-y-2"><p className="text-xs text-slate-500">Next financing option</p><p className="font-semibold">Acorn Finance · {formatMoney(offer.acorn.amount)}</p><Button className="w-full" onClick={()=>{setReturnModal(null);openAcorn();}}>Continue to Acorn</Button></div>:offer.internal_financing_unlocked?<Button className="w-full" onClick={()=>{setReturnModal(null);setRequestRemainder(true);}}>Review additional payment option</Button>:!offer.deposit_verified&&offer.financing_guide?.stage==="deposit"&&offer.financing_guide?.all_reviewed?<Button className="w-full" disabled={!!paying||!offer.pathways?.deposit_internal?.enabled} onClick={()=>checkout("deposit_card",false)}>Pay required deposit · {formatMoney(offer.deposit_outstanding)}</Button>:<p className="text-sm">Return to your offer to review the next available payment option.</p>}
           </>}
           {(returnModal.saved||returnModal.paid_or_pending)&&<Button variant="outline" onClick={()=>{if(returnModal?.paid_or_pending)try{sessionStorage.removeItem("eed-lender-return:"+offer.id);}catch{}setReturnModal(null);}}>Return to offer</Button>}
          </>}
         </DialogContent>
        </Dialog>

        <Dialog open={!!acornModal} onOpenChange={open=>{if(!open){setAcornModal(null);setAcornExpanded(false);refetch();}}}>
          <DialogContent className={`w-[calc(100%-24px)] max-h-[90dvh] rounded-2xl flex flex-col overflow-y-auto p-4 gap-3 bg-white text-slate-900 ${acornExpanded?"max-w-[740px] h-[88dvh]":"max-w-[440px]"}`} onInteractOutside={e=>e.preventDefault()}>
            <DialogHeader className="pr-6 text-left"><DialogTitle className="text-xl font-semibold tracking-tight">Financing options</DialogTitle><DialogDescription>Powered by Acorn Finance</DialogDescription></DialogHeader>
            {acornModal&&<>
              {!acornExpanded&&<div className="rounded-xl bg-slate-50 border border-slate-100 p-4">
                <p className="text-xs font-medium text-slate-500">Requested loan amount</p>
                <p className="text-3xl font-bold tracking-tight mt-1">{formatMoney(acornModal.amount)}</p>
                <p className="text-xs text-slate-500 mt-1">Compare offers from multiple lenders with one application.</p>
              </div>}
              <iframe ref={acornFrame} title="Acorn financing options" className={`w-full rounded-lg border-0 ${acornExpanded?"flex-1 min-h-[240px]":"h-[120px] shrink-0"}`} src={acornModal.frame} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer"/>
              <a className="text-xs text-center text-slate-500 underline underline-offset-2 shrink-0" href={acornModal.url} target="_blank" rel="noopener noreferrer">Trouble with the widget? Open Acorn directly</a>
              {!acornExpanded&&<div className="flex gap-2 items-start text-xs text-slate-500 leading-relaxed"><ShieldCheck className="w-4 h-4 shrink-0 mt-0.5"/><p>Acorn handles your application. Actual rates and terms depend on lender approval. Return here when finished to check your status.</p></div>}
            </>}
          </DialogContent>
        </Dialog>
        <PaymentsHistory payments={offer.payments || []} />

        {offer.financing_note && (
          <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 mt-0.5 flex-none" />
            {offer.financing_note}
          </p>
        )}

        {offer.terms_text && (
          <Card><CardContent className="p-4 text-xs text-slate-500 whitespace-pre-wrap">{offer.terms_text}</CardContent></Card>
        )}
      </div>
    </PublicAssistanceShell>
  );
}