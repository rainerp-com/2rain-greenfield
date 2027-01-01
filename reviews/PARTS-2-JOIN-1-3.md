Verdict: ACCEPT
f0ef18194ecbe50c212da390a62000554931d1e5

Source repairs since ba10789351ffce7a75e0a1b8032bc8a857e5cf5f. Git only. This acceptance covers the four repairs. The database snapshot in this commit predates the changed 0515 and still needs regeneration and a read before joining.

## Repairs

The return stores the start of the tracking period beside the number. Both review and write compare it at microsecond precision. A changed period refuses a stale draft, including a same-day restart. A recorded return uses the original movement on replay. The added case leaves a one-piece batch draft waiting through a switch to serial numbers and checks both a new review and a prior approval.

An absent optional item stays blank in the report expression. A real item with no tracking still gives its own answer. List links, linked filters, child search, merged search, figures and latest labels now match the source company when both sides have one. The shared item reader is used for the label. The added probes cover identical IDs, linked filters, counts and a missing item.

The obsolete 0515 writer exceptions are gone. The 3,486 migration controls reconcile to 3,368 classified and 118 named. All 10,462 targets in 885 manifests matched once, with the named test paths present. All 914 database groups are listed, and ten unit files use the fallback. This is a static count. I have run no tests.

## For the owner

Keep the earlier list of functions, tables and rights. The stock_back_numbers table now remembers followed_since. The module role's stock_back_number_set takes that time and stock_back_numbers returns it. No new function name, table, login, role or right. A return whose tracking changed has to be prepared again. This prevents a batch label from being taken for a serial number.
