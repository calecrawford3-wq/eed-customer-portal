// Open supplier commitments are not expenses. Keep them separate and reduce
// a commitment only after a linked Expense actually posts to the ledger.
export const committedStatuses = ['sent', 'acknowledged', 'ready', 'partial', 'received'];
export const purchasingCutoff = '2026-11-18';
const moneyCents = (value: any) => {
  const scaled = Math.round(Number(value) * 100);
  return Number.isSafeInteger(scaled) && scaled > 0 ? scaled : 0;
};

export function purchasingCommitments(pos: any[], expenses: any[], ledger: any[]) {
  const netPosted = new Map<string, number>();
  for (const entry of ledger) {
    if (entry.source_type !== 'expense' || !entry.source_id) continue;
    netPosted.set(entry.source_id, (netPosted.get(entry.source_id) || 0) - (Number(entry.amount_cents) || 0));
  }
  const paidByPo = new Map<string, number>();
  for (const expense of expenses) {
    if (!expense.po_id || !expense.id) continue;
    paidByPo.set(expense.po_id, (paidByPo.get(expense.po_id) || 0) + Math.max(0, netPosted.get(expense.id) || 0));
  }
  const orders = pos.filter(po =>
    po.id && committedStatuses.includes(po.status) &&
    !po.is_test && !po.is_sample && !/\b(?:sandbox(?: test)? order|test-only po)\b/i.test(po.notes || '') &&
    // Track old still-open commitments; don't reopen closed historical receipts.
    (po.status !== 'received' || (po.order_date || po.created_date || '') >= purchasingCutoff)
  ).map(po => {
    const total = moneyCents(po.total ?? ((Number(po.subtotal) || 0) + (Number(po.shipping_cost) || 0) + (Number(po.tax_amount) || 0)));
    const remaining = Math.max(0, total - (paidByPo.get(po.id) || 0));
    return { id: po.id, number: po.po_number, status: po.status, remaining };
  }).filter(po => po.remaining > 0);
  return { orders, total: orders.reduce((sum, po) => sum + po.remaining, 0) };
}

export function reserveFunding(commitmentCents: number, reserveBalance: number, clearingBalance: number) {
  // Shortfalls are visible as negative availability, not fictitious cash.
  return Math.min(Math.max(0, commitmentCents - reserveBalance), Math.max(0, clearingBalance));
}
