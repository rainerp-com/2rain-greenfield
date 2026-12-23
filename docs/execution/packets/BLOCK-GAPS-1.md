# BLOCK-GAPS-1 — Are the blocks as general as they can be? Every pair of blocks answered, the causes, and a test that keeps it so

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BLOCK-GAPS-1` from `packet/BATCH-258` 73b99c129. Design packet: one note, one test and its data. No product code, migration, permission, role, grant, reader rung, change kind, dependency or AI exception. Critical by path: none.

## Start
- **Exists:** 71 change kinds and 8 engines; each packet connected its block to the ones it needed. `test/unit/ai-builder-parity.test.ts` compares form and assistant. Gaps were listed per journey (THREE-IN-ONE-1).
- **Missing:** one place that says how each block goes with every other, why it does not, and what stops the next block from being finished without its connections.
- **Slice:** `docs/design-notes/BLOCK-GAPS.md`, `test/architecture/block-pairs.test.ts`, `test/helpers/block-pairs.ts`.
- **Follow-ups:** the eight packets in section 5 of the note. None is started here.

## What it found
1. 22 blocks, 231 pairs: 159 together (63 with a limit), 39 refused in words, 32 silent, 1 breaks.
2. 65 of the 72 gaps have seven causes. The largest: a block's figures can be read on its own page only (18); a step starts from its own button only (14).
3. An automation can only make a new record. A linked step knows a move, Hand over and Return. Only the booking engine says that something happened.
4. The break: two jobs on one unit; the first to finish frees it (known, pinned in `three-in-one-one-unit`, being fixed in BOOKING-EDGES-1).
5. **New, worth a look before the packets:** people can clock in on a closed or cancelled record, and closing leaves an open clock running (`0133_time_entries.sql:289` refuses only archived ones). Read in the SQL (no later migration replaces `platform.time_apply`), not run.
6. Appliance repair with house calls, ten daily steps: 3 yes, 6 half, 1 no.

## Claims
1. A change kind or an engine that no block names fails the test; so does a block without an answer for every other one.
2. An answer whose code or test is gone fails, so the pair is answered again.
3. A pair that is not together names one cause, and the list of causes holds no other pair.

What the test does not prove: that an answer is true. It proves that one was given and that its evidence still stands. When a sentence it cites is reworded, the test asks for that pair again: by design, and a cost for other lanes (one line to correct).

## How the answers were found
- Read from the code, and tried: about 50 small designs applied on the three-in-one company, most of them compiled. The scripts were temporary and are not committed.
- Examples: stage, approval, rule and linked step on a line compile; approval on Issue, on a receipt's action and on an action with a step are refused; a step to Confirm, Generate or Issue is refused; time on a rental and on an invoice compiles.
- Pairs marked together rest on a named test or on the code that admits them; those tests were not run again here.

## Controls (`test/evidence/BLOCK-GAPS-1.expected-red.json`)
- `block-pairs-new-kind-unanswered`: red for its declared reason and restored green, here.

## Gates (Node 22.22.2)
- `block-pairs` 4 passed, 0 failed. `expected-red-live-target` 13/0, `test-reachability` 25/0.
- `repository-hygiene` 12/1: "matrix lock and legacy-process waits fail busy at their bounded deadline" fails in this sandbox on the untouched base 73b99c129 too.
- Typecheck, eslint and prettier on the touched files, `regen-shared --check`, `check-expected-red` on the whole evidence folder: clean.
- PostgreSQL: none added or touched, none run.

## Not verified
Full CI. The appliance business was read against the code, not built. Costs in the note are relative sizes, not measured.

## Decisions
- "Silent" means: accepted, no reaction, and no sentence. Where a page or form says that two blocks are not connected, the pair is "refused in words".
- Counting quantity (the `progress` part of declareLifecycle) is its own block with document matching; meters stand under price rules and automations.
- The evidence is a file and a text, never a line number.
- "Approver named by a link" and "only my own records" are listed as the owner's decision (access), not as packets.

## Test it yourself
1. Open `docs/design-notes/BLOCK-GAPS.md`, sections 0, 4 and 5: the answer, a business we never built for, and the order.
2. Run `node --import tsx --test test/architecture/block-pairs.test.ts`: four tests pass in about a second.
3. In `test/helpers/block-pairs.ts` delete `'addWorkLog'` and run it again: it says "change kind addWorkLog belongs to no block". Put it back.

## Owner may change
- The order of the eight packets; the two access questions; whether labour cost ever reaches the books.
