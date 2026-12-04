import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { checklistKey } from "@/lib/documentPartPlan";

const rows = result => Array.isArray(result) ? result : result?.items || [];
const NO_ROWS = [];
export function useDocumentPartCoverage(kind, id, invoiceEstimateId = "", combined = false) {
  const key = checklistKey(kind, id, invoiceEstimateId, combined);
  const queryKey = ["document-part-coverage", key];
  const qc = useQueryClient();
  const result = useQuery({
    queryKey,
    enabled: !!key,
    queryFn: async () => {
      const found = rows(await base44.entities.DocumentPartCoverage.filter({ document_key: key }, "-updated_date", 2));
      if (found.length > 1) throw Error("Two checklists exist for this document. Reconcile them before editing.");
      return found[0] || null;
    },
  });
  const version = result.data ? `${result.data.id}:${result.data.updated_date}` : "";
  const save = async (value, expectedVersion) => {
    if (!key || result.isPending || result.isError) throw Error("The checklist is not ready.");
    if (expectedVersion !== version) throw Error("Someone else updated the checklist. Discard and reopen before saving.");
    const records = base44.entities.DocumentPartCoverage;
    const prior = result.data;
    if (prior?.id) {
      const changed = await records.updateMany(
        { id: prior.id, document_key: key, updated_date: prior.updated_date }, { $set: { covered: value } },
      );
      if (changed?.updated !== 1) throw Error("Someone else updated the checklist. Reopen it before saving.");
    } else {
      const matches = rows(await records.filter({ document_key: key }, "-updated_date", 2));
      if (matches.length) throw Error("A checklist was just created. Reopen it before saving.");
      // Creation is independent of the estimate/invoice and cannot reset payment fields.
      const created = await records.create({ document_key: key, covered: value });
      if (!created?.id) throw Error("The checklist save could not be verified.");
    }
    const fresh = await result.refetch();
    if (fresh.isError) throw Error("The saved checklist could not be reloaded.");
    await qc.invalidateQueries({ queryKey: ["document-part-coverage", key] });
  };
  return { key, version, saved: result.data?.covered || NO_ROWS, ready: !!key && !result.isPending && !result.isError, error: result.error, save, refresh: result.refetch };
}
