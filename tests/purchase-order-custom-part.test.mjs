import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CUSTOM_PO_PART, selectPurchaseOrderPart, poLineDetailsLocked, escapePurchaseOrderText } from "../src/lib/purchaseOrderLine.js";

const base = { part_id: "", part_number: "", description: "Custom gasket", quantity: 2, unit_cost: 4, total: 8 };
const catalog = [{ id: "catalog-id", part_number: "CAT-23", name: "Catalog gasket", unit_cost: 3 }];

test("a custom PO part can retain a manual text SKU without a catalog link", () => {
  const custom = { ...selectPurchaseOrderPart(base, CUSTOM_PO_PART, catalog), part_number: "00-A/4" };
  assert.deepEqual(JSON.parse(JSON.stringify(custom)), { ...base, part_number: "00-A/4" });
  assert.deepEqual(selectPurchaseOrderPart(custom, CUSTOM_PO_PART, catalog), custom);
});

test("switching from a catalog part to custom removes both the link and old part number", () => {
  const stock = selectPurchaseOrderPart(base, "catalog-id", catalog);
  assert.deepEqual(stock, { ...base, part_id: "catalog-id", part_number: "CAT-23", description: "Catalog gasket", unit_cost: 3, total: 6 });
  assert.deepEqual(selectPurchaseOrderPart(stock, CUSTOM_PO_PART, catalog), { ...stock, part_id: "", part_number: "" });
});

test("receipt-managed PO lines are locked but unreceived sent lines stay editable", () => {
  assert.equal(poLineDetailsLocked({ status: "sent", line_items: [base] }), false);
  for (const po of [{ status: "received" }, { status: "partial" }, { receipt_log: [{}] }, { line_items: [{ received_qty: 1 }] }]) {
    assert.equal(poLineDetailsLocked(po), true);
  }
});

test("editor binds the visible custom field to the saved part number and printable and emailed lines escape it", () => {
  const page = readFileSync(new URL("../src/pages/PurchaseOrderDetail.jsx", import.meta.url), "utf8");
  assert.match(page, /<SelectItem value=\{CUSTOM_PO_PART\}>Custom part<\/SelectItem>/);
  assert.match(page, /!line\.part_id && <Input[\s\S]*?value=\{line\.part_number \?\? ""\}[\s\S]*?updateLine\(idx, "part_number", e\.target\.value\)/);
  assert.match(page, /escapePurchaseOrderText\(l\.part_number/);
  assert.match(page, /escapePurchaseOrderText\(line\.part_number/);
  assert.equal(escapePurchaseOrderText("00-A<&>"), "00-A&lt;&amp;&gt;");
});
