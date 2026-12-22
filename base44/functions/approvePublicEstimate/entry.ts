import { publicCapability } from '../../shared/publicCapability.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { publicEstimateVisible, estimateActionOpen, estimateActionMatch } from '../../shared/estimatePublicGuard.js';
import { portalRevision } from '../../shared/portalDocument.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { publicAccessToken, revision } = await req.json();

        if (!publicCapability(publicAccessToken)) {
            return Response.json({ error: 'publicAccessToken is required' }, { status: 400 });
        }

        // Fetch estimate by token (service role—no user auth needed)
        const estimates = await base44.asServiceRole.entities.Estimate.filter({ public_access_token: publicAccessToken });

        if (!estimates || estimates.length === 0) {
            return Response.json({ error: 'Estimate not found' }, { status: 404 });
        }

        const estimate = estimates[0];
        if (/^EST-EAF-\d{4}-\d+$/.test(estimate?.estimate_number || "")) {
            return Response.json({ error: "This is an internal shop estimate. Use the Engine Assistance offer." }, { status: 409 });
        }

        if (!publicEstimateVisible(estimate)) return Response.json({ error: 'Estimate unavailable' }, { status: 404 });
        if (!estimateActionOpen(estimate)) return Response.json({ error: 'This estimate is no longer open for approval. Please contact the shop.' }, { status: 409 });
        if (revision && revision !== await portalRevision(estimate, 'estimate')) return Response.json({ error: 'Estimate changed. Reload and review the latest charges.' }, { status: 409 });
        const updated = await base44.asServiceRole.entities.Estimate.updateMany(estimateActionMatch(estimate), { $set: { status: 'approved' } });
        if (updated?.updated !== 1) return Response.json({ error: 'Estimate changed. Reload it before approving.' }, { status: 409 });
        const updatedEstimate = { ...estimate, status: 'approved' };

        // Notify admin
        try {
            await base44.asServiceRole.functions.invoke("sendAdminNotification", {
                title: "Estimate Accepted",
                message: `Estimate ${estimate.estimate_number || estimate.id} was accepted by the customer via portal.`,
                type: "estimate_accepted",
                link_url: `/EstimateDetail?id=${estimate.id}`,
            });
        } catch (e) {
            console.error("Notification failed:", e.message);
        }

        // Return only safe public fields
        const safeEstimate = {
            id: updatedEstimate.id,
            estimate_number: updatedEstimate.estimate_number,
            status: updatedEstimate.status,
            total: updatedEstimate.total,
        };

        return Response.json({ success: true, estimate: safeEstimate });
    } catch (error) {
        console.error("Error approving public estimate:", error);
        return Response.json({ error: 'Unable to approve estimate' }, { status: 500 });
    }
});
