// Inert design prototype. Do not import this into the app until native
// content updates are revoked/migrated and the server endpoint is isolated.
import { buildSharedDocumentWrite, canAutosaveDocument } from '../../../src/lib/sharedDocumentDraft.js';
const LIFE_MS = 30_000;
const REQUEST_MS = 40_000;
const sessionPattern = /^[a-f0-9-]{36}$/i;

export const publicPresence = (lease, now) => lease && ({
  editor: lease.displayName,
  lastActivity: lease.lastActivity,
  stale: now - lease.heartbeat > LIFE_MS,
  takeoverPending: !!lease.request && now - lease.request.requestedAt <= REQUEST_MS,
});

export function planEstimateLease({ row, actor, session, action, now, nonce, expectedActivity, before, current }) {
  // actor is a server-derived verified identity, never a request-body value.
  if (actor?.role !== 'admin' || !actor.id) return { status: 'forbidden' };
  if (!sessionPattern.test(session || '') || !Number.isSafeInteger(now) || !nonce) return { status: 'invalid' };
  if (!canAutosaveDocument(row, row?.id)) return { status: 'not_editable' };
  const lease = row.staff_edit_lease || null;
  const presence = publicPresence(lease, now);
  const owner = lease?.holder === actor.id && lease.session === session;
  const liveRequest = lease?.request && now - lease.request.requestedAt <= REQUEST_MS ? lease.request : null;
  const displayName = actor.full_name || actor.email || 'Authorized staff member';
  const claim = (who) => ({
    holder: who.holder, session: who.session, displayName: who.displayName,
    heartbeat: now, lastActivity: now, nonce, request: null,
  });
  const makeWrite = (next, status, patch = {}, contentQuery = {}) => ({
    status, presence: publicPresence(next, now),
    query: { ...contentQuery, id: row.id, status: 'draft', updated_date: row.updated_date,
      staff_edit_lease: lease === null ? null : { $eq: lease } },
    patch: { ...patch, staff_edit_lease: next },
  });

  if (action === 'observe') return { status: owner ? 'owner' : lease ? 'read_only' : 'free', presence };
  if (action === 'acquire') {
    if (lease) return { status: owner ? 'owner' : 'read_only', presence };
    return makeWrite(claim({ holder: actor.id, session, displayName }), 'acquired');
  }
  if (!lease) return { status: 'reload', presence };
  if (action === 'request_takeover') {
    if (owner) return { status: 'owner', presence };
    if (presence.stale) return { status: 'offline_hold', presence };
    if (liveRequest) return { status: 'takeover_pending', presence };
    return makeWrite({ ...lease, request: { holder: actor.id, displayName, session, requestedAt: now }, nonce }, 'takeover_pending');
  }
  if (action === 'cancel_takeover') {
    if (!liveRequest || liveRequest.holder !== actor.id || liveRequest.session !== session) return { status: 'read_only', presence };
    return makeWrite({ ...lease, request: null, nonce }, 'cancelled');
  }
  if (!owner) return { status: 'read_only', presence };
  if (presence.stale) {
    // A resumed, verified holder may reassert their own session before
    // attempting any content changes. A stranger cannot take over by expiry.
    if (action !== 'resume') return { status: 'lease_expired', presence };
    return makeWrite({ ...lease, heartbeat: now, nonce, request: liveRequest }, 'resumed');
  }
  if (action === 'heartbeat') return makeWrite({ ...lease, heartbeat: now, nonce, request: liveRequest }, liveRequest ? 'flush_requested' : 'owner');
  if (!['save', 'handoff', 'release'].includes(action)) return { status: 'invalid', presence };

  // expectedActivity is the exact acknowledged CAS nonce recorded when the
  // owner prepared the last snapshot. Heartbeat changes can be read/retried,
  // but the new request must revalidate the local snapshot and server content.
  if (expectedActivity !== lease.nonce) return { status: 'stale_snapshot', presence };
  if (action === 'handoff' && !liveRequest) return { status: 'request_expired', presence };
  if (action === 'release' && liveRequest) return { status: 'flush_requested', presence };
  // before/current are server-validated work snapshots in the future gateway.
  // No pending item editor, out-of-band side effect, or unsupported field
  // can be represented as safe confirmation.
  if (!before || !current || before.id !== row.id || current.id !== row.id) return { status: 'save_required', presence };
  const { updated_date: _before, staff_edit_lease: _prior, ...baseline } = before;
  const { updated_date: _current, staff_edit_lease: _currentLease, ...next } = current;
  const unchanged = JSON.stringify(baseline) === JSON.stringify(next);
  const candidate = unchanged ? null : buildSharedDocumentWrite({
    kind: 'estimate', id: row.id,
    baseline: { ...baseline, updated_date: row.updated_date },
    current: { ...next, updated_date: row.updated_date }, revision: row.updated_date,
  });
  if (!unchanged && !candidate) return { status: 'save_required', presence };
  if (action === 'handoff' || action === 'release') {
    // Confirm the owner's complete relevant baseline even when nothing is
    // dirty; an off-band revision must be reviewed before eviction.
    // Assumes a server-issued semantic content hash of the entire eligible
    // editor record. It explicitly excludes updated_date and lease metadata.
    if (!row.staff_content_revision || before.staff_content_revision !== row.staff_content_revision) return { status: 'stale_snapshot', presence };
  }
  const nextLease = action === 'handoff' ? claim(liveRequest)
    : action === 'release' ? null : { ...lease, heartbeat: now, lastActivity: now, nonce, request: liveRequest };
  return makeWrite(nextLease, action === 'handoff' ? 'handed_off' : action === 'release' ? 'released' : 'saved',
    candidate?.patch, { ...candidate?.query, staff_content_revision: row.staff_content_revision });
}

// The real endpoint would call this with a privileged entity adapter after
// receiving verified staff identity, then re-read the owned document on 409.
export async function commitEstimateLease(entity, plan) {
  if (!plan.query || !plan.patch) return plan;
  const result = await entity.updateMany(plan.query, { $set: plan.patch });
  return result?.updated === 1 ? { status: plan.status, presence: plan.presence } : { status: 'changed_retry' };
}
