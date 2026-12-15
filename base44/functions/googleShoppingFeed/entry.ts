import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {websiteStoreSettings} from '../../shared/websiteCartPricing.ts';
import {reviewedSupplierStock, readReviewedSupplierStock} from '../../shared/websiteSupplierCheckoutLive.ts';
import {candidateIds, shoppingXml} from './feed.ts';

export default async function(req: Request): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
  try {
    const svc = createClientFromRequest(req).asServiceRole;
    const [found, settings, stock] = await Promise.all([
      svc.entities.Part.filter({ id: {$in: candidateIds}}, 'id', candidateIds.length),
      websiteStoreSettings(svc), readReviewedSupplierStock(svc),
    ]);
    const rows = Array.isArray(found) ? found : found?.items;
    if (!Array.isArray(rows) || !stock) throw Error('Catalog unavailable');
    const xml = shoppingXml(rows, part => settings.checkoutEnabled && Number(part.quantity_on_hand || 0) === 0 && reviewedSupplierStock(part, stock));
    return new Response(req.method === 'HEAD' ? null : xml, {headers:{
      'Content-Type':'application/xml; charset=utf-8', 'Cache-Control':'public, max-age=300',
      'X-Robots-Tag':'noindex', 'Content-Disposition':'inline; filename="elite-google-shopping-us.xml"',
    }});
  } catch {
    return new Response('Product feed temporarily unavailable', {status:503,headers:{'Cache-Control':'no-store'}});
  }
}
