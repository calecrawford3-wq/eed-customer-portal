import { balanceWeightsReady, calculateBuildBalance, encodeBuildBalance, readBalanceDraft, validBalanceRecord } from "./engineBalanceLayout.js";
import { BUILD_AUTOSAVE_FIELDS, persistShopEdits } from "./shopRecordAutosave.js";

export function benchMode(value) {
  return ["baseline","planned"].includes(value) ? value : "auto";
}

export function chooseBenchMode(result, preference) {
  if (benchMode(preference) !== "auto" && result[preference]) return preference;
  return result.planned?.removal>0 && result.planned.recExcess<result.baseline.recExcess ? "planned" : "baseline";
}

export function namedWorksheet(name, draft, preference) {
  const label=name.trim();
  if (!label || label.length>100) throw Error("Enter a worksheet name (1–100 characters).");
  if (!draft || !validBalanceRecord("balance_draft_json",draft)) throw Error("Enter or reopen worksheet data first.");
  return { name:label, draft_json:JSON.stringify(readBalanceDraft(draft)), preferred_mode:benchMode(preference) };
}

export function benchAssignment(build, raw, preference) {
  if (!build?.id || !build.updated_date) throw Error("Select a build first.");
  const {draft_json}=namedWorksheet("Assignment",raw,preference);
  const draft=readBalanceDraft(draft_json);
  const result=balanceWeightsReady(draft)?calculateBuildBalance(draft):null;
  const layout=result?encodeBuildBalance(draft,chooseBenchMode(result,preference)):null;
  if (!layout && build.balance_layout_json) throw Error("This build already has a saved layout. Finish the worksheet before replacing it.");
  const edits={balance_draft_json:{before:build.balance_draft_json??null,value:draft_json}};
  if (layout) edits.balance_layout_json={before:build.balance_layout_json??null,value:layout};
  const replaces=Object.values(edits).some(({before,value})=>before && before!==value);
  return {edits,replaces,layout:!!layout};
}

export async function assignBenchWorksheet({entity,build,assignment}) {
  return persistShopEdits({entity,id:build.id,relation:{},edits:assignment.edits,allowed:BUILD_AUTOSAVE_FIELDS});
}
