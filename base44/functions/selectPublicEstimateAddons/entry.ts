import { publicCapability } from '../../shared/publicCapability.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { estimateTotals, canRepriceEstimate, recomputeDeposit } from '../../shared/estimatePricing.js';
import { publicEstimateVisible, estimateActionOpen, estimateActionMatch } from '../../shared/estimatePublicGuard.js';
import { portalRevision } from '../../shared/portalDocument.ts';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const { publicAccessToken, selectedUids, revision } = await req.json() as {
      publicAccessToken: string;
      selectedUids: string[];
      revision?: string;
    };

    if (!publicCapability(publicAccessToken)) {
      return Response.json({ error: 'publicAccessToken is required' }, { status: 400 });
    }
    if (!Array.isArray(selectedUids) || selectedUids.some(uid => typeof uid !== 'string')) {
      return Response.json({ error: 'selectedUids must be an array' }, { status: 400 });
    }

    const estimates = await base44.asServiceRole.entities.Estimate.filter({ public_access_token: publicAccessToken });
    if (!estimates || estimates.length === 0) {
      return Response.json({ error: 'Estimate not found' }, { status: 404 });
    }
    const est = estimates[0];

    if (!publicEstimateVisible(est)) return Response.json({ error: 'Estimate unavailable' }, { status: 404 });
    if (!estimateActionOpen(est)) return Response.json({ error: 'This estimate is no longer open for changes. Please contact the shop.' }, { status: 409 });
    if (revision && revision !== await portalRevision(est, 'estimate')) return Response.json({ error: 'Estimate changed. Reload and review the latest charges.' }, { status: 409 });
    if (est.invoice_id || est.deposit_paid || Number(est.amount_paid) > 0) return Response.json({ error: 'Contact the shop to change an estimate with an invoice or payment.' }, { status: 409 });
    const toggleable = (est.addons || []).filter(a => !a.selection_state || ['optional','customer_selected'].includes(a.selection_state));
    if (selectedUids.some(uid => !toggleable.some(a => a.uid === uid))) return Response.json({ error: 'Invalid optional item' }, { status: 400 });
    const previous = toggleable.filter(a => a.selection_state === 'customer_selected').map(a => a.uid);
    if (previous.length === new Set(selectedUids).size && previous.every(uid => selectedUids.includes(uid))) return Response.json({ success: true });
    if (!canRepriceEstimate(est)) return Response.json({ error: 'The shop needs to review the pricing on this estimate before options can be changed.' }, { status: 409 });

    const now = new Date().toISOString();
    const addons = (est.addons || []).map((a: any) => {
      // Only "optional" addons are customer-toggleable. "preselected" stays as-is.
      if (!toggleable.includes(a)) return a;
      if (selectedUids.includes(a.uid)) {
        return { ...a, selection_state: 'customer_selected', selected_by_customer_at: now };
      }
      // deselect anything the customer previously selected but no longer wants
      if (a.selection_state === 'customer_selected') {
        return { ...a, selection_state: 'optional', selected_by_customer_at: null };
      }
      return a;
    });

    const totals = estimateTotals({ ...est, addons });
    const total = totals.total;
    const deposit_amount = recomputeDeposit(est, total);
    const amount_due = Math.max(0, Math.round((total - (Number(est.applied_credits) || 0) - (Number(est.amount_paid) || 0)) * 100) / 100);
    const result = await base44.asServiceRole.entities.Estimate.updateMany(estimateActionMatch(est), {
      $set: { addons, ...totals, deposit_amount, amount_due },
    });
    if (result?.updated !== 1) return Response.json({ error: 'Estimate changed. Reload it before updating options.' }, { status: 409 });

    // Notify admin
    const chosenLabels = addons.filter((a: any) => a.selection_state === 'customer_selected').map((a: any) => a.name);
    try {
      if (chosenLabels.length > 0) {
        await base44.asServiceRole.functions.invoke('sendAdminNotification', {
          title: 'Customer Selected Addons',
          message: `Customer selected ${chosenLabels.join(', ')} on estimate ${est.estimate_number}. New total: $${total.toFixed(2)}`,
          type: 'estimate_accepted',
          link_url: `/EstimateDetail?id=${est.id}`,
        });
      }
    } catch (e) {
      console.error('Notification failed:', e.message);
    }

    // Re-sync snapshot to public app so the viewer reflects the new total
    try {
      await base44.asServiceRole.functions.invoke('syncEstimateSnapshot', {
        estimateId: est.id,
        publicAccessToken,
      });
    } catch (e) {
      console.warn('Addon snapshot sync failed:', e.message);
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error('Error selecting public estimate addons:', error);
    return Response.json({ error: 'Unable to update estimate options' }, { status: 500 });
  }
}
