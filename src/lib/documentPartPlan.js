const quantity = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
const cash = value => Math.round((value + Number.EPSILON) * 100) / 100;
const roundQty = value => Math.round((value + Number.EPSILON) * 1000) / 1000;
const landed = row => quantity(row.unit_cost) + quantity(row.shipping_cost);
const norm = value => String(value || "").trim().toLowerCase();
const keyFor = row => row.part_id ? `id:${row.part_id}` : row.part_number ? `sku:${norm(row.part_number)}` : `manual:${norm(row.item_name || row.name)}`;

export const coveredMap = list => new Map((list || []).map(row => [row.part_key, quantity(row.quantity)]));

export function documentPartRows(lines, addons = []) {
  const selected = (addons || []).filter(a => ["preselected", "customer_selected"].includes(a.selection_state));
  return [...(lines || []), ...selected.flatMap(a => a.line_items || [])];
}

export function summarizePartPlan(lines, saved = []) {
  const rows = new Map();
  const covered = coveredMap(saved);
  function add(row, required, cost, missingCost) {
    if (!required || !(row.part_id || row.part_number || row.item_name || row.name)) return;
    const key = keyFor(row);
    const old = rows.get(key) || { key, partId: row.part_id, number: row.part_number, name: row.item_name || row.name || row.part_number, required: 0, cost: 0, missingCost: false };
    old.required = roundQty(old.required + required);
    old.cost += cost;
    old.missingCost ||= missingCost;
    rows.set(key, old);
  }
  for (const row of lines || []) {
    if (!row || row.is_core_credit) continue;
    const count = quantity(row.quantity);
    if (!count) continue;
    const components = row.is_kit ? (row.kit_components || []).filter(c => quantity(c.quantity) && (c.part_id || c.part_number || c.name)) : [];
    if (components.length) {
      const sum = components.reduce((s, c) => s + landed(c) * quantity(c.quantity), 0);
      const componentCount = components.reduce((s, c) => s + quantity(c.quantity), 0);
      const kitCost = landed(row) || sum;
      const kitCents = Math.round(cash(kitCost * count) * 100);
      let priorCumulative = 0;
      let weightedShare = 0;
      components.forEach((c, idx) => {
        const units = quantity(c.quantity);
        weightedShare += sum > 0 ? landed(c) * units / sum : units / componentCount;
        const cumulative = idx === components.length - 1 ? kitCents : Math.round(kitCents * weightedShare);
        const cost = (cumulative - priorCumulative) / 100;
        priorCumulative = cumulative;
        add(c, units * count, cost, !cost);
      });
    } else {
      add(row, count, cash(landed(row) * count), !landed(row));
    }
  }
  const breakdown = [...rows.values()].map(r => {
    const available = Math.min(r.required, quantity(covered.get(r.key)));
    const full = cash(r.cost);
    const alreadyCovered = cash(full * available / r.required);
    return {...r, cost: full, covered: available, coveredCost: alreadyCovered, remaining: roundQty(r.required - available), remainingCost: cash(full - alreadyCovered)};
  });
  const fullCost = cash(breakdown.reduce((s, r) => s + r.cost, 0));
  const coveredCost = cash(breakdown.reduce((s, r) => s + r.coveredCost, 0));
  return { breakdown, fullCost, coveredCost, remainingCost: cash(fullCost - coveredCost) };
}

// A stock count can include units marked covered. Do not subtract those
// twice. "All uncovered" ignores inventory but never orders covered units.
export function orderQuantity(required, covered, stock, mode) {
  const pending = Math.max(0, required - covered);
  return roundQty(mode === "all" ? pending : Math.min(pending, Math.max(0, required - quantity(stock))));
}

export function checklistKey(kind, id, sourceEstimateId, combined) {
  if (!id) return "";
  return kind === "invoice" && sourceEstimateId && !combined
    ? `estimate:${sourceEstimateId}` : `${kind}:${id}`;
}

export function estimatePartsProfit(document, plan) {
  // Match the portal's existing net sales basis. Subtotal excludes sales tax
  // and customer shipping; earlier payments are not another revenue deduction.
  const revenue = cash((Number(document?.subtotal) || 0) - (Number(document?.discount_amount) || 0) - (Number(document?.applied_credits) || 0));
  return {
    revenue,
    profitAfterAllParts: cash(revenue - plan.fullCost),
    afterRemainingPartsSpend: cash(revenue - plan.remainingCost),
  };
}
