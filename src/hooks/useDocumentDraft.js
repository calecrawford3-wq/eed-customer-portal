import { useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { applyChanges, encodeChanges, readStoredDraft, saveStoredDraft } from "@/lib/documentDraftStorage";

export function useDocumentDraft({ kind, id, context, form, formRef, baselineRef, setForm }) {
  const { user, isAuthenticated } = useAuth();
  const scope = isAuthenticated && user?.id ? `eed:document-draft:v1:${user.id}:${kind}:` : "";
  const key = scope ? scope + (id ? `id:${id}` : `new:${context}`) : "";
  const active = useRef(null);
  const [status, setStatus] = useState("");
  const [conflict, setConflict] = useState(false);
  const keep = useRef(false);
  const restorePending = useRef(null);

  function activate(baseline) {
    if (!key || active.current?.key === key) return;
    active.current = { key, current: baseline };
    keep.current = false;
    restorePending.current = null;
    setStatus("");
    setConflict(false);
    const saved = readStoredDraft(key);
    if (!saved) return;
    const result = applyChanges(baseline, saved.changes, Boolean(id));
    if (result.conflict || (result.updated && id && saved.revision && baseline.updated_date && saved.revision !== baseline.updated_date)) {
      active.current.blocked = saved.changes;
      setConflict(true);
      return;
    }
    if (!result.updated) {
      saveStoredDraft(key, null);
      return;
    }
    keep.current = true;
    restorePending.current = formRef.current;
    setForm(result.form);
  }

  function flush(current) {
    const entry = active.current;
    if (!key || key !== entry?.key || !baselineRef.current || entry.blocked) return false;
    // Hydration schedules a new render. Don't delete the recovery copy using
    // the pre-hydration form from the previous render.
    if (restorePending.current && current === restorePending.current) return false;
    restorePending.current = null;
    const before = JSON.parse(baselineRef.current);
    const { changes, complete } = encodeChanges(before, current, kind);
    const snapshot = JSON.stringify(changes);
    if (entry.currentSnapshot !== snapshot) {
      const hasChanges = Object.keys(changes).length > 0;
      // A clean editor must not clear another tab's recovery copy. Clear
      // only the exact snapshot this editor previously persisted.
      const stored = !hasChanges && entry.currentSnapshot ? readStoredDraft(key) : null;
      const ok = hasChanges ? saveStoredDraft(key, changes, before.updated_date)
        : !stored || JSON.stringify(stored.changes) !== entry.currentSnapshot || saveStoredDraft(key, null);
      entry.written = ok;
      if (ok) entry.currentSnapshot = snapshot;
    }
    return entry.written && complete;
  }

  useLayoutEffect(() => {
    if (!key || !baselineRef.current) return;
    if (id && form.id !== id) return;
    if (!id && form.id) return;
    if (active.current?.key !== key) {
      activate(JSON.parse(baselineRef.current));
      if (restorePending.current || active.current?.blocked) return;
    }
    const recovered = flush(form);
    if (active.current?.blocked) return;
    const changed = JSON.stringify(form) !== baselineRef.current;
    const nextStatus = !changed ? "" : recovered ? "Draft saved on this device"
      : active.current?.written ? "Some changes need Save" : "Device draft could not be saved";
    setStatus(nextStatus);
  });

  function canLeave() {
    return flush(formRef.current);
  }

  function discard() {
    keep.current = false;
    if (key && saveStoredDraft(key, null)) {
      if (active.current?.key === key) {
        active.current.blocked = null;
        active.current.currentSnapshot = undefined;
      }
      setConflict(false);
    }
  }

  function review() {
    const saved = active.current?.blocked;
    if (!saved) return;
    const latest = formRef.current;
    const { form: merged } = applyChanges(latest, saved, false);
    active.current.blocked = null;
    active.current.currentSnapshot = undefined;
    keep.current = true;
    setConflict(false);
    setForm(merged);
  }

  function finalize(submitted, createdId) {
    if (!key) return;
    const { changes } = encodeChanges(submitted, formRef.current, kind);
    if (!id && createdId && active.current?.key === key) {
      // Retain edits made while Create was in flight, attached to the actual
      // saved record rather than offering the same new record for creation.
      if (Object.keys(changes).length) {
        if (!saveStoredDraft(scope + `id:${createdId}`, changes)) return;
      }
      discard();
    } else {
      flush(formRef.current);
    }
  }

  return { status, conflict, review, discard, canLeave, activate, finalize, restored: keep };
}
