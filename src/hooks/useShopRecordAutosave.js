import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { equalField, fieldValue, persistShopEdits, ShopRecordConflict } from "@/lib/shopRecordAutosave";

export function useShopRecordAutosave({ entity, record, kind, relation = {}, authorize, autoFields, allowedFields = autoFields, onCommitted }) {
  const { user, isAuthenticated } = useAuth();
  const id = record?.id;
  const key = id && isAuthenticated && user?.role === "admin" && user?.id ? `eed:shop-edits:v1:${user.id}:${kind}:${id}:${JSON.stringify(relation)}` : "";
  const pending = useRef({});
  const latest = useRef(record);
  const failed = useRef(false);
  const saving = useRef(false);
  const currentKey = useRef("");
  const mounted = useRef(false);
  const previousRecord = useRef(record);
  const latestRun = useRef(null);
  const latestStore = useRef(null);
  const [revision, changed] = useState(0);
  const [status, setStatus] = useState("");
  const [pendingDeviceSave, setPendingDeviceSave] = useState(false);

  if (record !== previousRecord.current) {
    previousRecord.current = record;
    latest.current = record;
  }

  function store() {
    if (!key) return false;
    let success = false;
    try {
      if (Object.keys(pending.current).length) {
        window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), edits: pending.current }));
      } else {
        window.localStorage.removeItem(key);
      }
      success = true;
    } catch {
      // Server autosave still works when browser storage is restricted.
    }
    if (mounted.current) setPendingDeviceSave(success);
    return success;
  }

  latestStore.current = store;

  useLayoutEffect(() => {
    if (!key || currentKey.current === key) return;
    currentKey.current = key;
    pending.current = {};
    failed.current = false;
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) || "null");
      if (saved && Number.isFinite(saved.at) && Date.now() - saved.at < 14 * 86400000) {
        pending.current = saved.edits;
      }
    } catch {
      // A blocked or corrupt recovery copy does not prevent editing.
    }
    changed(n => n + 1);
  }, [key]);

  function setField(path, value) {
    if (!id || !key || currentKey.current !== key || !allowedFields.has(path.split(".")[0])) return;
    const entry = pending.current[path];
    const before = entry ? entry.before : (fieldValue(latest.current, path) ?? null);
    if (equalField(before, value) && !saving.current) {
      delete pending.current[path];
    } else {
      pending.current[path] = { before, value };
    }
    // A real conflict requires an explicit refresh, not silent retries.
    store();
    changed(n => n + 1);
  }

  async function save(manual = false) {
    if (!id || !key || currentKey.current !== key || saving.current || (!manual && failed.current)) return false;
    const submitted = Object.fromEntries(Object.entries(pending.current)
      .filter(([path]) => (manual ? allowedFields : autoFields).has(path.split(".")[0])));
    if (!Object.keys(submitted).length) return false;
    saving.current = true;
    failed.current = false;
    if (mounted.current) setStatus("Saving…");
    try {
      const saved = await persistShopEdits({ entity, id, relation, edits: submitted, allowed: manual ? allowedFields : autoFields, authorize, manual });
      for (const [path, edit] of Object.entries(submitted)) {
        const newer = pending.current[path];
        if (equalField(newer?.value, edit.value)) delete pending.current[path];
        else if (newer) newer.before = edit.value;
      }
      latest.current = saved;
      store();
      if (mounted.current) setStatus("Saved");
      onCommitted?.(saved, manual, submitted);
      return true;
    } catch (err) {
      failed.current = true;
      if (mounted.current) setStatus(err instanceof ShopRecordConflict ? "Conflict: someone changed the same field"
        : err?.message ? `Not saved: ${err.message}` : "Not saved. Retry.");
      return false;
    } finally {
      saving.current = false;
      if (mounted.current) changed(n => n + 1);
    }
  }

  latestRun.current = save;
  useEffect(() => {
    mounted.current = true;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void latestRun.current?.();
    };
    const warn = event => {
      if (Object.keys(pending.current).length && !latestStore.current?.()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", warn);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", warn);
      void latestRun.current?.();
    };
  // Each editor instance is keyed to its record, so visibility and unmount
  // handlers can always flush the latest callback for that same record.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!key || failed.current || saving.current) return;
    if (!Object.keys(pending.current).some(path => autoFields.has(path.split(".")[0]))) return;
    const t = setTimeout(() => { void latestRun.current?.(); }, 750);
    return () => clearTimeout(t);
  }, [autoFields, key, revision]);

  function value(path) {
    return pending.current[path]?.value ?? fieldValue(latest.current, path) ?? "";
  }
  async function review() {
    try {
      await authorize?.();
      const remote = await entity.get(id);
      if (remote?.id !== id || !Object.entries(relation).every(([k, v]) => remote[k] === v)) return;
      latest.current = remote;
      // Only discard fields changed remotely; leave unrelated pending edits.
      for (const [path, edit] of Object.entries(pending.current)) {
        const liveValue = fieldValue(remote, path);
        if (!equalField(liveValue, edit.before)) delete pending.current[path];
      }
      failed.current = false;
      store();
      setStatus("Loaded current server values");
      changed(n => n + 1);
    } catch {
      setStatus("Could not load the current record. Your edits are still here.");
    }
  }

  const hasChanges = !!key && Object.keys(pending.current).length > 0;
  const needsManualSave = hasChanges && Object.keys(pending.current).some(path => !autoFields.has(path.split(".")[0]));
  const displayStatus = saving.current ? "Saving…" : failed.current ? status
    : needsManualSave ? "Some details need Save Changes"
      : hasChanges ? "Autosave pending…" : status;

  const preview = { ...latest.current };
  for (const [path, edit] of Object.entries(pending.current)) {
    const [field, leaf] = path.split(".");
    if (leaf) preview[field] = { ...preview[field], [leaf]: edit.value };
    else preview[field] = edit.value;
  }
  return { value, setField, save, review, hasChanges, preview, needsManualSave, status: displayStatus,
    isSaving: saving.current, isConflict: status.startsWith("Conflict:"), isError: failed.current,
    deviceCopy: pendingDeviceSave };
}
