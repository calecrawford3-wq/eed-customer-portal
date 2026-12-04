// Production-shaped, but deliberately not installed as a Base44 function.
// Requires a lease schema and exclusive native-write migration before enabling.
import { commitEstimateLease, planEstimateLease } from './coordinator.mjs';
const accepted = new Set(['observe','acquire','request_takeover','cancel_takeover','heartbeat','resume','save','handoff','release']);
const replies = {
  forbidden: 403, invalid: 400, not_editable: 409, changed_retry: 409,
  stale_snapshot: 409, read_only: 423, offline_hold: 423, lease_expired: 423,
  request_expired: 409, save_required: 409, reload: 409, takeover_pending: 202,
};
const response = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const rows = result => Array.isArray(result) ? result : (result?.items || []);
const normalized = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

export function makeEstimateLeaseGateway({ authenticatedClient, enabled = () => false,
  clock = () => Date.now(), nonce = () => globalThis.crypto.randomUUID() }) {
  return async function gateway(request) {
    if (!enabled()) return response({ status: 'unavailable' }, 404);
    if (request.method !== 'POST') return response({ status: 'invalid' }, 405);
    try {
      const api = await authenticatedClient(request);
      const user = await api.auth.me().catch(() => null);
      if (!user?.id || user.role !== 'admin' || !normalized(user.email)) return response({ status: 'forbidden' }, 403);
      const email = normalized(user.email);
      const sr = api.asServiceRole.entities;
      const [company, personal] = await Promise.all([sr.HRWorker.filter({ email }), sr.HRWorker.filter({ personal_email: email })]);
      const companyRows = rows(company), personalRows = rows(personal);
      if (companyRows.length > 1 || personalRows.length > 1
        || [...companyRows,...personalRows].some(worker => worker.status === 'terminated')) return response({ status: 'forbidden' },403);
      // Match normal direct document permissions for admins. A staff
      // contractor or customer can't claim admin via the payload.
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > 1024 * 1024) return response({ status: 'invalid' }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return response({ status: 'invalid' }, 400); }
      if (!accepted.has(body?.action) || typeof body?.estimateId !== 'string'
        || !/^[a-f0-9]{24}$/i.test(body.estimateId)) return response({ status: 'invalid' }, 400);
      const entity = sr.Estimate;
      const matches = rows(await entity.filter({ id: body.estimateId }, { limit: 1 }));
      const row = matches[0];
      if (!row || row.id !== body.estimateId) return response({ status: 'not_found' }, 404);
      const actor = { id:user.id, role:user.role, email, activeStaff:true, full_name:user.full_name };
      const plan = planEstimateLease({
        row, actor, session: body.session, action: body.action, before:body.before,
        current:body.current, expectedActivity:body.expectedActivity, now:clock(), nonce:nonce(),
      });
      const result = await commitEstimateLease(entity,plan);
      const reply = { status:result.status, presence:result.presence };
      // Only the actual owner can get back an activity nonce and original
      // raw authoritative baseline. Re-read so no other editor is trusted.
      if (['acquired','owner','resumed','saved','flush_requested'].includes(result.status)) {
        const latest = rows(await entity.filter({ id: body.estimateId }, { limit: 1 }))[0];
        if (!latest || latest.staff_edit_lease?.holder !== actor.id || latest.staff_edit_lease.session !== body.session)
          return response({ status:'changed_retry' },409);
        reply.activity = latest.staff_edit_lease.nonce;
        const { staff_edit_lease, ...baseline } = latest;
        reply.baseline = baseline;
      }
      return response(reply, replies[result.status] || 200);
    } catch {
      // Unknown commit result is not a confirmation or permission to evict.
      return response({ status:'unconfirmed' }, 503);
    }
  };
}
