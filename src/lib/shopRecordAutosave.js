import { validBalanceRecord } from "./engineBalanceLayout.js";
const objectFields = new Set(["cam_info", "valve_lash_intake", "valve_lash_exhaust", "internal_measurements"]);
export const BUILD_AUTOSAVE_FIELDS = new Set([
  ...objectFields, "balance_draft_json", "balance_layout_json", "assembly_notes", "application", "transmission_type", "max_rpm",
  "refresh_interval", "oil_recommendation", "oil_change_interval", "spark_plug_recommendation",
]);
export const BUILD_SAVE_FIELDS = new Set([
  ...BUILD_AUTOSAVE_FIELDS, "engine_serial_number", "eed_id", "customer_id", "customer_name",
  "customer_engine_id", "invoice_number", "platform_id", "spec_sheet_id", "storage_location", "start_date",
]);
export const TASK_AUTOSAVE_FIELDS = new Set(["notes", "measurements"]);

export function equalField(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function fieldValue(source, path) {
  const [field, key] = path.split(".");
  return key ? source?.[field]?.[key] : source?.[field];
}

export class ShopRecordConflict extends Error {}

export function mergeShopEdits(latest, edits, allowed) {
  const patch = {};
  for (const [path, edit] of Object.entries(edits)) {
    const [field, key, extra] = path.split(".");
    if (!allowed.has(field) || extra || (key && (!objectFields.has(field) || !/^[a-z][a-z0-9_]*$/.test(key)))) {
      throw new Error("This field cannot be saved from this editor.");
    }
    const camDegrees = field === "cam_info" && /^(intake|exhaust)_degrees$/.test(key || "");
    if (camDegrees && edit.value !== "" && (!Number.isInteger(edit.value) || edit.value < 1 || edit.value > 6)) throw new Error("Choose a cam setting from 1 to 6 degrees.");
    if (key && !camDegrees && typeof edit.value !== "string") throw new Error("Enter a valid measurement.");
    if (!key && objectFields.has(field)) throw new Error("Save each measurement separately.");
    if (!key && field !== "max_rpm" && typeof edit.value !== "string") throw new Error("Enter a valid value.");
    if (field === "max_rpm" && edit.value !== "" && (!Number.isInteger(edit.value) || edit.value < 0)) {
      throw new Error("Enter a nonnegative whole RPM value.");
    }
    if (["balance_draft_json","balance_layout_json"].includes(field) && !validBalanceRecord(field,edit.value)) {
      throw new Error("The balance layout could not be validated.");
    }
    if ((field === "platform_id" || field === "engine_serial_number") && !edit.value.trim()) {
      throw new Error("This build needs a platform and engine serial number.");
    }
    if (field === "start_date" && edit.value && !/^\d{4}-\d{2}-\d{2}$/.test(edit.value)) {
      throw new Error("Enter a valid start date.");
    }
    const remote = fieldValue(latest, path);
    if (equalField(remote, edit.value)) continue;
    if (!equalField(remote, edit.before)) {
      throw new ShopRecordConflict("Someone changed the same field. Review the current server values before saving.");
    }
    if (key) patch[field] = { ...(patch[field] || latest[field] || {}), [key]: edit.value };
    else patch[field] = edit.value;
  }
  return patch;
}

export async function persistShopEdits({ entity, id, relation, edits, allowed, authorize, manual = false }) {
  await authorize?.();
  for (let attempt = 0; attempt < 3; attempt++) {
    const latest = await entity.get(id);
    if (latest?.id !== id || !latest.updated_date || !Object.entries(relation).every(([k, v]) => latest[k] === v)) {
      throw new Error("The linked record could not be verified. Reopen the job and try again.");
    }
    const patch = mergeShopEdits(latest, edits, allowed);
    if (!Object.keys(patch).length) return latest;
    if (manual && Object.keys(patch).some(field => !BUILD_AUTOSAVE_FIELDS.has(field) && !TASK_AUTOSAVE_FIELDS.has(field))) {
      return await entity.update(id, patch);
    }
    const result = await entity.updateMany({ id, updated_date: latest.updated_date, ...relation, ...Object.fromEntries(Object.keys(patch).map(field => [field, { $eq: latest[field] ?? null }])) }, { $set: patch });
    if (result?.updated === 1) return { ...latest, ...patch };
    if (result?.updated !== 0) throw new Error("The server did not confirm the save.");
    await authorize?.();
  }
  throw new ShopRecordConflict("The record kept changing while saving. Review and retry.");
}
