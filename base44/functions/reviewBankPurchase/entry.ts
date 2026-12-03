import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import { postOwnerDraw } from '../../shared/ownerDraw.ts';
const rows=(x:any):any[]=>Array.isArray(x)?x:x?.items||[];
const cents=(x:any)=>Math.round(Number(x||0)*100);
const norm=(s:any)=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
async function resolveDraw(entities: any, tx: any, user: any, accountId?: string, drawId?: string) {
  if (tx.status !== 'review' || tx.po_id || tx.expense_id) throw Error('Only an unlinked bank purchase can be recorded as an owner draw.');
  const amount = cents(tx.amount);
  if (drawId) {
    const prior = rows(await entities.VirtualLedgerEntry.filter({ id: drawId }))[0];
    if (!prior || prior.source_type !== 'owner_draw' || prior.amount_cents !== -amount ||
        !(Math.abs(Date.parse(prior.occurred_at.slice(0,10)) - Date.parse(tx.date)) <= 7 * 86400000)) {
      throw Error('Choose an owner draw for the same amount within seven days of the bank date.');
    }
    const link = await entities.VirtualLedgerEntry.updateMany({
      id: prior.id, source_type: 'owner_draw', amount_cents: -amount,
      $or: [{ bank_transaction_id: { $exists: false } }, { bank_transaction_id: '' }, { bank_transaction_id: null }],
    }, { $set: { bank_transaction_id: tx.id } });
    if (link.updated !== 1) throw Error('That owner draw is already linked to a bank transaction.');
    return prior;
  }
  if (!accountId) throw Error('Select a Distributions account.');
  const account = rows(await entities.VirtualAccount.filter({ id: accountId }))[0];
  const draw = await postOwnerDraw(entities, {
    account, cents: amount, date: tx.date, key: 'bank-owner-draw:' + tx.id,
    sourceId: tx.id, bankTransactionId: tx.id, recordedBy: user.email || user.id,
    memo: 'Owner draw — ' + String(tx.merchant || tx.description || 'Bank withdrawal').slice(0,200),
  });
  if (draw.error) throw Error(draw.error);
  return draw.entry;
}

