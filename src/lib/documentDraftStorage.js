const COMMON = new Set([
  "customer_id", "customer_engine_id", "issue_date",
  "line_items", "labor_items", "machining_items",
  "discount_type", "discount_value", "discount_amount",
  "shipping_cost", "pricing_allowance_rate", "pricing_allowance_amount",
  "tax_rate", "tax_amount", "subtotal", "total", "notes", "internal_notes",
]);
const ESTIMATE = new Set([
  "estimate_number", "expiry_date", "initial_findings", "is_engine_build",
  "deposit_required", "deposit_type", "deposit_amount", "deposit_percent",
  "addon_items", "addons", "discount_reason", "canned_job_id", "canned_job_version",
  "canned_job_snapshot", "spec_sheet_id",
]);
const INVOICE = new Set(["invoice_number", "due_date", "due_on_completion", "balance_due"]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const metadata = new Set(["id", "created_date", "updated_date", "created_by", "created_by_id", "is_sample"]);
const expirationMs = 14 * 24 * 60 * 60 * 1000;

export function encodeChanges(before, current, kind) {
  const specific = kind === "estimate" ? ESTIMATE : INVOICE;
  const changes = {};
  let complete = true;
  for (const key of new Set([...Object.keys(before), ...Object.keys(current)])) {
    if (same(before[key], current[key]) || metadata.has(key)) continue;
    if (!COMMON.has(key) && !specific.has(key)) {
      complete = false;
      continue;
    }
    changes[key] = { ...(before[key] !== undefined ? { before: before[key] } : {}), ...(current[key] !== undefined ? { value: current[key] } : {}) };
  }
  return { changes, complete };
}

export function applyChanges(form, changes, checkConflicts) {
  const restored = { ...form };
  let updated = false;
  for (const [key, change] of Object.entries(changes)) {
    if (!COMMON.has(key) && !ESTIMATE.has(key) && !INVOICE.has(key)) continue;
    if (same(form[key], change.value)) continue;
    if (checkConflicts && !same(form[key], change.before)) return { conflict: true };
    if (Object.hasOwn(change, "value")) restored[key] = change.value;
    else delete restored[key];
    updated = true;
  }
  return { form: restored, updated, conflict: false };
}

export function saveStoredDraft(key, changes, revision = null) {
  try {
    if (changes) window.localStorage.setItem(key, JSON.stringify({ changes, revision, savedAt: Date.now() }));
    else window.localStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export function readStoredDraft(key) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "null");
    if (!value) return null;
    if (!Number.isFinite(value.savedAt) || Date.now() - value.savedAt > expirationMs) {
      window.localStorage.removeItem(key);
      return null;
    }
    return value.changes && typeof value.changes === "object" ? value : null;
  } catch { return null; }
}
