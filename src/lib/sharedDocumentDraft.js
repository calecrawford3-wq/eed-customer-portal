import { encodeChanges } from "./documentDraftStorage.js";

const safeContent = new Set([
  "issue_date", "expiry_date", "due_date", "line_items", "labor_items", "machining_items",
  "discount_type", "discount_value", "discount_amount", "shipping_cost", "pricing_allowance_rate",
  "pricing_allowance_amount", "tax_rate", "tax_amount", "subtotal", "total", "notes", "internal_notes",
  "deposit_required", "deposit_type", "deposit_amount", "deposit_percent", "balance_due",
  "addon_items", "addons", "initial_findings", "discount_reason",
]);
const emptyText = ["public_access_token", "guest_payment_token", "stripe_checkout_url", "stripe_conversion_claim", "comparison_public_token", "invoice_id", "estimate_id", "build_id", "combined_parent_id"];
const emptyNumbers = ["amount_paid", "applied_credits"];
const falseFlags = ["deposit_paid", "archived", "is_combined", "is_legacy", "due_on_completion"];
const none = (value) => value == null || value === "";
const zero = (value) => value == null || value === 0;
const noFlag = (value) => value == null || value === false;
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function canAutosaveDocument(record, id) {
  return Boolean(id && record?.id === id && record.status === "draft" && record.updated_date
    && emptyText.every(key => none(record[key]))
    && emptyNumbers.every(key => zero(record[key]))
    && falseFlags.every(key => noFlag(record[key]))
    && !(record.payments?.length || record.member_invoice_ids?.length));
}

export function buildSharedDocumentWrite({ kind, id, baseline, current, revision }) {
  if (!["estimate", "invoice"].includes(kind) || !revision || !canAutosaveDocument(baseline, id) || !canAutosaveDocument(current, id)) return null;
  const { changes, complete } = encodeChanges(baseline, current, kind);
  const entries = Object.entries(changes);
  if (!entries.length || !complete || entries.some(([key, change]) => !safeContent.has(key) || !Object.hasOwn(change, "value"))) return null;
  const query = { id, status: "draft", updated_date: revision };
  // The persisted version is the primary compare-and-set. Also guard the
  // lifecycle and exposure flags explicitly: no working draft can write
  // through an Issue/Send/Approval/Payment or token change.
  for (const key of emptyText) query[key] = { $in: [null, ""] };
  for (const key of emptyNumbers) query[key] = { $in: [null, 0] };
  for (const key of falseFlags) query[key] = { $in: [null, false] };
  query.$and = ["payments", "member_invoice_ids"].map(key => ({
    $or: [{ [key]: null }, { [key]: { $size: 0 } }],
  }));
  for (const [key, change] of entries) {
    // An unwrapped array is query shorthand for "any listed values".
    // Request exact comparison for line arrays and structured content.
    query[key] = change.before && typeof change.before === "object"
      ? { $eq: change.before } : change.before ?? null;
  }
  return { query, patch: Object.fromEntries(entries.map(([key, change]) => [key, change.value])) };
}

export async function persistSharedDocumentDraft(entity, write) {
  const result = await entity.updateMany(write.query, { $set: write.patch });
  if (result?.updated !== 1) return { conflict: true };
  const latest = await entity.get(write.query.id);
  if (!canAutosaveDocument(latest, write.query.id) || latest.updated_date === write.query.updated_date
    || !Object.entries(write.patch).every(([key, value]) => equal(latest[key], value))) return { conflict: true };
  return { revision: latest.updated_date };
}
