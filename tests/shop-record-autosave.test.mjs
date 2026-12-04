import test from "node:test";
import assert from "node:assert/strict";
import { BUILD_AUTOSAVE_FIELDS, BUILD_SAVE_FIELDS, TASK_AUTOSAVE_FIELDS, mergeShopEdits, persistShopEdits, ShopRecordConflict } from "../src/lib/shopRecordAutosave.js";

const snapshot = {
  id: "fake-build", updated_date: "v1", status: "assembly", engine_serial_number: "fake-engine",
  platform_id: "fake-platform", valve_lash_intake: { valve_1: ".005", valve_2: ".006" },
};
const lash = { "valve_lash_intake.valve_1": { before: ".005", value: ".007" } };
const get = value => async () => structuredClone(value);

test("same engine build record receives only the validated factual fields", async () => {
  let update;
  const entity = {
    get: get(snapshot),
    updateMany: async (filter, patch) => { update = { filter, patch }; return { updated: 1 }; },
  };
  const result = await persistShopEdits({ entity, id: snapshot.id, relation: {}, edits: lash, allowed: BUILD_AUTOSAVE_FIELDS });
  assert.deepEqual(update.filter, {
    id: snapshot.id, updated_date: "v1",
    valve_lash_intake: { $eq: { valve_1: ".005", valve_2: ".006" } },
  });
  assert.deepEqual(update.patch, { $set: { valve_lash_intake: { valve_1: ".007", valve_2: ".006" } } });
  assert.equal(result.status, "assembly");
  assert.equal(result.valve_lash_intake.valve_1, ".007");
});

test("concurrent changes in another valve merge after a conditional miss", async () => {
  let attempts = 0;
  const concurrent = { ...snapshot, updated_date: "v2", valve_lash_intake: { valve_1: ".005", valve_2: ".008" } };
  const entity = {
    get: async () => structuredClone(attempts === 0 ? snapshot : concurrent),
    updateMany: async (query, data) => {
      attempts++;
      if (attempts === 1) return { updated: 0 };
      assert.equal(query.updated_date, "v2");
      assert.deepEqual(data.$set.valve_lash_intake, { valve_1: ".007", valve_2: ".008" });
      return { updated: 1 };
    },
  };
  await persistShopEdits({ entity, id: snapshot.id, relation: {}, edits: lash, allowed: BUILD_AUTOSAVE_FIELDS });
  assert.equal(attempts, 2);
});

test("competing same valve value never overwritten", async () => {
  const entity = {
    get: get({ ...snapshot, valve_lash_intake: { valve_1: ".010" } }),
    updateMany: async () => assert.fail("conflicting update must not be sent"),
  };
  await assert.rejects(persistShopEdits({ entity, id: snapshot.id, relation: {}, edits: lash, allowed: BUILD_AUTOSAVE_FIELDS }), ShopRecordConflict);
});

test("blocked link, stale task relationship, and missing record write nothing", async () => {
  const write = async () => assert.fail("unverified update must not be sent");
  await assert.rejects(persistShopEdits({
    entity: { get: write, updateMany: write }, id: snapshot.id, relation: {}, edits: lash,
    allowed: BUILD_AUTOSAVE_FIELDS, authorize: async () => { throw new Error("Linked build changed"); },
  }), /Linked build changed/);
  await assert.rejects(persistShopEdits({
    entity: { get: get({ id: "fake-task", updated_date: "v1", build_id: "other-build", notes: "" }), updateMany: write },
    id: "fake-task", relation: { build_id: snapshot.id }, edits: { notes: { before: "", value: "Task note" } },
    allowed: TASK_AUTOSAVE_FIELDS,
  }), /linked record could not be verified/);
  await assert.rejects(persistShopEdits({
    entity: { get: get(null), updateMany: write }, id: snapshot.id, relation: {}, edits: lash, allowed: BUILD_AUTOSAVE_FIELDS,
  }), /linked record could not be verified/);
});

test("job task measurements use the linked build ID and never change workflow state", async () => {
  const task = { id: "fake-task", updated_date: "v1", build_id: "fake-build", measurements: "old", status: "pending" };
  const result = await persistShopEdits({
    entity: {
      get: get(task),
      updateMany: async (filter, patch) => {
        assert.deepEqual(filter, { id: task.id, updated_date: "v1", build_id: "fake-build", measurements: { $eq: "old" } });
        assert.deepEqual(patch, { $set: { measurements: ".007" } });
        return { updated: 1 };
      },
    },
    id: task.id, relation: { build_id: task.build_id },
    edits: { measurements: { before: "old", value: ".007" } }, allowed: TASK_AUTOSAVE_FIELDS,
  });
  assert.equal(result.status, "pending");
});

test("reject invalid fields or measurement types before triggering any effects", () => {
  assert.throws(() => mergeShopEdits(snapshot, { status: { before: "assembly", value: "complete" } }, BUILD_SAVE_FIELDS), /cannot be saved/);
  assert.throws(() => mergeShopEdits(snapshot, { customer_id: { before: null, value: "other" } }, BUILD_AUTOSAVE_FIELDS), /cannot be saved/);
  assert.throws(() => mergeShopEdits(snapshot, { "cam_info.intake_degrees": { before: null, value: 8 } }, BUILD_AUTOSAVE_FIELDS), /1 to 6/);
  assert.throws(() => mergeShopEdits(snapshot, { "cam_info.intake_degrees": { before: null, value: "4" } }, BUILD_AUTOSAVE_FIELDS), /1 to 6/);
  assert.deepEqual(mergeShopEdits(snapshot, { "cam_info.intake_degrees": { before: null, value: 4 } }, BUILD_AUTOSAVE_FIELDS), { cam_info: { intake_degrees: 4 } });
});

test("existing explicit identity edit still runs ordinary manual update", async () => {
  const result = await persistShopEdits({
    entity: {
      get: get(snapshot),
      update: async (id, patch) => { assert.equal(id, snapshot.id); return { ...snapshot, ...patch }; },
      updateMany: async () => assert.fail("identity changes retain existing manual workflow"),
    },
    id: snapshot.id, relation: {}, edits: { engine_serial_number: { before: "fake-engine", value: "updated-fake-engine" } },
    allowed: BUILD_SAVE_FIELDS, manual: true,
  });
  assert.equal(result.engine_serial_number, "updated-fake-engine");
});

