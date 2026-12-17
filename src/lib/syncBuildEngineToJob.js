const rows = result => Array.isArray(result) ? result : (result?.items || []);
const open = job => !job.archived && !job.completed_at && !["picked_up", "cancelled", "canceled"].includes(job.stage);

// A build's first engine selection can populate its open job. Never silently
// move a job's existing service history to another physical engine.
export async function syncBuildEngineToJob(entities, build, expectedJobId) {
  if (!build?.id || !build.customer_engine_id || !build.customer_id) return null;
  const linked = rows(await entities.Job.filter({ build_id: build.id })).filter(open);
  if (!linked.length && !expectedJobId) return null;
  if (linked.length !== 1 || (expectedJobId && linked[0].id !== expectedJobId)) {
    throw new Error("The build doesn't have one matching open job.");
  }
  const job = linked[0];
  const engine = await entities.CustomerEngine.get(build.customer_engine_id);
  if (engine?.id !== build.customer_engine_id || engine.customer_id !== build.customer_id || job.customer_id !== engine.customer_id) {
    throw new Error("The engine and job belong to different customers.");
  }
  if (job.customer_engine_id && job.customer_engine_id !== engine.id) {
    throw new Error("The job is already linked to another engine.");
  }
  if (job.estimate_id) {
    const estimate = await entities.Estimate.get(job.estimate_id);
    if (!estimate || (estimate.customer_engine_id && estimate.customer_engine_id !== engine.id)) {
      throw new Error("The estimate's engine needs review.");
    }
  }
  const conflicts = rows(await entities.Job.filter({ customer_engine_id: engine.id })).filter(other => open(other) && other.id !== job.id);
  if (conflicts.length) throw new Error("The engine is already linked to another open job.");
  const latest = await entities.Job.get(job.id);
  if (!latest || !open(latest) || latest.build_id !== build.id || latest.customer_id !== engine.customer_id ||
      latest.estimate_id !== job.estimate_id || (latest.customer_engine_id && latest.customer_engine_id !== engine.id)) {
    throw new Error("The job link changed. Reopen the job before retrying.");
  }
  const platform_id = engine.platform_id || build.platform_id || latest.platform_id || "";
  if (latest.customer_engine_id === engine.id && latest.platform_id === platform_id) return latest.id;
  await entities.Job.update(latest.id, { customer_engine_id: engine.id, platform_id });
  return latest.id;
}
