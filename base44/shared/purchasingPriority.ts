// Paid customer work only. A sent PO is a commitment, not another bank expense.
const cents = (value: any) => Math.round((Number(value) || 0) * 100);
const unique = (rows: any[], predicate: (row: any) => boolean) => {
  const matches = rows.filter(predicate);
  return matches.length === 1 ? matches[0] : null;
};

export function purchasingNeeds({ jobs, estimates, invoices, manualPayments, pos, expenses, ledger, reserveId, reserveBalance, cutoff, paymentKey }: any) {
  const active = jobs.filter((j: any) => !j.archived && j.stage !== 'picked_up' && !j.completed_at);
  const jobFor = (invoice: any, estimate: any) => unique(active, (job: any) =>
    (invoice?.id && (job.invoice_ids || []).includes(invoice.id)) ||
    (estimate?.id && job.estimate_id === estimate.id) ||
    ((invoice?.build_id || estimate?.build_id) && job.build_id === (invoice?.build_id || estimate?.build_id)));
  const paymentByJob = new Map<string, number>();
  let selectedJobId = "";
  const sums = new Map<string, number>();
  const spentPos = new Set(expenses.filter((x: any) => x.po_id && cents(x.amount) > 0).map((x: any) => x.po_id));
  const usable = (x: any) => Number(x.amount_cents) > 0 && Date.parse(x.occurred_at) >= cutoff;
  for (const entry of ledger.filter(usable)) {
    if (entry.source_type === 'purchasing_reserve' && entry.account_id === reserveId && entry.source_id) {
      sums.set(entry.source_id, (sums.get(entry.source_id) || 0) + Number(entry.amount_cents));
      continue;
    }
    let invId = '', estId = '';
    if (entry.source_type === 'manual_document_payment') {
      const m = /^manual-document:(invoice|estimate):([^:]+):/.exec(entry.transaction_key || '');
      if (!m || entry.source_id !== m[2]) continue;
      if (m[1] === 'invoice') invId = m[2]; else estId = m[2];
    } else if (entry.source_type === 'manual_payment') {
      const payment = unique(manualPayments, (p: any) => p.id === entry.source_id && p.status === 'verified');
      if (!payment) continue;
      invId = payment.invoice_id; estId = payment.estimate_id;
    } else continue; // Payout totals are not proof of which job was paid.
    const invoice = invId ? unique(invoices, (inv: any) => inv.id === invId) : null;
    if (invId && (!invoice || ['void', 'draft'].includes(invoice.status))) continue;
    if (invoice?.estimate_id && estId && invoice.estimate_id !== estId) continue;
    const eId = invoice?.estimate_id || estId;
    const estimate = eId ? unique(estimates, (est: any) => est.id === eId) : null;
    if (estId && !estimate) continue;
    const job = jobFor(invoice, estimate);
    if (job) {
      paymentByJob.set(job.id, (paymentByJob.get(job.id) || 0) + Number(entry.amount_cents));
      if (entry.transaction_key === paymentKey) selectedJobId = job.id;
    }
  }
  if (paymentKey && !selectedJobId) return [];
  const commitments = new Map<string, number>(), recordedSpend = new Map<string, number>();
  for (const po of pos) {
    if (po.website_fulfillment_id || po.website_order_number || po.turn14_order_id || !po.supplier_id) continue;
    const match = /^Auto-generated from (EST-[A-Z0-9-]+|INV-[A-Z0-9-]+)$/i.exec(String(po.notes || '').trim());
    let viaNote = null;
    if (match) {
      const number = match[1];
      const invoice = unique(invoices, (x: any) => x.invoice_number === number);
      const estimate = unique(estimates, (x: any) => invoice ? x.id === invoice.estimate_id : x.estimate_number === number);
      viaNote = jobFor(invoice, estimate);
    }
    const direct = po.job_id || po.build_id ? unique(active, (j: any) =>
      (!po.job_id || j.id === po.job_id) && (!po.build_id || j.build_id === po.build_id)) : null;
    if ((po.job_id || po.build_id) && !direct) continue;
    if (direct && viaNote && direct.id !== viaNote.id) continue;
    const job = direct || viaNote;
    if (!job || !paymentByJob.has(job.id)) continue;
    if (spentPos.has(po.id)) {
      if (po.status === 'received') {
        const spent = expenses.filter((x: any) => x.po_id === po.id && x.paid_from_account_id === reserveId)
          .reduce((total: number, x: any) => total + Math.max(0, cents(x.amount)), 0);
        recordedSpend.set(job.id, (recordedSpend.get(job.id) || 0) + spent);
      }
      continue; // Do not fund a PO already tied to an expense; partials require reconciliation.
    }
    if (!['sent', 'acknowledged', 'ready'].includes(po.status)) continue;
    if (Date.parse(po.order_date) < cutoff || !Number.isFinite(Date.parse(po.order_date))) continue;
    commitments.set(job.id, (commitments.get(job.id) || 0) + Math.max(0, cents(po.total)));
  }
  for (const entry of ledger) {
    if (entry.source_type === 'purchasing_release' && entry.account_id === reserveId && Number(entry.amount_cents) < 0) {
      sums.set(entry.source_id, Math.max(0, (sums.get(entry.source_id) || 0) + Number(entry.amount_cents)));
    }
  }
  const assigned = [...sums].reduce((total, [jobId, amount]) => total + Math.max(0, amount - (recordedSpend.get(jobId) || 0)), 0);
  let unassigned = Math.max(0, reserveBalance - assigned);
  return [...commitments].sort(([a], [b]) => a.localeCompare(b)).flatMap(([jobId, committed]) => {
    const reserved = sums.get(jobId) || 0;
    const spent = recordedSpend.get(jobId) || 0;
    const uncovered = Math.max(0, Math.min(committed, Math.max(0, (paymentByJob.get(jobId) || 0) - spent)) - Math.max(0, reserved - spent));
    const available = Math.min(unassigned, uncovered);
    unassigned -= available;
    return (!selectedJobId || jobId === selectedJobId) && uncovered > available ? [{ jobId, cents: uncovered - available, reserved }] : [];
  });
}
