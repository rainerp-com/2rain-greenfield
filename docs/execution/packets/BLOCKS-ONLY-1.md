# BLOCKS-ONLY-1 — RULE ZERO: general blocks only, and a test that refuses a new hand-made page

Status: BUILT
CI tier: pending full (held: no full run before PR 381 has its machines; the orchestrator reviews first)
Branch `packet/BLOCKS-ONLY-1` with `packet/BATCH-281` 78441c555 merged: it rides on that batch, with no run of its own. No product code, migration, permission or dependency. It changes the Critical paths, so the batch counts as Critical.
Review 1 (REVISE at c462b8d96, origin/claude/review-BLOCKS-ONLY-1): cures 1 to 4 done, below. Review 2 (REVISE at 79835e2e0, 6fee01518): two sentences, taken in the orchestrator's wording: the limits of plan 10.4 for sandbox code, and that what WE ship draws no screen with it. The owner answered the open question on 27 December: a company's own code may draw a screen that shows data with links to records and can change nothing (CODE-SCREEN-1). Also cured: a title is compared without the code behind it, a variable is listed as `file#*`, and what is new and general stands under `general`. "On by default" is worded as "can be used on all of them from the start; a company's screens change only when it adds it".

## Why
The rule was in no file a builder reads: not in `AGENTS.md`, a skill or the plan. Briefs asked for finished pages in "the smallest version". So 18 optional pages, and 9 that come by themselves, were written by hand behind a block that only switches them on.

## What it does
1. `AGENTS.md` begins with RULE ZERO and ranks it above the plan; `CLAUDE.md`, the plan and three skills point to it. It says that code in a company's sandbox is allowed, that our ready-made modules use the same blocks, engines and sandbox as every company (owner, 27 December), and what is not meant.
2. `test/architecture/general-blocks.test.ts` reads the web and api sources and compares both ways with its list: the words of every page heading, every address read, every change kind and every part of the monthly books. New is red; gone has to leave the list, so a swap is seen too. No package may hold page markup.
3. `general-blocks.baseline.json` names the 30 addresses of hand-made pages with what replaces each. It joins the Critical set.
4. Honest ways through: a refusal by `messageBody`; a new general component by a line under `general` that names its test on a made-up record type (a heading) or the component that reads it (an address); a change kind by a line that says which block it is.
5. Planted examples for each way to add a page by hand, for a swap and for a page that is gone.

## What it cannot see
A panel, a list, a button or a branch inside an old page (43 panels are counted in HAND-MADE-SCREENS.md; RECORD-PARTS-1 replaces them); an engine wired to one block outside `engines.manifest.json`. Those stay with the reviewer. The headings and addresses of today were taken as they stand, not each judged.

## For the joins after it
A branch that adds or removes a heading, an address or a change kind changes the list in the same commit. SCREENS-UPGRADE-1 and LEDGER-FILE-1 add their addresses when they land. Debt of 277 to 281: My result, Change what a record is linked to, What the pick list is made of, Use these dates.

## Deleted for it (doctrine is delete-to-add)
`AGENTS.md` §10, the history in its head and in §2. `ARCHIVE.md` files keep the older text. The rule is longer than what left; the owner ordered it.
