# UX-EMPTY-WORDING (lane U, UI/UX; not Critical)

- **Status:** READY (lane lead accepted). **Tip:** see `git log -1` on `packet/UX-EMPTY-WORDING`.
- **Blocks (most general form):** Empty unfiltered lists offer New when the create form and current policy allow it. Empty filtered lists link to all records. Row lists can include archived records. Page diagnostics show a support reference, declared money labels preserve their currency, and tile rows fill their width.
- **Businesses served:** distribution (purchase-order and valuation lists), fabrication (work-order lists, empty job board), rental + repair and handyman (empty first-use lists, unknown-link page) — all from the same shared blocks, no module named.
- **Stays narrow:** catalog codes, placements and consequence unchanged (ADR-0048); the compat projection `renderSurfaceDataComponent` has no creation context so its empty panel stays text-only; eyebrow is "Something went wrong" for every page-level fault (UNKNOWN_SURFACE says "Page not found" as its heading, so the eyebrow is not repeated); with no workspace bar the shell brand shows no name rather than "2rain".
- **Rule change:** none to the UX grammar; shell brand no longer falls back to a hard-coded "2rain" (one line: an error page has no company in scope).
- **Shots:** lane-U `ux/ci-after-empty2` (run 46259949791): plain error page with a Reference line, empty PO list offers "New purchase order", Inventory value keeps Show archived and has no New, Warehouse tiles fill the row.
- **Owed before first tenant:** with two active Record surfaces for one entity, the own-list shortcut follows the first Record's owner, so New could appear on a worklist (Codex check3; no such type ships today; placement only, create eligibility still previewed).
- Fix round: review findings 1-7 addressed. Both New links use the existing operation eligibility preview. A search-only surface with no declared full list offers another search.
- Targeted check (Fable, UX-EMPTY-WORDING-check.result.txt): finding 5 was only half fixed. The currency suffix now accepts only stored currency codes (CAD/USD/EUR), so money fields like `charge_per_cup` and `fee_all` keep their words.
- SPEED-1 fix: the "own list" check behind New now asks the record workspace owner first (that Record surface is bound for row links anyway); the all-Lists scan runs only when the owner does not settle it. Same answer for every List in the app, no ceiling raised.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46452883779
Full CI passed on `e7bb6b703` after merging main through `e0dba71ec` (PRs #166 and #171). The merge kept both new unit-test registrations and uses the shared HTTP socket shutdown helper for the table-behavior fixture. TypeScript, lint, and all 13 expected-red live-target checks passed locally. The packet adds no migrations or reader rungs.

Catalog and table-behavior browser runs hit fixture shutdown timeouts. The Catalog, table-behavior, and Location fixtures now close their HTTP sockets with the shared helper. All three passed in the 93-test browser job. [Browser job](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46425034449/job/141870030950)

The saved Location view case passed in 1.9 minutes. The three cases in its spec took 6.0 minutes combined, matching the pre-G13 run. The earlier queue timeout did not recur. [Playwright job](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46393866772/job/141763229926) · [Pre-G13 Playwright job](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46350024022/job/141621281007)

PR: #163 https://github.com/rainerp-com/2rain-greenfield/pull/163
