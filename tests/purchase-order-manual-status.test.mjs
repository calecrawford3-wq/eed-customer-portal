import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { manualPurchaseOrderStatuses, saveManualPurchaseOrderStatus } from "../src/lib/purchaseOrderLine.js";

const stamp = "2026-12-09T04:46:26.429000";
const draft = { id: "sample-po", status: "draft", updated_date: stamp, total: 553.16 };
function database(row) {
  let writes = 0;
  return { get writes() { return writes; }, row, async updateMany(filter, { $set }) {
    if (Object.entries(filter).some(([k,v]) => row[k] !== v)) return { updated: 0 };
    writes++; Object.assign(row, $set); return { updated: 1 };
  }};
}

test("manual acknowledgement of an unreceived draft is persisted without workflow fields", async () => {
  const entity = database({ ...draft });
  const saved = await saveManualPurchaseOrderStatus(entity, draft, "draft", "acknowledged",
    { notes: "Confirmed by shop", total: 553.16, receipt_log: ["forged"], received_date: "2026-12-09", turn14_order_id: "ignored" });
  assert.equal(saved.status, "acknowledged");
  assert.equal(entity.row.status, "acknowledged");
  assert.equal(entity.writes, 1);
  assert.deepEqual(entity.row, { ...draft, status: "acknowledged", notes: "Confirmed by shop" });
});

test("receipt ownership and supplier status changes are preserved", async () => {
  for (const row of [
    { ...draft, status: "partial", line_items: [{ received_qty: 1 }] },
    { ...draft, updated_date: "2026-12-09T04:47:00.001000", status: "ready" },
  ]) {
    const entity = database(row);
    await assert.rejects(saveManualPurchaseOrderStatus(entity, draft, "draft", "acknowledged", {}), /changed/);
    assert.equal(entity.writes, 0);
  }
  assert.deepEqual(manualPurchaseOrderStatuses({ ...draft, status: "partial" }), ["partial"]);
  assert.deepEqual(manualPurchaseOrderStatuses({ ...draft, receipt_log: [{}] }), ["draft"]);
  assert.ok(!manualPurchaseOrderStatuses(draft).includes("received"));
  await assert.rejects(saveManualPurchaseOrderStatus(database(draft), draft, "sent", "acknowledged", {}), /changed/);
});

test("Save passes an explicit status selection and refreshes Accounting commitments", () => {
  const page = readFileSync(new URL("../src/pages/PurchaseOrderDetail.jsx", import.meta.url), "utf8");
  assert.match(page, /saveMutation\.mutate\(\{ data: form, nextStatus: statusChangePending \? pendingStatus/);
  assert.match(page, /queryKey: \["sent-po-commitments"\]/);
});
