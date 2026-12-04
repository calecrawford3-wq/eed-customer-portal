// Normalizes Base44 invocation results: a 409 may come back as a response or an exception.
export async function requestEngineCompletion(invoke, buildId, overrideReason = "") {
  const reason = typeof overrideReason === "string" ? overrideReason.trim() : "";
  const payload = { build_id: buildId };
  if (reason) Object.assign(payload, { allow_shortage_override: true, override_reason: reason });
  try {
    const res = await invoke("completeEngineBuild", payload);
    return res?.data || res || {};
  } catch (error) {
    if (error?.response?.data?.blocked === true) return error.response.data;
    throw error;
  }
}

export function completionShortages(result) {
  return result?.blocked === true && result.reason !== "incomplete_required_tasks" &&
    Array.isArray(result.shortages) && result.shortages.length > 0 ? result.shortages : null;
}

export function completionMessage(result, fallback = "Could not complete this build.") {
  return result?.message || result?.error || fallback;
}
