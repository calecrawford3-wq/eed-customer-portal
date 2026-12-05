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
