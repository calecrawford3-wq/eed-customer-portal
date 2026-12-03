import { expenseAccountKind } from './expenseCategory.ts';
const rows = (v:any):any[] => Array.isArray(v) ? v : v.items;
export async function allRecords(entity:any, query:any = {}) {
  const result:any[] = [];
  for (let skip = 0;; skip += 100) {
    const page = rows(await entity.filter(query, 'id', 100, skip));
    result.push(...page);
    if (page.length < 100) return result;
  }
}
export function postingPlan(x:any, accounts:any[], ledger:any[]) {
  const historical = x.date < '2026-11-18';
  const account = x.paid_from_account_id ? accounts.find(a=>a.id===x.paid_from_account_id) : accounts.find(a=>a.kind===expenseAccountKind(x.category)&&a.active!==false);
  if (!historical && !account) throw Error('Missing funding account for '+x.description);
  const cents = Math.round((Number(x.amount)+(x.tax_included_in_amount===false?Number(x.tax_amount||0):0))*100);
  if (!Number.isSafeInteger(cents)) throw Error('Invalid expense amount');
  const old = ledger.filter(l=>l.source_type==='expense'&&l.source_id===x.id);
  const adjustments = [];
  for (const id of new Set([...old.map(l=>l.account_id),...(historical?[]:[account.id])])) {
    const current = old.filter(l=>l.account_id===id).reduce((s,l)=>s+l.amount_cents,0);
    const wanted = !historical && id===account.id ? -cents : 0;
    if (wanted!==current) adjustments.push({account_id:id,amount_cents:wanted-current});
  }
  return adjustments;
}
export async function reconcileOne(e:any,x:any,accounts:any[],ledger:any[]) {
  if (!postingPlan(x,accounts,ledger).length) return [];
  const until = new Date(Date.now()+120000).toISOString();
  const claim=await e.Expense.updateMany({id:x.id,$or:[{posting_lock_until:{$exists:false}},{posting_lock_until:null},{posting_lock_until:{$lt:new Date().toISOString()}}]},{$set:{posting_lock_until:until}});
  if (claim.updated!==1) throw Error('Expense is being reconciled. Retry shortly.');
  try {
    const fresh=rows(await e.Expense.filter({id:x.id}))[0];
    const old=await allRecords(e.VirtualLedgerEntry,{source_type:'expense',source_id:x.id});
    const changes=postingPlan(fresh,accounts,old);
    for (const change of changes) await e.VirtualLedgerEntry.create({...change,transaction_key:'expense:'+x.id+':'+crypto.randomUUID(),source_type:'expense',source_id:x.id,occurred_at:new Date().toISOString(),memo:'Expense reconciliation: '+fresh.description});
    return changes;
  } finally { await e.Expense.updateMany({id:x.id,posting_lock_until:until},{$set:{posting_lock_until:''}}); }
}
