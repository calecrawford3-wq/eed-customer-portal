# Turn 14 data review

The portal is restricted to Turn 14’s sandbox. An admin can check brand pages under Inventory → Test Data Feeds. Manual checks show actual request counts and make no product changes. Workflows stage successful results in an admin-only review entity, keyed to the feed run. Live inventory, cost, MAP, website prices, and ordering are not connected to those results.

## Cadence for Mark to review (Eastern time)

- 3:15 AM: selected/linked brand item pages, then daily pricing pages.
- 3:30 AM: one full inventory pull for selected/linked brands, across warehouse locations.
- 3:05 PM: catalog delta using a one-day lookback.
- At :05 and :35: inventory delta with a 60-minute lookback, so consecutive pulls overlap by 30 minutes. The global delta responses are filtered to confirmed linked IDs locally. The 480-minute sandbox window was too broad and stopped after page 1.

Brand and supplier item IDs are taken from confirmed mappings. Supplier and manufacturer part numbers remain distinct. Missing records do not mean zero inventory. A first non-200, invalid feed, or budget overrun stops that run; no retries or per-item fallback. A staged snapshot is reviewable only when the parent feed run succeeds. Automated schedules remain paused for review, and no order or quote endpoints are invoked. Local test: node --experimental-strip-types --test tests/turn14-paginated-sync.test.mjs.

## Verified sandbox runs (December 11, 2026)

| Feed | Page calls | Supplier rows read | Linked records staged |
| --- | ---: | ---: | ---: |
| Items by brand | 7 | 4,637 | 6 |
| Pricing by brand | 7 | 4,637 | 6 |
| Inventory by brand | 7 | 4,637 | 6 |
| Items delta (1 day) | 23 | 22,683 | 1 |
| Inventory delta (60 min) | 1 | 211 | 0 |

Zero individual item calls. Three separate OAuth token calls were recorded across the five successful runs. Zero inventory matches on the delta means none of our six linked records occurred in that response; it does not mean zero stock. Live products were not updated. Full-feed workflow tests were manually invoked; unattended schedules have not been activated. Review the catalog-wide item delta traffic with Mark: the selected-brand full feed was smaller in this sample.
