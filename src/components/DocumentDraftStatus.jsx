import { Button } from "@/components/ui/button";

export default function DocumentDraftStatus({ draft }) {
  if (draft.conflict) return (
    <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800 print:hidden">
      <p role="status">This document changed elsewhere. Your edits are still on this device. Load them to review before saving.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={draft.review}>Load my edits</Button>
        <Button variant="ghost" size="sm" onClick={draft.discard}>Discard device draft</Button>
      </div>
    </div>
  );
  if (!draft.status) return null;
  return <p role="status" className="mb-2 hidden text-sm text-slate-500 md:block print:hidden">{draft.status}</p>;
}

