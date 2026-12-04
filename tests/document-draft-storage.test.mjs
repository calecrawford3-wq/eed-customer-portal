import { after, test } from "node:test";
import assert from "node:assert/strict";
import { applyChanges, encodeChanges, readStoredDraft, saveStoredDraft } from "../src/lib/documentDraftStorage.js";

const cache = new Map();
globalThis.window = { localStorage: {
  getItem: key => cache.get(key) ?? null,
  setItem: (key, value) => cache.set(key, value),
  removeItem: key => cache.delete(key),
} };
after(() => { delete globalThis.window; });

test("recover an uncreated estimate with customer, line, and deposit edits", () => {
  const defaults = { status: "draft", customer_id: "", line_items: [], deposit_required: false, notes: "" };
  const form = { ...defaults, customer_id: "customer", line_items: [{ item_name: "Parts", unit_price: 12.5 }], deposit_required: true };
  const { changes, complete } = encodeChanges(defaults, form, "estimate");
  assert.equal(complete, true);
  assert.equal(saveStoredDraft("staff:estimate:new", changes), true);
  assert.deepEqual(applyChanges(defaults, readStoredDraft("staff:estimate:new").changes, false).form, form);
  assert.equal(readStoredDraft("other-staff:estimate:new"), null);
  assert.equal(readStoredDraft("staff:invoice:new"), null);
});

test("invoice recovery never writes status, payment details, applied credits, or access tokens", () => {
  const baseline = { status: "draft", amount_paid: 0, notes: "", due_date: "" };
  const form = { ...baseline, status: "sent", amount_paid: 25, notes: "draft notes", due_date: "2027-01-01", public_access_token: "secret", applied_credits: 10, payments: [{ amount: 25 }] };
  const { changes, complete } = encodeChanges(baseline, form, "invoice");
  assert.equal(complete, false);
  assert.deepEqual(Object.keys(changes), ["notes", "due_date"]);
  const restored = applyChanges(baseline, changes, false).form;
  assert.equal(restored.status, "draft");
  assert.equal(restored.amount_paid, 0);
  assert.equal(restored.public_access_token, undefined);
});

test("on a saved record a competing edit requires explicit recovery review", () => {
  const { changes } = encodeChanges({ notes: "old" }, { notes: "my edit" }, "invoice");
  assert.equal(applyChanges({ notes: "elsewhere" }, changes, true).conflict, true);
  assert.equal(applyChanges({ notes: "my edit" }, changes, true).updated, false);
  assert.equal(applyChanges({ notes: "elsewhere" }, changes, false).form.notes, "my edit");
});

test("keep server revision with draft and handle discard, storage failure, expiry", () => {
  assert.equal(saveStoredDraft("staff:estimate:123", { notes: { value: "draft" } }, "v1"), true);
  assert.equal(readStoredDraft("staff:estimate:123").revision, "v1");
  assert.equal(saveStoredDraft("staff:estimate:123", null), true);
  assert.equal(readStoredDraft("staff:estimate:123"), null);
  cache.set("expired", JSON.stringify({ changes: { notes: { value: "draft" } }, savedAt: Date.now() - 15 * 86400000 }));
  assert.equal(readStoredDraft("expired"), null);
  const writable = window.localStorage;
  window.localStorage = { setItem: () => { throw new Error("Quota or denied"); } };
  assert.equal(saveStoredDraft("unavailable", { notes: { value: "" } }), false);
  window.localStorage = writable;
});

