// Canonical estimate pricing, shared by staff and public option selection.
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const money = value => Math.round((value + Number.EPSILON) * 100) / 100;
export const selectedAddon = a => ['preselected', 'customer_selected'].includes(a?.selection_state);
export function estimateTotals(doc) {
  const lines = doc.line_items || [];
  const parts = lines.reduce((sum, l) => sum + num(l.total), 0);
  const labor = (doc.labor_items || []).reduce((sum, l) => sum + num(l.price), 0);
  const machining = (doc.machining_items || []).reduce((sum, m) => sum + num(m.price) * (num(m.quantity) || 1), 0);
  const addons = (doc.addons || []).filter(selectedAddon).reduce((sum, a) => sum + num(a.price), 0);
  const base = parts + labor + machining + addons;
  const embedded = lines.some(l => l.pricing_allowance_embedded === true);
  const rate = num(doc.pricing_allowance_rate);
  const pricing_allowance_amount = embedded
    ? money(lines.reduce((sum, l) => sum + (l.pricing_allowance_embedded ? Math.max(0, num(l.unit_price) - num(l.allowance_base_price)) * num(l.quantity) : 0), 0))
    : money(Math.max(0, base) * rate / 100);
  const subtotal = money(base + (embedded ? 0 : pricing_allowance_amount));
  const tax_amount = money(parts * (embedded ? 1 : 1 + rate / 100) * num(doc.tax_rate) / 100);
  const discount_amount = money(doc.discount_type === 'amount' ? Math.min(num(doc.discount_value), subtotal) : doc.discount_type === 'percentage' ? subtotal * num(doc.discount_value) / 100 : 0);
  return { subtotal, pricing_allowance_amount, tax_amount, discount_amount, total: money(subtotal + tax_amount - discount_amount + num(doc.shipping_cost)) };
}
// Do not silently reprice a legacy quote whose stored charges don't match the staff rules.
export function canRepriceEstimate(doc) {
  const priced = estimateTotals(doc);
  return ['subtotal','tax_amount','discount_amount','total'].every(k => Math.abs(priced[k] - num(doc[k])) <= 0.021);
}
export function recomputeDeposit(doc, total) {
  if (!doc.deposit_required) return 0;
  if (doc.deposit_type === 'percent') return money(Math.max(0, total * num(doc.deposit_percent) / 100));
  return money(num(doc.deposit_amount)); // preserve explicitly fixed or unknown legacy deposit
}
