export const CUSTOM_PO_PART = "__custom_po_part__";

export function selectPurchaseOrderPart(line, selection, parts) {
  if (selection === CUSTOM_PO_PART) {
    return { ...line, part_id: "", part_number: line.part_id ? "" : (line.part_number ?? "") };
  }
  const part = parts.find(p => p.id === selection);
  if (!part) return line;
  const cost = part.unit_cost || 0;
  return {
    ...line,
    part_id: part.id,
    part_number: part.part_number ?? "",
    description: part.name,
    unit_cost: cost,
    total: (line.quantity || 1) * cost,
  };
}

export function poLineDetailsLocked(po) {
  return Boolean(
    (po.line_items || []).some(line => Number(line.received_qty) > 0) ||
    (po.receipt_log || []).length ||
    ["partial", "received"].includes(po.status),
  );
}

export function escapePurchaseOrderText(value) {
  return String(value).replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
}

const manualTransitions = {
  draft: ["sent", "acknowledged", "ready", "cancelled"],
  sent: ["acknowledged", "ready", "cancelled"],
  acknowledged: ["ready", "cancelled"],
  ready: ["cancelled"],
};

export function manualPurchaseOrderStatuses(po) {
  const status = po.status || "draft";
  return [status, ...(poLineDetailsLocked(po) ? [] : (manualTransitions[status] || []))];
}

export async function saveManualPurchaseOrderStatus(entity, current, expectedStatus, nextStatus, editable) {
  if (!current.id || !current.updated_date || current.status !== expectedStatus || nextStatus === current.status ||
      !manualPurchaseOrderStatuses(current).includes(nextStatus)) {
    throw new Error("The PO changed or receiving already started. Refresh and review this order.");
  }
  // Only send staff-editable fields and compare the revision so neither a supplier
  // acknowledgment nor an item receipt can be overwritten by a stale save.
  const fields = ["po_number", "supplier_id", "job_id", "build_id", "order_date", "expected_date",
    "line_items", "subtotal", "shipping_cost", "tax_amount", "total", "notes", "shipping_address"];
  const data = Object.fromEntries(fields.filter(key => editable[key] !== undefined).map(key => [key, editable[key]]));
  const result = await entity.updateMany(
    { id: current.id, status: expectedStatus, updated_date: current.updated_date },
    { $set: { ...data, status: nextStatus } },
  );
  if (result?.updated !== 1) throw new Error("The PO changed while you were saving. Refresh and review this order.");
  return { id: current.id, status: nextStatus };
}
