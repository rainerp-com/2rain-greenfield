# UX-EMPTY-WORDING (lane U, UI/UX; not Critical)

- **Status:** BUILT (CI full run owed below). **Tip:** see `git log -1` on `packet/UX-EMPTY-WORDING`.
- **Blocks (most general form):** Empty unfiltered lists offer New when the create form and current policy allow it. Empty filtered lists link to all records. Row lists can include archived records. Page diagnostics show a support reference, declared money labels preserve their currency, and tile rows fill their width.
- **Businesses served:** distribution (purchase-order and valuation lists), fabrication (work-order lists, empty job board), rental + repair and handyman (empty first-use lists, unknown-link page) — all from the same shared blocks, no module named.
- **Stays narrow:** catalog codes, placements and consequence unchanged (ADR-0048); the compat projection `renderSurfaceDataComponent` has no creation context so its empty panel stays text-only; eyebrow is "Something went wrong" for every page-level fault (UNKNOWN_SURFACE says "Page not found" as its heading, so the eyebrow is not repeated); with no workspace bar the shell brand shows no name rather than "2rain".
- **Rule change:** none to the UX grammar; shell brand no longer falls back to a hard-coded "2rain" (one line: an error page has no company in scope).
- **Owed:** lead's before/after screenshots (1440 and 390); CI full run on this branch (`ci.yml tier=full`); browser specs changed without a local browser run (see final report).
- Fix round: review findings 1-7 addressed. Both New links use the existing operation eligibility preview. A search-only surface with no declared full list offers another search.
- Targeted check (Fable, UX-EMPTY-WORDING-check.result.txt): finding 5 was only half fixed. The currency suffix now accepts only stored currency codes (CAD/USD/EUR), so money fields like `charge_per_cup` and `fee_all` keep their words.
- SPEED-1 fix: the "own list" check behind New now asks the record workspace owner first (that Record surface is bound for row links anyway); the all-Lists scan runs only when the owner does not settle it. Same answer for every List in the app, no ceiling raised.