export default async function(req:Request){
 let releaseReview: (() => Promise<any>) | undefined;
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 try{
  const sdk=createClientFromRequest(req),user=await sdk.auth.me();
  if(user?.role!=='admin')return Response.json({error:'Admin required'},{status:403});
  const {transaction_id,action,expense_id,po_id,category,notes,distribution_account_id,draw_entry_id}=await req.json();
  const e=sdk.asServiceRole.entities;
  const tx=rows(await e.BankTransaction.filter({id:transaction_id}))[0];
  if(!tx||tx.status==='removed')throw Error('Bank transaction not found');
  if (tx.status === 'owner_draw') {
   if (action === 'owner_draw') return Response.json({ok:true,status:'owner_draw',draw_entry_id:tx.owner_draw_entry_id});
   throw Error('This bank transaction is already recorded as an owner draw.');
  }
  if(tx.expense_id||tx.status==='matched')throw Error('This bank transaction has already been reconciled');
  if(tx.status==='pending_po'&&action!=='match_po')throw Error('Transaction already linked to a PO; resolve the PO first');
  if(tx.pending||Number(tx.amount)<=0)throw Error('Only posted purchases can be reconciled');
  const now = new Date();
  const until = new Date(now.getTime() + 120000).toISOString();
  const claim = await e.BankTransaction.updateMany({
   id: tx.id, status: tx.status, amount: tx.amount, date: tx.date, pending: {$ne:true},
   $or: [{review_lock_until: {$exists:false}}, {review_lock_until:null}, {review_lock_until: {$lt:now.toISOString()}}],
  }, {$set: {review_lock_until:until}});
  if (claim.updated !== 1) return Response.json({error:'This transaction is being reviewed. Refresh and try again.'},{status:409});
  releaseReview = () => e.BankTransaction.updateMany({id:tx.id,review_lock_until:until},{$set:{review_lock_until:''}});

  // Finish an already-posted draw first if the bank audit update failed on a previous request.
  let draw = rows(await e.VirtualLedgerEntry.filter({bank_transaction_id:tx.id,source_type:'owner_draw'},'-created_date',1))[0];
  if (!draw && action === 'owner_draw') draw = await resolveDraw(e, tx, user, distribution_account_id, draw_entry_id);
  if (draw) {
   await e.BankTransaction.update(tx.id,{status:'owner_draw', category:'owner_draw', owner_draw_entry_id:draw.id,
    reviewed_at:now.toISOString(), review_note:'Linked to owner draw'});
   return Response.json({ok:true,status:'owner_draw',draw_entry_id:draw.id});
  }
  if(action==='ignore'){
   await e.BankTransaction.update(tx.id,{status:'ignored',review_note:String(notes||'Not a business expense').slice(0,500),reviewed_at:new Date().toISOString()});
   return Response.json({ok:true,status:'ignored'});
  }
  if(!['match_expense','match_po','finalize'].includes(action))throw Error('Invalid review action');
  const all=rows(await e.BankTransaction.list('-date',5000));
  const used=all.filter((t:any)=>t.id!==tx.id&&t.status==='matched');
  const expenses=rows(await e.Expense.list('-date',5000));
  let expense:any=null,po:any=null;
  if(action==='match_expense'){
   expense=expenses.find((x:any)=>x.id===expense_id);
   if(!expense)throw Error('Expense not found');
   if(used.some((t:any)=>t.expense_id===expense.id))throw Error('Expense is already linked to another bank transaction');
   if(Math.abs(cents(expense.amount)+(expense.tax_included_in_amount===false?cents(expense.tax_amount):0)-cents(tx.amount))>1)throw Error('Bank and expense totals differ; resolve before matching');
  }else if(action==='match_po'){
   po=rows(await e.PurchaseOrder.filter({id:po_id}))[0];
   if(!po)throw Error('Purchase order not found');
   if(tx.po_id&&tx.po_id!==po.id)throw Error('Transaction is linked to a different PO');
   if(used.some((t:any)=>t.po_id===po.id))throw Error('This PO already has a matched bank purchase. Review split or multiple payments manually.');
   const poExpense=expenses.find((x:any)=>x.po_id===po.id);
   if(poExpense){
    const total=cents(poExpense.amount)+(poExpense.tax_included_in_amount===false?cents(poExpense.tax_amount):0);
    if(Math.abs(total-cents(tx.amount))>1)throw Error('Existing PO expense and bank amount differ. Reconcile the PO first.');
    if(used.some((t:any)=>t.expense_id===poExpense.id))throw Error('PO expense already bank-matched');
    expense=poExpense;
   }else{
    const total=cents(po.total||Number(po.subtotal||0)+Number(po.shipping_cost||0)+Number(po.tax_amount||0));
    if(Math.abs(total-cents(tx.amount))>1)throw Error('PO and bank totals differ. Update the PO first; no expense created.');
    // A bank match is evidence of payment, NOT receipt. Keep as pending until PO is received.
    if(po.status!=='received'){
     await e.BankTransaction.update(tx.id,{po_id:po.id,status:'pending_po',review_note:'Awaiting PO receipt; no expense created',reviewed_at:new Date().toISOString()});
     return Response.json({ok:true,status:'pending_po',po_id:po.id});
    }
    expense=await e.Expense.create({expense_number:'PO-BANK-'+tx.id.slice(-10),po_id:po.id,description:'Supplier PO '+(po.po_number||''),vendor:tx.merchant||'Supplier',amount:Number(tx.amount),date:tx.date,category:'parts_cogs',payment_method:'card',is_deductible:true,source:'purchase_order',tax_included_in_amount:true,notes:'Bank-matched purchase '+tx.plaid_transaction_id});
   }
  }else{
   if(used.some((t:any)=>t.plaid_transaction_id===tx.plaid_transaction_id))throw Error('Duplicate bank transaction');
   const candidates=expenses.filter((x:any)=>Math.abs(cents(x.amount)+(x.tax_included_in_amount===false?cents(x.tax_amount):0)-cents(tx.amount))<=1&&Math.abs(Date.parse(x.date)-Date.parse(tx.date))<=7*86400000&&(norm(x.vendor).includes(norm(tx.merchant))||norm(tx.merchant).includes(norm(x.vendor)))&&norm(x.vendor).length>3);
   if(candidates.length)throw Error('Possible existing expense found. Match it first instead of creating another.');
   const allowed=['parts_cogs','supplies','tools_equipment','shipping','utilities','rent','labor','marketing','insurance','taxes','warranty_repair','other'];
   if(!allowed.includes(category))throw Error('Select a valid expense category');
   expense=await e.Expense.create({expense_number:'BANK-'+tx.id.slice(-12),description:tx.description||tx.merchant||'Bank purchase',vendor:tx.merchant||'',amount:Number(tx.amount),date:tx.date,category,payment_method:'card',is_deductible:true,source:'manual',tax_included_in_amount:true,notes:'Verified against bank transaction '+tx.plaid_transaction_id});
  }
  await e.BankTransaction.update(tx.id,{status:'matched',expense_id:expense?.id||'',po_id:po?.id||'',review_note:String(notes||'Bank purchase reconciled').slice(0,500),reviewed_at:new Date().toISOString()});
  return Response.json({ok:true,status:'matched',expense_id:expense?.id||null,po_id:po?.id||null});
 }catch(err){return Response.json({error:String(err?.message||err)},{status:400});}
 finally { if (releaseReview) await releaseReview().catch(() => {}); }
}
