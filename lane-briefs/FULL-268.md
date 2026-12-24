# FULL-268 — the reds of batch 268's first full run

YOUR ID: FULL-268. Branch: `packet/FULL-268` from `origin/packet/BATCH-268` (3a4d1866c or later). Push after every point. No PR, never main, never force, never push to packet/BATCH-268: the orchestrator merges your branch.

## The rule
For each red FIRST decide, with the diff of the batch (`git diff origin/packet/BATCH-267 HEAD`) and the piece's record: is the product wrong, or does the older test state something this batch changed on purpose? Say which, with the piece and the line, in the commit. An older test is changed only when a record or ruling of this batch says the behaviour changed; it must then prove the new behaviour at least as strictly. No ceiling, baseline or limit is raised to get green. A real fault is cured in the smallest generic way, with a test and an expected-red control.

## The reds (run 51566997513, head 3a4d1866c)
1. Unit, "no word, form or choice changes for customer B: the form’s offers, the assistant’s prompt and schemas, the approver’s text": the prints of `schema`, `targets` and `words` differ; `diff` and `prompt` do not. Compare the texts themselves before and after the batch (print both, diff them). Only the new blocks of this batch may be in the difference. If any existing word, choice or schema of a company WITHOUT them changed, that is a fault. If only new blocks: renew the prints as earlier batches did, and list in the record what is new.
2. Unit, "VISUAL V12 …": `apps/web/src/surface-runtime.ts compare item` is a new hit. Shared code must not compare with the name of a record type: cure the code (decide by a declared role or kind). NOT the baseline. The two "V12 red" cases follow from it.
3. Browser, `customize-inspection.composed-application.spec.ts:247`: archiving no longer shows `[data-diagnostic-code="OPERATION_ARCHIVE_HAS_DEPENDENTS"]`. Find what the page shows now and why (JOB-RIGHT-1 or HIRE-RIGHT-1?). An archive that has dependents must still be refused, in words, on the page. If it now goes through, or the page says nothing, that is a fault.
4. PostgreSQL shard 213, "a short rental is billed for the time the unit was out at the cheapest rate": the page no longer says "This booking changed since you opened it. Check it and try again." Find what it says and whether two people on an old page are still stopped (HIRE-RIGHT-1's "behind the clock's own step only").
5. PostgreSQL shard 242, `resource-allocation-writers.test.ts` 523 and 687: "This record still has a booking. Cancel the booking first, then archive the record. Nothing was changed." where another answer was expected. Which guard answers first now, and is the way out it names right for a parts slip and a receipt (is there a booking to cancel on that page)?
More may come: read `git show origin/claude/lane-briefs:lane-briefs/FULL-268-NOTES.md` after every point and before you end; look once more ten minutes later.
A second lane, CONTROLS-268, corrects `test/evidence` entries on packet/CONTROLS-268. If your change moves the text or the words of an existing entry, correct that entry yourself and name it in the commit.

## Setup and end
PostgreSQL recipe, browser and general rules: FIX-252.md. `initdb --locale=C.utf8`; `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`; two databases side by side at most. Batch notes: BATCH-268-NOTES.md (binding rulings). Public repository: invented numbers only.
At the end: typecheck, eslint and prettier on touched files, `node scripts/regen-shared.mjs --check`, `node test/helpers/expected-red.mjs validate`, `test/integration/semantic-gateways.test.ts`, page budget if a page read changed. Last commit "fix(BATCH-268): the reds of the first full run", one line per point in its body: fault or intended, and why. Trailer `Packet: BATCH-268`.
