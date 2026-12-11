# Turn 14 data review

The portal is restricted to Turn 14’s sandbox. An admin can check brand pages under Inventory → Test Data Feeds. Manual checks show actual request counts and make no product changes. Workflows stage successful results in an admin-only review entity, keyed to the feed run. Live inventory, cost, MAP, website prices, and ordering are not connected to those results.

## Cadence for Mark to review (Eastern time)

- 3:15 AM: selected/linked brand item pages, then daily pricing pages.
- 3:30 AM: one full inventory pull for selected/linked brands, across warehouse locations.
- 3:05 PM: catalog delta using a one-day lookback.
- 9:30 AM, 3:30 PM, 9:30 PM: inventory delta using an eight-hour lookback, with overlap between pulls. The global delta responses are filtered to confirmed linked IDs locally.

Brand and supplier item IDs are taken from confirmed mappings. Supplier and manufacturer part numbers remain distinct. Missing records do not mean zero inventory. A first non-200, invalid feed, or budget overrun stops that run; no retries or per-item fallback. A staged snapshot is reviewable only when the parent feed run succeeds. Automated schedules remain paused for review, and no order or quote endpoints are invoked. Local test: node --experimental-strip-types --test tests/turn14-paginated-sync.test.mjs.
