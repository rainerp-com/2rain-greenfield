# STEPS-1 — one action starts a short list of steps, taken from one catalogue

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-23, `packet/STEPS-1` from `packet/ONE-DOOR-1` d391197d1 with `packet/BATCH-259` 55517d46b merged. Tier: Critical (records, rights, stock holds). No permission, grant, change kind, AI exception or dependency. Migration 0260 (round 1), operation reader 186, PostgreSQL shards 268 and 269: provisional. Round 1 joined `packet/BATCH-259` a5ee243ea.

## Start (what exists, what is missing, the slice)
- Exists: an action did at most one step (`CM/linked-step.ts`), and it knew three verbs: move, Hand over, Return. Each engine's action started from its own button only.
- Missing: a list; an order of locks; any step that makes a draft; a step that may stay undone.
- Built: (a) the catalogue, `canonical-model/step-catalog.ts`; (b) up to four steps, all or none; (c) five entries: slip, record, bill lines, clock in, clock out; (d) a move that may stay undone.
- Left as follow-ups: see "Listed".

## Claims
1. The compiler, the runner, the forms, the assistant and the approver's words read one catalogue. One step stored as before keeps its bytes and its digest.
2. A list runs in the owner's order: moves and hand-overs first, then drafts and the clock. A list that could never finish is refused in words when the design is saved, by one rule for compiler, form and assistant (`stepListProblem`); what it cannot tell stands under Listed.
3. All steps or none, in one transaction. Before anything is written it takes, in one order: the engines' keys (sorted), the booked units' diaries, for a list that makes a record its company and the number sequences (sorted), then the rows: billed lines, records, units and owners in the booking engine's order (0056). A lost race reads "try again".
4. An engine action runs through the ordinary door of its own button: its permission in that record's company, its checks, its receipt. Nobody gets a right.
5. The review runs the whole list, Hand over and Return included, and undoes it: no grant, hold, receipt, event or number stays. The person reads the slip's lines and the bill's amounts, through their own reads, and every refusal, before the yes. A draft that would now come out another way is undone with everything else.
6. The same request sent twice drafts once and says the same notes again, also after a person changed the draft. Each step writes under a request of its own, made from the press and the step, so an automation hears two steps of one action twice.
7. "Only when it can" passes over the linked record's own rules (another stage, a check, a missing approval), never a missing right, and never a step that makes something. The page says what did not happen and why.
8. An approval covers the whole list in order; the approver reads every step. An approval given for another list runs nothing.
9. Nothing here posts, issues, pays, receives or takes stock: the slip is Ready, the invoice a draft.
10. An older runtime refuses a design with a list, an engine action or a step that may stay undone.

## Decisions
- Drafts and the clock run after the moves, and a move added later goes before them: a draft must be made from the records as the moves leave them.
- Clocking out as a step leaves no note, and a slip takes everything still owed: the review says so and names the button that asks. Billing clocked time and collecting records onto an invoice are refused in words.
- A record that the list moves cannot also be billed or copied through the same link: refused in words.
- The approver is told that the figures are worked out at the confirmation; they are not bound.
- 0260 restates the short wrapper `platform.booking_apply` (0062): only inside a transaction that can never commit (0105) it writes the approval row itself. The issuer's row would stay behind. No role gets a new right: a booking that is kept needs the issuer, also in a confirmed list (E4).
- "Two links, one record, two moves" cannot be told from a design (two links may name two records), so the design is accepted and the review says it before the yes. A move that may stay undone counts as made, for this and for the stages.
- A review waits at most 5 s for a lock and lasts at most 15 s; a confirmation keeps 10 s and 30 s.
- Release verification runs no engine action; it asserts that such an action makes no token there.
- Edits in files of other topics, small: `time-clock.ts`, `line-stock-draft.ts` and `docgen-capability-executor.ts` join a transaction that is already open; `line-stock-hold.ts` locks the stock of several records in one plan. `docgen-bill.ts` is untouched.

## Automations (not built)
To prepare a draft that a person confirms, an automation needs: a stored request that names the action, the record and its revision; a person to show it to; and the review above, run again when that person opens it. The right is the confirming person's, asked then; the automation needs only the right to read the record and to leave the request. It must not hold a token.

## Listed (follow-ups)
- Clocking out with a note, and a slip for less than everything owed: the button asks, a step cannot ask yet.
- Billing clocked time, and collecting other records onto one invoice, as a step.
- Changing the order of the steps in the form: today by taking them off and adding them again.
- Showing the approver the figures of a draft step, and binding them.
- Making a record from a record that the same list moves, through the same link.
- Dead ends that stay possible: a list whose link is empty or whose record is never in the needed stage; a person clocked in elsewhere (each is said in the review).
- A person who may not read the draft may still confirm it: the page says that its lines are not shown.
- The comparison of a draft leaves out date-times, numbers and the bill's header: a service period that moved without another amount is not noticed.
- For a credit note as a step (RETURN-CREDIT-1) the refusal speaks of clocked time and collecting.
- Clocking takes the person's own row last; one person pressing two lists that clock and draft in opposite order may read "try again".

