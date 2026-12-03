type DrawPayment = {
  account: { id: string; kind: string; active?: boolean } | undefined;
  cents: number;
  date: string;
  key: string;
  sourceId: string;
  memo: string;
  recordedBy: string;
  bankTransactionId?: string;
};

export async function postOwnerDraw(entities: any, payment: DrawPayment) {
  const { account, cents, date } = payment;
  if (!account || account.active === false || account.kind !== 'equity') {
    return { error: 'Select an active Distributions account.', status: 400 };
  }
  if (!Number.isSafeInteger(cents) || cents <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) {
    return { error: 'A positive draw amount and payment date are required.', status: 400 };
  }
  const result = await entities.VirtualLedgerEntry.filter({ account_id: account.id }, '-created_date', 5000);
  const entries = Array.isArray(result) ? result : result.items;
  if (entries.length >= 5000) return { error: 'Ledger requires reconciliation before recording draw', status: 409 };
  const balance = entries.reduce((total: number, entry: any) => total + Number(entry.amount_cents || 0), 0);
  if (balance < cents) return { error: 'Insufficient distribution balance. Transfer funds to Distributions first.', status: 409 };

  const entry = await entities.VirtualLedgerEntry.create({
    transaction_key: payment.key,
    account_id: account.id,
    amount_cents: -cents,
    occurred_at: date + 'T12:00:00.000Z',
    memo: payment.memo,
    source_type: 'owner_draw',
    source_id: payment.sourceId,
    created_by: payment.recordedBy,
    ...(payment.bankTransactionId && { bank_transaction_id: payment.bankTransactionId }),
  });
  return { entry };
}
