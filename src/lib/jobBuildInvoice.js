const number = value => typeof value === "string" ? value.trim() : "";
export function resolveJobBuildInvoice({ job, build, estimate, invoices = [] }) {
  if (!job?.id || !build?.id || job.build_id !== build.id || !job.customer_id ||
      (build.customer_id && build.customer_id !== job.customer_id)) return null;
  const estimateId = job.estimate_id || "";
  const primaryId = estimate?.id === estimateId ? estimate?.invoice_id : "";
  const linked = new Set([...(Array.isArray(job.invoice_ids) ? job.invoice_ids : []), primaryId].filter(Boolean));
  const all = [...new Map(invoices.filter(row => row?.id).map(row => [row.id,row])).values()];
  const eligible = row => row?.customer_id === job.customer_id && row.status !== "void" &&
    row.archived !== true && !!number(row.invoice_number);
  const compatible = row => (row.build_id === build.id || !row.build_id) &&
    (!row.estimate_id || row.estimate_id === estimateId);
  const directlyRelated = all.filter(row => eligible(row) && compatible(row) &&
    (linked.has(row.id) || row.build_id === build.id));
  const candidates = new Map();
  for (const row of directlyRelated) {
    const effective = row.combined_parent_id
      ? all.find(parent => parent.id === row.combined_parent_id && parent.is_combined === true &&
          eligible(parent) && linked.has(parent.id))
      : row;
    if (effective) candidates.set(effective.id, effective);
    if (effective && row.id === primaryId) candidates.set("__primary__", effective);
  }
  if (candidates.has("__primary__")) return candidates.get("__primary__");
  const exact = [...candidates.values()].filter(row => row.build_id === build.id);
  if (exact.length === 1) return exact[0];
  return candidates.size === 1 ? candidates.values().next().value : null;
}