## Block pairs (`test/helpers/block-pairs.ts`, `BLOCK-GAPS.md`)
Now together, each with its limit written down: step and approval, step and stock, step and making a record, step and clocked time. Pairs a step still cannot join keep their answer.

## For the integrator
- Reader rung 186 and shards 268 and 269 are provisional. `packet/BATCH-259` moved on after the tip merged here.
- BOOKING-EDGES-1 also adds outcomes to the runner: a step that leaves the record where it is belongs in the catalogue as one more outcome, not beside `notMoved`.
- `step-actions.test.ts` installs one large world once; splitting it would pay that installation twice.

## Review round 1 (REVISE at 23efda936), each red first on PostgreSQL
1. The savepoint is released on both ways out. Every comparison of `xmin` was read: what is written inside it is the linked record, its totals and its event; 0082, 0093, 0159 and 0239 ask for the bill's receipt, 0114 and 0149 for the pressed record and its receipt, 0083 to 0251 for posted headers (never in a list), 0242 and 0259 by `age`, which takes inner rows. None meets such a row.
2. Booking steps are rehearsed (E3). 3. Dead ends (unit, against a plain run of all 1110 lists of up to three steps). 4. Own requests (E5; E8 with a real automation).
5. Before: the button against the list deadlocked in 12 of 12 rounds. Now 0 in 12 rounds with a review beside them, 0 in 8 rounds of two lists in two companies beside creates by hand, 0 in 8 rounds against Return. A review held the record for 55 to 90 ms (K4).
6. The words, one function (`listWholeness`). 7. The three small ones; "it links to" also on the board, the editor and the record's door.
Combinations run on a database: optional move with bill, with a counted move and a draft; Return, closing move and clock; one action on two records; two numbered records; slip, record, bill and clock as before.
Join notes for BATCH-261: the section "Join notes for BATCH-261" of `reviews/STEPS-1.md` on `origin/claude/review-STEPS-1`, whole; also `platform.booking_apply` is now 0260's, and `linked-move-own-transaction` and `linked-move-refusal-kept-half` point at the new call.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`, Chromium of the machine.
- typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` (5675 entries): clean. `preflight`: 17 of 18 steps; the 18th is the lease test below.
- PostgreSQL on the final code: `step-list` 8/8 (new), `step-actions` 10/10 (new, clicked in Chromium in S9), `linked-step-move` 14/14, `x30-approval-block` 30/30, `approval-composes` 11/11, `named-approver` 6/6, `owner-clicks-approval-people` 1/1, `owner-clicks-repair` 1/1, `g16-linked-reads-s2` 13/13, `progress-quantity` 21/21, `posted-freeze` 1/1, `hold-writers-linked-calculation` 1/1.
- PostgreSQL one commit earlier (after it only the reading of a stored note changed): `linked-step` 14, `linked-step-return` 7, `approved-linked-step` 8, `linked-move-approval` 7, `linked-step-move-controls` 4, `time-clock` 30, `docgen-raise` 27, `docgen-bill` 21, `line-stock` 14, `line-stock-hold` 8, `take-quantity` 9, `hold-writers` 8, `credit-invoice-lines` 1, `workflow-happened-clock` 6, `posting-rule-step` 4; 0 failed.
- Unit, all 338 files on that same earlier commit: one real failure (a new reader of change documents, since fixed and registered); two files ran out of memory or time beside other runs. Those three and this packet’s three pass on the final code. Integration 29 files: 0 failed.
- Architecture: 404 passed, 6 failed, the six that ONE-DOOR-1 lists as this sandbox (four need a real `docker ps`, two test a lease that cannot be written); `record-claim-fidelity` 11/11.
- Controls run red and restored: `steps-refusal-not-passed-over`, `steps-one-lock-order`, `steps-approval-binds-the-list`, `steps-missing-right-never-passed`, `steps-older-runtime-refuses`, `step-actions-draft-as-shown`, `step-actions-refusal-undoes-all`, `step-actions-same-request-once`, `step-actions-review-leaves-nothing`.

## Not verified
- No live model call: the assistant shares the form's catalogue and draft function.
- Only the engine actions were clicked in a browser; the list of moves and the Customize form are posted from the rendered page.
- `step-actions` takes about 300 s here (its installation is about 280 s) and ends at 278 MB, so it uses `LINEAGE_INSTALL_VOLUME`.

## Test it yourself
1. Customize, "A move on … also does a step on a linked record". Choose the move that starts a visit, then "Start on the Job". Review, then activate.
2. Choose the same move again, and add "Clock in" on the Job. The card says "after Start", so you can see the order.
3. Open a planned visit and press its move. The page numbers the steps and says "All of it is done together, or none of it" (with a step that may stay undone: "Everything else is …"). Confirm: the job is started and you are clocked in on it.
4. Do the same with a move that makes the slip and drafts the invoice lines. The review shows the slip's lines and the invoice's amounts before you say yes. Afterwards the slip waits in Ready and the invoice is a draft.
5. Change a line in another window between the review and Confirm. Nothing is done, and the page asks you to look again.
6. Take one step's permission away from a colleague and let them press the move: nothing happens, and the page says so.
7. Tick "Go on when the linked record’s own rules refuse the move", and press it while the job is at another stage: the visit goes on, and the page says that the job did not move, and why.
