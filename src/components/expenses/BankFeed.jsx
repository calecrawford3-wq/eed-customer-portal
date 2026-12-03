import React,{useState} from "react";
import {base44} from "@/api/base44Client";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "@/components/ui/select";
import {toast} from "sonner";
const categories=["parts_cogs","supplies","tools_equipment","shipping","utilities","rent","labor","marketing","insurance","taxes","warranty_repair","other"];
const invoke=async(name,body)=>{try{const r=await base44.functions.invoke(name,body);const d=r.data||r;if(d.error)throw Error(d.error);return d;}catch(e){throw Error(e?.response?.data?.error||e?.data?.error||e?.message||"Bank request failed");}};
function BankOwnerDraw({transaction, accounts, ledger, busy, reconcile}) {
 const [accountId, setAccountId] = useState("");
 const [choice, setChoice] = useState("");
 const distributions = accounts.filter(a => a.kind === "equity" && a.active !== false);
 const selectedAccount = distributions.length === 1 ? distributions[0].id : accountId;
 const candidates = ledger.filter(entry => entry.source_type === "owner_draw" && !entry.bank_transaction_id &&
  entry.amount_cents === -Math.round(Number(transaction.amount) * 100) &&
  Math.abs(Date.parse(String(entry.occurred_at).slice(0, 10)) - Date.parse(transaction.date)) <= 7 * 86400000);
 const selection = candidates.length ? choice : "new";
 const newDraw = selection === "new";
 const canRecord = newDraw ? distributions.some(a => a.id === selectedAccount) : candidates.some(e => e.id === selection);
 return <>
  {candidates.length > 0 && <Select value={choice} onValueChange={setChoice} disabled={busy}>
   <SelectTrigger aria-label="Choose a new or existing owner draw" className="w-full sm:w-56"><SelectValue placeholder="New or existing draw?"/></SelectTrigger>
   <SelectContent><SelectItem value="new">Record a new draw</SelectItem>
    {candidates.map(e => <SelectItem key={e.id} value={e.id}>{String(e.occurred_at).slice(0,10)} · {e.memo || "Owner draw"}</SelectItem>)}
   </SelectContent></Select>}
  {newDraw && distributions.length > 1 && <Select value={accountId} onValueChange={setAccountId} disabled={busy}>
   <SelectTrigger aria-label="Distributions account" className="w-full sm:w-48"><SelectValue placeholder="Distributions account"/></SelectTrigger>
   <SelectContent>{distributions.map(a => <SelectItem value={a.id} key={a.id}>{a.name}</SelectItem>)}</SelectContent>
  </Select>}
  {newDraw && !distributions.length && <span className="text-sm">Add or reactivate a Distributions account in Accounting.</span>}
  <Button size="sm" disabled={busy || !canRecord} onClick={() => reconcile(transaction.id, "owner_draw",
   newDraw ? {distribution_account_id:selectedAccount} : {draw_entry_id:selection})}>
   {selection && !newDraw ? "Link existing draw" : "Record owner draw"}
  </Button>
 </>;
}

