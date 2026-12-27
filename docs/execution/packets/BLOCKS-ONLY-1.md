# BLOCKS-ONLY-1 — RULE ZERO: general blocks only, and a test that refuses a new hand-made page

Status: BUILT
CI tier: pending full (held: no full run before PR 381 has its machines; the orchestrator reviews first)
Branch `packet/BLOCKS-ONLY-1` from main 9eba30306. No product code, migration, permission or dependency.

## Why
The rule was in no file a builder reads: not in `AGENTS.md`, a skill or the plan. Briefs asked for finished pages in "the smallest version". So 18 optional pages, and 9 that come by themselves, were written by hand behind a block that only switches them on.

## What it does
1. `AGENTS.md` begins with RULE ZERO; `CLAUDE.md`, the plan and three skills point to it. A reviewer answers a breach with REVISE.
2. `test/architecture/general-blocks.test.ts` counts from the web sources the page headings and the addresses that are read. A new one is red. A page that is gone must leave the list. Engines may hold no page markup.
3. `general-blocks.baseline.json` lists the old pages by name with the packet that replaces each. It joins the Critical set, so a change of it is reviewed.
4. Shown on open branches: it finds "My result" and the link change (batches 280 and 281, accepted before the rule, listed as debt) and refuses the pages of INTERCO-REPORT-1, INTERCO-STOCK-1 and INTERCO-BILL-1. The two addresses of LEDGER-FILE-1 are listed: downloads of pages that exist, no page.

## What it cannot see
A page without a heading and without a new address; an engine wired to one block in private outside `engines.manifest.json`. Those stay with the reviewer. Names under `addresses` were taken as they stand, not each judged.

## Deleted for it (doctrine is delete-to-add)
`AGENTS.md` §10, the history in its head and in §2. `ARCHIVE.md` files keep the older text. The rule is longer than what left; the owner ordered it.
