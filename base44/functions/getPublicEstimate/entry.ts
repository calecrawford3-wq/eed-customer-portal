import { guestEstimateLineItems, guestLaborItems, guestMachiningItems } from '../../shared/guestFields.ts';
import { portalAmounts, portalRevision, portalExpired } from '../../shared/portalDocument.ts';
import { publicEstimateVisible, estimateActionOpen } from '../../shared/estimatePublicGuard.js';
import { publicCapability } from '../../shared/publicCapability.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { publicAccessToken } = await req.json();

    if (!publicCapability(publicAccessToken)) {
      return Response.json({ error: 'publicAccessToken is required' }, { status: 400 });
    }

    // Fetch estimate by public access token (service role—no user auth needed)
    const estimates = await base44.asServiceRole.entities.Estimate.filter({ public_access_token: publicAccessToken });
    
    if (!estimates || estimates.length === 0 || !publicEstimateVisible(estimates[0])) {
      return Response.json({ error: 'Estimate not found' }, { status: 404 });
    }

    const est = estimates[0];
    
    // Fetch customer data (service role)
    const customer = await base44.asServiceRole.entities.Customer.filter({ id: est.customer_id });
    
    // Fetch app settings (service role)
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: 'global' });

    // Fetch engine info if linked
    let customerEngine = null;
    let platform = null;
    if (est.customer_engine_id) {
      const engines = await base44.asServiceRole.entities.CustomerEngine.filter({ id: est.customer_engine_id, customer_id: est.customer_id });
      customerEngine = engines?.[0] || null;
      if (customerEngine?.platform_id) {
        const platforms = await base44.asServiceRole.entities.EnginePlatform.filter({ id: customerEngine.platform_id });
        platform = platforms?.[0] || null;
      }
    }

    // Return only safe public fields — strip part_numbers/costs from addons (customer-facing)
    const safeAddons = (est.addons || []).map((a: any) => ({
      uid: a.uid,
      name: a.name,
      description: a.description || "",
      category_name: a.category_name || "",
      price: a.price,
      line_items: (a.line_items || []).map((li: any) => ({ item_name: li.item_name, quantity: li.quantity, unit_price: li.unit_price, total: li.total })),
      labor_items: (a.labor_items || []).map((li: any) => ({ name: li.name, description: li.description, price: li.price })),
      machining_items: (a.machining_items || []).map((mi: any) => ({ name: mi.name, description: mi.description, price: mi.price })),
      selection_state: a.selection_state || "optional",
    }));

    // Return only safe public fields
    const safeEstimate = {
      id: est.id,
      estimate_number: est.estimate_number,
      status: est.status,
      canApprove: estimateActionOpen(est),
      expired: portalExpired(est.expiry_date),
      revision: await portalRevision(est, 'estimate'),
      issue_date: est.issue_date,
      expiry_date: est.expiry_date,
      line_items: guestEstimateLineItems(est.line_items),
      labor_items: guestLaborItems(est.labor_items),
      machining_items: guestMachiningItems(est.machining_items),
      addons: safeAddons,
      subtotal: est.subtotal,
      tax_rate: est.tax_rate,
      tax_amount: est.tax_amount,
      discount_amount: Number(est.discount_amount) || 0,
      shipping_cost: Number(est.shipping_cost) || 0,
      total: est.total,
      deposit_required: est.deposit_required,
      deposit_amount: est.deposit_amount,
      deposit_paid: est.deposit_paid,
      amount_paid: est.amount_paid || 0,
      applied_credits: est.applied_credits || 0,
      payment_amounts: portalAmounts(est, 'estimate'),
      initial_findings: (Array.isArray(est.initial_findings) ? est.initial_findings : []).map((f: any) => ({
        title: String(f.title || '').slice(0,250),
        description: String(f.description || '').slice(0,4000),
        photo_urls: (Array.isArray(f.photo_urls) ? f.photo_urls : []).filter((url: any) => typeof url === 'string' && /^https:\/\//.test(url)).slice(0,15),
      })),
      stripe_checkout_url: est.stripe_checkout_url,
      contains_illegal_parts: est.contains_illegal_parts || false,
    };

    // Fetch any pending/signed illegal parts legal document for this estimate
    let legalDocument = null;
    if (est.contains_illegal_parts) {
      try {
        const docs = await base44.asServiceRole.entities.LegalDocument.filter({
          estimate_id: est.id, customer_id: est.customer_id, document_type: 'illegal_parts'
        });
        const activeDoc = (docs || []).find(d => d.status !== 'void') || null;
        if (activeDoc) {
          legalDocument = {
            id: activeDoc.id,
            title: activeDoc.title,
            body: activeDoc.body,
            status: activeDoc.status,
            public_access_token: activeDoc.public_access_token,
            admin_signature: activeDoc.admin_signature,
          };
        }
      } catch (e) {
        console.warn('Could not fetch legal document:', e.message);
      }
    }

    const safeCustomer = customer?.[0] ? {
      id: customer[0].id,
      first_name: customer[0].first_name,
      last_name: customer[0].last_name,
      company_name: customer[0].company_name,
    } : null;

    const safeSettings = settings?.[0] ? {
      company_name: settings[0].company_name,
      company_address: settings[0].company_address,
      company_city: settings[0].company_city,
      company_state: settings[0].company_state,
      company_zip: settings[0].company_zip,
      company_phone: settings[0].company_phone,
      company_email: settings[0].company_email,
      company_website: settings[0].company_website,
      company_logo_url: settings[0].company_logo_url,
      company_logo_light_url: settings[0].company_logo_light_url,
      company_logo_dark_url: settings[0].company_logo_dark_url,
    } : null;

    return Response.json({
      estimate: safeEstimate,
      customer: safeCustomer,
      settings: safeSettings,
      customerEngine: customerEngine ? { eed_id: customerEngine.eed_id } : null,
      platform: platform ? { name: platform.name, manufacturer: platform.manufacturer, year_range_start: platform.year_range_start, year_range_end: platform.year_range_end } : null,
      legal_document: legalDocument,
    });
  } catch (error) {
    console.error('Error fetching estimate:', error);
    return Response.json({ error: 'Unable to load estimate' }, { status: 500 });
  }
});