export default function BankFeed({expenses=[], accounts=[], ledger=[]}){
 const qc=useQueryClient(),[busy,setBusy]=useState(false),[token,setToken]=useState(""),[cat,setCat]=useState({}),[days,setDays]=useState("7"),[choosing,setChoosing]=useState(null),[available,setAvailable]=useState([]),[selected,setSelected]=useState([]);
 const {data:pos=[]}=useQuery({queryKey:["bank-po-candidates"],queryFn:()=>base44.entities.PurchaseOrder.list("-order_date",500)});
 const {data:transactions=[]}=useQuery({queryKey:["bank-transactions"],queryFn:()=>base44.entities.BankTransaction.list("-date",500)});
 const {data:connectionData}=useQuery({queryKey:["simplefin-connections"],queryFn:()=>invoke("simpleFinBank",{action:"connections"})});
 const connections=connectionData?.connections||[];
 const refresh=()=>{qc.invalidateQueries({queryKey:["bank-transactions"]});qc.invalidateQueries({queryKey:["simplefin-connections"]});qc.invalidateQueries({queryKey:["expenses"]});qc.invalidateQueries({queryKey:["virtual-ledger"]});};
 const run=async fn=>{setBusy(true);try{await fn();refresh();}catch(e){toast.error(e.message||"Bank action failed");}finally{setBusy(false);}};
 const visible=transactions.filter(t=>!String(t.plaid_transaction_id||"").startsWith("simplefin:")||connections.some(c=>c.id===t.connection_id&&(c.selected_account_ids||[]).includes(String(t.account_id))));
 const overdue=visible.filter(t=>t.status==="review"&&t.amount>0&&!t.pending&&t.date&&Date.now()-Date.parse(t.date+"T00:00:00")>=Number(days)*86400000);
 const review=visible.filter(t=>["review","pending_po"].includes(t.status)&&t.amount>0&&!t.pending);
 const linked=visible.filter(t=>["matched","ignored","owner_draw"].includes(t.status));
 const reconcile=(transaction_id,action,extra={})=>run(async()=>{const r=await invoke("reviewBankPurchase",{transaction_id,action,...extra});if(r.expense_id) await invoke("reconcileExpenseAccount",{expense_id:r.expense_id});if(r.status==="owner_draw"){toast.success("Owner draw recorded in Distributions");return;}toast.success(r.status==="pending_po"?"Linked PO; awaiting receipt":"Bank transaction reviewed");});
 return <div className="border rounded-xl p-4 space-y-4 bg-white">
 <div><h2 className="font-semibold text-lg">SimpleFIN Bank & Card Feed</h2><p className="text-sm text-slate-500">Read-only bank audit trail. Imported purchases are pending until matched to an expense or purchase order, or explicitly finalized. Importing never creates an expense.</p></div>
 <div className="flex flex-wrap gap-2"><a href="https://bridge.simplefin.org/simplefin/create" target="_blank" rel="noopener noreferrer" className="text-sm underline self-center">Generate a SimpleFIN setup token</a><Input type="password" autoComplete="off" className="max-w-sm" placeholder="Paste one-time SimpleFIN setup token" value={token} onChange={e=>setToken(e.target.value)}/><Button disabled={busy||!token.trim()} onClick={()=>run(async()=>{await invoke("simpleFinBank",{action:"connect",setup_token:token.trim()});setToken("");toast.success("SimpleFIN connected");})}>Connect</Button></div>
 <div className="flex flex-wrap gap-2">{connections.map(c=><div key={c.id} className="border rounded p-2 flex items-center gap-3 text-sm"><span>{c.label} · {c.status}{c.last_synced_at?" · Last sync "+new Date(c.last_synced_at).toLocaleDateString():""}</span><Button size="sm" variant="outline" disabled={busy} onClick={()=>run(async()=>{const r=await invoke("simpleFinBank",{action:"accounts",connection_id:c.id});setAvailable(r.accounts||[]);setSelected(r.selected_account_ids||[]);setChoosing(c.id);})}>Choose accounts ({(c.selected_account_ids||[]).length})</Button><Button size="sm" variant="outline" disabled={busy||!(c.selected_account_ids||[]).length} onClick={()=>run(async()=>{const r=await invoke("simpleFinBank",{action:"sync",connection_id:c.id});toast.success(r.added+" new transactions imported, "+(r.updated||0)+" updated");if(r.remaining)toast.info(r.remaining+" changes remaining. Wait at least 60 seconds before syncing again.");})}>Sync now</Button></div>)}</div>
 {choosing&&<div className="border rounded-lg p-3 space-y-3"><h3 className="font-semibold">Choose business accounts</h3><p className="text-sm text-slate-500">Only checked accounts will be imported and shown in this audit feed. Existing records are retained.</p>{available.map(a=><label key={a.id} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={selected.includes(a.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,a.id]:old.filter(id=>id!==a.id))}/>{a.organization} · {a.name}</label>)}<Button disabled={busy} onClick={()=>run(async()=>{await invoke("simpleFinBank",{action:"select_accounts",connection_id:choosing,account_ids:selected});setChoosing(null);toast.success("Business account selection saved");})}>Save account selection</Button><Button variant="outline" onClick={()=>setChoosing(null)}>Cancel</Button></div>}
 <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">Unmatched purchase alerts:</span><Select value={days} onValueChange={setDays}><SelectTrigger className="w-32"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="3">After 3 days</SelectItem><SelectItem value="7">After 7 days</SelectItem><SelectItem value="14">After 14 days</SelectItem><SelectItem value="30">After 30 days</SelectItem></SelectContent></Select><span className={overdue.length?"text-amber-700 font-semibold":"text-slate-500"}>{overdue.length} overdue unmatched purchases</span></div>
 <p className="text-sm text-slate-600">{review.length} posted purchases awaiting review. Payments, refunds, and credits are not automatically counted as expenses.</p>
 {review.slice(0,100).map(t=>{const poMatches=pos.filter(po=>Math.abs(Number(po.total||0)-Number(t.amount))<0.02).sort((a,b)=>{const vendor=/turn\s*14|turn14/i.test(t.merchant||t.description||"");return vendor?Number(!!b.turn14_order_id)-Number(!!a.turn14_order_id):0;});const matches=expenses.filter(e=>Math.abs(Number(e.amount)+(e.tax_included_in_amount===false?Number(e.tax_amount||0):0)-t.amount)<0.01&&Math.abs(new Date(e.date)-new Date(t.date))<=7*86400000);return <div key={t.id} className="border-t py-3 flex flex-wrap gap-3 items-center justify-between"><div><div className="font-medium">{t.merchant||t.description}</div><div className="text-xs text-slate-500">{t.date} · ${Number(t.amount).toFixed(2)} · {t.status==="pending_po"?"PO linked, awaiting receipt":"Pending review"}{overdue.some(x=>x.id===t.id)?" · Overdue":""}</div></div><div className="flex flex-wrap gap-2 items-center">
 <Select disabled={busy} value={cat[t.id]||"other"} onValueChange={v=>setCat(p=>({...p,[t.id]:v}))}><SelectTrigger aria-label="Transaction category" className="w-40"><SelectValue/></SelectTrigger><SelectContent>{categories.map(c=><SelectItem key={c} value={c}>{c.replaceAll("_"," ")}</SelectItem>)}{t.status==="review"&&<SelectItem value="owner_draw">Owner draw</SelectItem>}</SelectContent></Select>
 {cat[t.id]==="owner_draw"&&t.status==="review" ? <BankOwnerDraw transaction={t} accounts={accounts} ledger={ledger} busy={busy} reconcile={reconcile}/> : <>
 {matches.length>0&&<Select onValueChange={expense_id=>run(async()=>{await invoke("reviewBankPurchase",{action:"match_expense",transaction_id:t.id,expense_id});toast.success("Matched existing expense");})}><SelectTrigger className="w-44"><SelectValue placeholder="Match existing"/></SelectTrigger><SelectContent>{matches.map(e=><SelectItem key={e.id} value={e.id}>{e.vendor||e.description} · ${e.amount}</SelectItem>)}</SelectContent></Select>}
 {t.status==="review"&&poMatches.length>0&&<Select onValueChange={po_id=>reconcile(t.id,"match_po",{po_id})}><SelectTrigger className="w-48"><SelectValue placeholder="Match purchase order"/></SelectTrigger><SelectContent>{poMatches.map(po=><SelectItem key={po.id} value={po.id}>{po.po_number||"PO"} · {po.status} · ${Number(po.total||0).toFixed(2)}</SelectItem>)}</SelectContent></Select>}
 {t.status==="review"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>reconcile(t.id,"ignore")}>Not an expense</Button>}
 {t.status==="review"&&<Button size="sm" disabled={busy} onClick={()=>reconcile(t.id,"finalize",{category:cat[t.id]||"other"})}>Finalize new expense</Button>}
 {t.status==="pending_po"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>reconcile(t.id,"match_po",{po_id:t.po_id})}>Recheck PO receipt</Button>}
 </>}
 </div></div>;})}
 <details className="border-t pt-3"><summary className="text-sm font-medium cursor-pointer">Reviewed bank audit trail ({linked.length})</summary><div className="max-h-80 overflow-auto mt-2">{linked.slice(0,200).map(t=><div key={t.id} className="flex justify-between border-b py-2 text-sm gap-2"><span>{t.date} · {t.merchant||t.description} · {t.status==="owner_draw"?"Owner draw":t.status} {t.po_id?"· PO linked":""} {t.expense_id?"· Expense linked":""}</span><strong>${Number(t.amount).toFixed(2)}</strong></div>)}</div></details>
 </div>;
}