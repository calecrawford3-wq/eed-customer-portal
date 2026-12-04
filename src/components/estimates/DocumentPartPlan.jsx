import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { summarizePartPlan, estimatePartsProfit } from "@/lib/documentPartPlan";

const money = n => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const qty = n => Math.max(0, Number(n) || 0);

export default function DocumentPartPlan({ document, lines, coverage }) {
  const [edits, setEdits] = useState(null);
  const [editedVersion, setEditedVersion] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const plan = summarizePartPlan(lines, edits || coverage.saved);
  const { breakdown, fullCost, coveredCost, remainingCost } = plan;
  const { profitAfterAllParts, afterRemainingPartsSpend } = estimatePartsProfit(document, plan);
  const hasMissingCost = breakdown.some(r => r.missingCost);
  const setCovered = (row, value) => {
    setMessage("");
    if (!edits) setEditedVersion(coverage.version);
    const changed = Math.min(row.required, Math.round(qty(value) * 1000) / 1000);
    setEdits(prev => [...(prev || coverage.saved).filter(c => c.part_key !== row.key), ...(changed ? [{ part_key: row.key, quantity: changed }] : [])]);
  };
  const save = async () => {
    setSaving(true);
    try {
      await coverage.save(edits, editedVersion);
      setEdits(null);
      setMessage("Purchasing checklist saved.");
    } catch (error) {
      setMessage(error?.response?.data?.error || error?.message || "Couldn't save the checklist.");
    } finally {
      setSaving(false);
    }
  };
  if (!breakdown.length) return null;
  return <details className="mb-6 rounded-lg border border-slate-200 bg-white p-4 print:hidden">
    <summary className="cursor-pointer font-semibold text-slate-900">Parts purchasing · {money(remainingCost)} {hasMissingCost ? "known cost left to buy" : "left to buy"} <span className="ml-2 text-sm font-medium text-slate-600">· {money(afterRemainingPartsSpend)} left after unchecked parts</span></summary>
    <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
      <div>Full parts cost <strong>{money(fullCost)}</strong></div>
      <div>Already covered <strong>{money(coveredCost)}</strong></div>
      <div>Still to buy <strong>{money(remainingCost)}</strong></div>
    </div>
    <div aria-live="polite" className="mt-4 grid grid-cols-1 gap-3 rounded-md bg-slate-50 p-3 sm:grid-cols-2">
      <div>
        <p className="text-xs font-medium text-slate-600">Estimated profit after all parts</p>
        <strong className={profitAfterAllParts < 0 ? "text-red-700" : "text-slate-900"}>{money(profitAfterAllParts)}</strong>
      </div>
      <div>
        <p className="text-xs font-medium text-slate-600">Left after buying unchecked parts</p>
        <strong className={afterRemainingPartsSpend < 0 ? "text-red-700" : "text-emerald-700"}>{money(afterRemainingPartsSpend)}</strong>
      </div>
      <p className="text-xs text-slate-600 sm:col-span-2">Uses sales after discounts and applied credits, excluding tax and shipping charged to the customer. Neither figure deducts labor, machining, fees, or overhead. Checked parts reduce what is left to buy, not the cost already spent.</p>
    </div>
    <p className="mt-2 text-xs text-slate-600">Check parts you already bought or have in stock. Covered parts still count toward the build’s parts cost. This does not reserve inventory or change the customer total. Labor and machining are not included.</p>
    {hasMissingCost && <p className="mt-2 text-xs text-amber-800">Some parts have no recorded cost. Totals only include known costs.</p>}
    {!coverage.key && <p className="mt-2 text-sm">Save the document before editing its purchasing checklist.</p>}
    {coverage.error && <p className="mt-2 text-sm text-red-700">{coverage.error.message || "Couldn't load the checklist."}</p>}
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-slate-600"><th>Part</th><th>Needed</th><th>All covered</th><th>Qty covered</th><th className="text-right">Spend left</th></tr></thead>
        <tbody>{breakdown.map(r => <tr className="border-b" key={r.key}>
          <td className="py-2 pr-3">{r.name || r.number || r.partId}{r.number && r.name !== r.number && <small className="ml-2 text-slate-500">{r.number}</small>}</td>
          <td>{r.required}</td>
          <td><input type="checkbox" aria-label={`All ${r.name || r.number || r.partId} covered`} checked={r.covered === r.required} disabled={!coverage.ready || saving} onChange={e => setCovered(r, e.target.checked ? r.required : 0)} /></td>
          <td><input className="w-20 rounded border px-2 py-1" type="number" aria-label={`Quantity covered for ${r.name || r.number || r.partId}`} min="0" max={r.required} step="0.001" value={r.covered} disabled={!coverage.ready || saving} onChange={e => setCovered(r, e.target.value)} /></td>
          <td className="text-right">{money(r.remainingCost)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" disabled={!edits || !coverage.ready || saving} onClick={save}>{saving ? "Saving..." : "Save checklist"}</Button>
      {edits && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => { setEdits(null); setMessage(""); coverage.refresh(); }}>Discard checklist changes</Button>}
      {message && <span role="status" className="text-sm">{message}</span>}
    </div>
  </details>;
}
