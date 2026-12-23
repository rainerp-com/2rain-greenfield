# BLOCK-GAPS-1 — Are the blocks as general as they can be? Every pair of blocks answered, the causes, and a test that keeps it so

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/BLOCK-GAPS-1` from `packet/BATCH-258` 73b99c129. Design packet: one note, one test and its data. No product code, migration, permission, role, grant, reader rung, change kind, dependency or AI exception. Critical by path: none.

## Start
- **Exists:** 71 change kinds and 8 engines; each packet connected its block to the ones it needed. `test/unit/ai-builder-parity.test.ts` compares form and assistant. Gaps were listed per journey (THREE-IN-ONE-1).
- **Missing:** one place that says how each block goes with every other, why it does not, and what stops the next block from being finished without its connections.
- **Slice:** `docs/design-notes/BLOCK-GAPS.md`, `test/architecture/block-pairs.test.ts`, `test/helpers/block-pairs.ts`.
- **Follow-ups:** the eight packets in section 5 of the note. None is started here.

## Review round 1 (REVISE at bbaaea0a3), what changed
- **Corrected as asked:** raise+price, price+time (together, with a limit), stage+paper (a limit), paper+auto, stock+auto; cause 1 (what a linked move already runs, `record-state-move.ts`, the live 0203 and 0205); the evidence of link+booking and approval+booking; HAPPENED-1 no longer waits for STEPS-1; FACTS-1 starts from GREEN-TAG-1.
- **Pairs the review did not check:** over 200 small designs applied, most of them compiled. Three more answers were wrong: approval+count works; booking+count and count+time are refused, not silent. Eleven "together" answers got the limit they lacked, others a truer one.
- **The test** compares the choices inside the connecting kinds; a fake `clocksStopped` proves it. Run against GREEN-TAG-1 (its files, not committed) it asks for all its new choices.
- **New:** section 8 of the note, "How to brief a new block".

## What it found
1. 22 blocks, 231 pairs: 162 together (77 with a limit), 38 refused, 30 silent, 1 breaks.
2. 62 of the 69 gaps have seven causes. The largest: a block's figures can be read on its own page only (18); a step starts from its own button only (14).
3. An automation can only make a new record. A linked step knows a move, Hand over and Return. Only the booking engine says that something happened.
4. The break: two jobs on one unit; the first to finish frees it (known, pinned in `three-in-one-one-unit`, being fixed in BOOKING-EDGES-1).
5. **New, worth a look before the packets:** people can clock in on a closed or cancelled record, and closing leaves an open clock running (`0133_time_entries.sql:289` refuses only archived ones). Read in the SQL (no later migration replaces `platform.time_apply`), not run.
6. **New, worth a small fix each:** a price rule, a unit's stock move or a receipt takes totals away from its type and all that link to it; a counting or counted type can have no booking, clock or work log, and with a price rule in the design the refusal reads `BILLING_DRAFT_TARGET_INVALID`; an approval on a type that takes stock is offered by the form and refused as `lineStock.approval`.
7. Appliance repair with house calls, ten daily steps: 3 yes, 6 half, 1 no.

## Claims
1. A change kind or an engine that no block names fails the test; so does a block without an answer for every other one.
2. An answer whose code or test is gone fails, so the pair is answered again.
3. A pair that is not together names one cause, and the list of causes holds no other pair.

4. A new choice inside a connecting kind fails until it names pairs, and it may not name one still called silent.

What the test does not prove: that an answer is true. It proves that one was given and that its evidence still stands. When a sentence it cites is reworded, the test asks for that pair again: by design, and a cost for other lanes (one line to correct).

## How the answers were found
- Read from the code, and tried on the three-in-one company. The scripts were temporary and are not committed.
- Pairs that only show at run time (who sees what, boards, statements, the review page of a step) rest on the PostgreSQL test they name; those were not run here.

## Controls (`test/evidence/BLOCK-GAPS-1.expected-red.json`), both red and restored here
- `block-pairs-new-kind-unanswered`, `block-pairs-new-choice-unanswered` (new).

## Gates (Node 22.22.2)
- `block-pairs` 6/0, with `test-reachability` and `expected-red-live-target` 44/0. The two unit files the matrix cites: 55/0.
- `repository-hygiene` 12/1: "matrix lock and legacy-process waits fail busy at their bounded deadline"; it failed on the untouched base 73b99c129 too (first round; not run on the base again).
- Typecheck, production build, eslint, prettier, `regen-shared --check`, `check-expected-red`: clean.
- PostgreSQL: none added or touched, none run.

## Not verified
Full CI. BATCH-258 has moved 7 commits since the base; not merged here, but every text the matrix cites still stands at its tip 41284b110. The appliance business was read against the code, not built. Costs in the note are relative sizes.

## Decisions
- "Refused" includes a refusal with a wrong or bare reason; the note names those. "Silent" means: accepted, no reaction, and no sentence. Where a page or form says that two blocks are not connected, the pair is "refused in words".
- Counting quantity (the `progress` part of declareLifecycle) is its own block with document matching; meters stand under price rules and automations.
- The evidence is a file and a text, never a line number.
- "Approver named by a link" and "only my own records" are listed as the owner's decision (access), not as packets.

## Test it yourself
1. Open `docs/design-notes/BLOCK-GAPS.md`, sections 0, 4, 5 and 8: the answer, a business we never built for, the order, and how to brief a new block.
2. Run `node --import tsx --test test/architecture/block-pairs.test.ts`: six tests pass in about two seconds.
3. In `test/helpers/block-pairs.ts` delete `'addWorkLog'` and run it again: it says "change kind addWorkLog belongs to no block". Put it back.

## Owner may change
- The order of the eight packets; the two access questions; whether labour cost ever reaches the books.
