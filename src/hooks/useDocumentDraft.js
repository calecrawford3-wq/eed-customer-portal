import { useLayoutEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { buildSharedDocumentWrite, canAutosaveDocument, persistSharedDocumentDraft } from "@/lib/sharedDocumentDraft";
import { useAuth } from "@/lib/AuthContext";
import { applyChanges, encodeChanges, readStoredDraft, saveStoredDraft } from "@/lib/documentDraftStorage";

export function useDocumentDraft({ kind, id, context, form, formRef, baselineRef, setForm }) {
  const { user, isAuthenticated } = useAuth();
  const scope = isAuthenticated && user?.id ? `eed:document-draft:v1:${user.id}:${kind}:` : "";
  const key = scope ? scope + (id ? `id:${id}` : `new:${context}`) : "";
  const active = useRef(null);
  const [status, setStatus] = useState("");
  const [sharedRevision, bumpRevision] = useState(0);
  const [conflict, setConflict] = useState(false);
  const keep = useRef(false);
  const restorePending = useRef(null);

  function activate(baseline) {
    if (!key) return;
    if (active.current?.key === key) {
      if (baseline.updated_date && baseline.updated_date !== active.current.revision) {
        active.current.epoch = (active.current.epoch || 0) + 1;
        active.current.revision = baseline.updated_date;
        active.current.sharedBlocked = null;
        bumpRevision(x => x + 1);
      }
      return;
    }
    active.current = { key, revision: baseline.updated_date };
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

  function sharedEnabled(before) {
    return user?.role === "admin" && canAutosaveDocument(before, id);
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
    const entry = active.current;
    if (entry?.blocked) return;
    const before = JSON.parse(baselineRef.current);
    const changed = JSON.stringify(form) !== baselineRef.current;
    if (!changed) {
      setStatus(value => value === "Draft saved to portal" ? value : "");
      return;
    }
    const fallback = recovered ? "Draft saved only on this device; use Save to share"
      : entry?.written ? "Some changes need Save" : "Device draft could not be saved";
    if (!sharedEnabled(before)) { setStatus(fallback); return; }
    if (entry.sharedBlocked) { setStatus(entry.sharedBlocked); return; }
    const write = buildSharedDocumentWrite({ kind, id, baseline: before, current: form, revision: entry.revision });
    if (!write) { setStatus(fallback); return; }
    setStatus("Saving draft to portal…");
    if (entry.inFlight) return;
    const snapshot = JSON.stringify(form);
    const timer = setTimeout(async () => {
      const epoch = entry.epoch;
      entry.inFlight = true;
      const entity = kind === "estimate" ? base44.entities.Estimate : base44.entities.Invoice;
      try {
        const result = await persistSharedDocumentDraft(entity, write);
        if (active.current !== entry || entry.epoch !== epoch) return;
        if (result.conflict) {
          entry.sharedBlocked = recovered
            ? "Draft changed elsewhere. Edits are on this device; reopen and review before saving."
            : "Draft changed elsewhere. Copy your edits before reopening the latest version.";
          setStatus(entry.sharedBlocked);
          return;
        }
        entry.revision = result.revision;
        baselineRef.current = snapshot;
        flush(formRef.current);
        setStatus("Draft saved to portal");
        // Render again even if status is unchanged; edits may have arrived
        // during this request and need their own condition-matched write.
        bumpRevision(x => x + 1);
      } catch {
        if (active.current !== entry || entry.epoch !== epoch) return;
        entry.sharedBlocked = recovered
          ? "Could not confirm the portal save. Draft saved only on this device."
          : "Could not confirm the portal save. Keep this page open and try Save.";
        setStatus(entry.sharedBlocked);
      } finally { entry.inFlight = false; }
    }, 650);
    return () => clearTimeout(timer);
  }, [key, id, kind, form, user?.role, sharedRevision]);

  function canLeave() {
    const local = flush(formRef.current);
    const before = baselineRef.current ? JSON.parse(baselineRef.current) : null;
    return (!sharedEnabled(before) || JSON.stringify(formRef.current) === baselineRef.current) && local;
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
    // Recovered content may be reviewed explicitly but must never
    // automatically replace a newer working copy.
    active.current.sharedBlocked = "Recovered edits need review and Save";
    setForm(merged);
  }

  function finalize(submitted, savedRecord) {
    if (!key) return;
    const createdId = savedRecord?.id;
    if (active.current?.key === key) {
      active.current.epoch = (active.current.epoch || 0) + 1;
      active.current.revision = savedRecord?.updated_date;
      active.current.sharedBlocked = null;
      setStatus("");
      bumpRevision(x => x + 1);
    }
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
