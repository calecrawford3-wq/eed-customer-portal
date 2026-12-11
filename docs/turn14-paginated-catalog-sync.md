# Turn 14 sandbox catalog data

In Inventory → Test Data Feeds, select linked brands, or enter specific Turn 14 brand IDs. Test Catalog, Pricing, and Inventory separately. Tests use the sandbox, report requests per endpoint (including OAuth when needed), and do not write product data. Brands are resolved from the existing confirmed Item ID mapping; mismatched or missing mappings are reported, not guessed. The broad catalog filter requires a Boolean powersports_indicator of true. Item deltas keep days=1 on every page; inventory deltas keep minutes=60 on every page. Deltas are not scheduled.

Each feed stops on the first non-200 or a request/page limit. No automatic retry and no per-SKU fallback. Missing inventory or price entries are not treated as zero. Requests for an explicitly opened individual item or purchase-order review are separate from scheduled feeds. No quoting or ordering changes.

Keep the schedules paused until a real sandbox data run is checked and the vendor has reviewed the intended cadence. The proposed daily checks run after 1 AM Eastern. Do not open production access or enable sandbox responses to modify supplier data on the public storefront. Local test: node --experimental-strip-types --test tests/turn14-paginated-sync.test.mjs.
