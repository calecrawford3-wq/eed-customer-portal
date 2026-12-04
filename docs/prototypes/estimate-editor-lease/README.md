# Estimate editor lease, design prototype only

This directory is not imported by the portal. It does not introduce a schema,
Gateway-shaped implementation is also inert here; no Base44 function entrypoint is registered.
change permissions, deploy a function or modify customer records. Run:

    node --test docs/prototypes/estimate-editor-lease/*.test.mjs

## Server contract

Apply to existing draft Estimates only. Determine eligibility from freshly
read server data, not request-body claims. The first feature must not touch
issued, sent, approved, archived, linked/converted, guest-accessible, or
paid/credit-bearing estimates. Do not enable takeover on invoices until their
payment and credit paths have been migrated and separately tested.

1. An authenticated backend resolves the verified account ID, display name, admin
   role and active staff status (including the existing staff access gate and
   terminated/ambiguous identity checks). It derives server time and a fresh
   operation nonce. The browser supplies only its independent session identifier
   and keeps it private to the tab/session. Generate a new identifier on each
   editor instance and authenticate its continuation; a duplicated tab must not
   automatically inherit it. Do not expose session, nonce or actor IDs as public
   presence. Other authorized staff see who is editing and the timestamp of the
   last acknowledged content activity, separate from heartbeat.
2. Read the authoritative row. The coordinator produces a write using one exact
   row ID, the original updated_date, original lease including its unique nonce,
   and (on changed content) the prior content fields. Apply with one
   server-side conditional update-many call and exactly one updated row as
   acknowledgement; zero means reload, do not blindly retry. Store lease and
   native draft content on the same row to avoid cross-entity races. Verify trial
   against the actual Base44 SDK and non-production identities before rollout.
3. A takeover request does not transfer ownership. Present read-only preview
   (no side-effecting components mounted) or Go back while waiting. On the
   current editor's heartbeat, freeze new edits, await current content saves,
   and ask the editor state for the latest complete snapshot. An unapplied
   item editor or concurrent native lifecycle action requires resolution; do
   not acknowledge progress you have not saved. Send both the original server
   snapshot and the final snapshot. The coordinator validates the underlying
   document and only atomically transfers the lease and permitted content after
   a matching conditional write. Require the old editor's own verified session
   to close. Navigate its previous internal route with a notice only after the
   server confirms the handoff; have an Estimates-list fallback. Requestor
   fetches fresh data before controls unlock.
4. Expiry marks the holder offline and blocks stale writes, not an automatic
   takeover. Keep local recovery on the original device if offline; explicitly
   tell the requestor no handoff was confirmed. A current holder that reconnects
   can resume its own session, review any concurrent data, and then flush;
   speculative timeouts do not assert all unsaved edits reached the server.
   Stale sessions whose clients are permanently gone require an explicit and
   separately authorized recovery procedure rather than an invisible overwrite.

## Production enforcement still required

Native app-admin Estimate updates are currently allowed. A visible presence
widget without eliminating those write paths would be advisory and must not be
shipped as a lock. Route native Estimate content changes through a verified
lease-aware backend endpoint and prevent clients from writing lease metadata.
Reconcile permissions on the native entity after migrating direct admin writes;
do not change the live entity rule before the endpoint and all replacement
paths have passed permission and workflow tests. Inventory:

- EstimateDetail direct form Save and the shared autosave hook; also status,
  approval/build conversion, public snapshot/share/message, agreement updates
  and backend calls started by those flows. Check ownership before a transition
  begins and keep it held until all effects are resolved. In particular approval
  redeems credit before the existing unconditional Save, and Send can emit an
  actual message.
- EstimateApprovalActions, Approvals, Estimates list actions (status, delete,
  archive, conversion), Payments (payment edits), IntakeLinkDialog,
  IntakeEngineDialog, EngineCheckInModal and CustomerEnginesTab (association
  changes). For unrelated authorized semantic operations migrate to dedicated
  service-role actions; they must preserve or explicitly invalidate the edit
  lease through a matching same-row condition and must not silently overwrite
  draft content.
- Audit all backend service-role Estimate updates, notably publication,
  public approval, payment, guest links and conversion. Preserve their existing
  authorization/status conditions. They must invalidate an in-flight draft save
  if eligibility or semantic content changed. Remove private lease metadata from
  any service-role responses to nonstaff.
- Same-row heartbeats advance native updated_date. Current shared autosave reads
  and writes with that timestamp, so the estimate client must move onto the new
  gateway in the same release. Compare a complete authoritative semantic
  baseline excluding lease/update metadata; never silently rebase a stale
  editor change on an unrelated writer. Keep original server snapshot
  separate from normalized UI defaults. Do not funnel invoice editing through
  the estimate gateway.
- Conservative conflict policy: confirmed stale, unknown network result or
  unsupported fields hold the current editor and retain recovery. Do not dismiss
  on an optimistic HTTP result. Validate one confirmed winner in an isolated app
  with two authorized accounts, a same-account second tab, an unauthorized user,
  expired requests, disconnect during a final save, and an issue/send race
  before production.

The tests in this directory exercise the coordinator, gateway and a fake atomic
entity only; they are not integration or permission proofs on a live Base44 app.
