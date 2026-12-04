import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

export function EngineShortageOverrideForm({ shortages, onCancel, onConfirm, busy = false }) {
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm">Use this only if the engine is physically complete. Only reserved stock is deducted. The listed shortages stay on the build’s parts records.</p>
      <ul className="max-h-40 overflow-y-auto rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        {shortages.map((part, i) => <li key={part.part_id + ":" + i}>{part.name || part.part_id}: short {part.short}</li>)}
      </ul>
      <Label>Why are these shortages safe to override?
        <Textarea className="mt-1" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Customer supplied parts, used a verified substitute, or inventory count is wrong" />
      </Label>
      <Label className="flex items-center gap-2">
        <Checkbox checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} />
        I confirm the engine is physically complete.
      </Label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="button" variant="destructive" disabled={busy || !confirmed || !reason.trim()} onClick={() => onConfirm(reason.trim())}>Complete with shortages</Button>
      </div>
    </div>
  );
}

export default function EngineShortageOverride({ pending, onClose, busy }) {
  if (!pending) return null;
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Complete engine with parts shortages?</DialogTitle></DialogHeader>
        <EngineShortageOverrideForm shortages={pending.shortages} onCancel={onClose} busy={busy} onConfirm={pending.retry} />
      </DialogContent>
    </Dialog>
  );
}
