# STEPS-1 — one action starts a short list of steps, taken from one catalogue

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-23, `packet/STEPS-1` from `packet/ONE-DOOR-1` d391197d1 with `packet/BATCH-259` 55517d46b merged. Tier: Critical (records, rights, stock holds). No migration (0264 not used), permission, grant, change kind, AI exception or dependency. Operation reader 186, PostgreSQL shards 268 and 269: provisional.

## Start (what exists, what is missing, the slice)
- Exists: an action did at most one step (`CM/linked-step.ts`), and it knew three verbs: move, Hand over, Return. Each engine's action started from its own button only.
- Missing: a list; an order of locks; any step that makes a draft; a step that may stay undone.
- Built: (a) the catalogue, `canonical-model/step-catalog.ts`; (b) up to four steps, all or none; (c) five entries: slip, record, bill lines, clock in, clock out; (d) a move that may stay undone.
- Left as follow-ups: see "Listed".

## Claims
1. The compiler, the runner, the forms, the assistant and the approver's words read one catalogue. One step stored as before keeps its bytes and its digest.
2. A list runs in the owner's order: moves and hand-overs first, then drafts and the clock. An order that could never finish is refused in words when the design is saved.
3. All steps or none, in one transaction. Before anything is written, the pressed record, every record a step touches, every booked unit and their owners are locked in the booking engine's one order (0056). A lost race reads "try again".
4. An engine action runs through the ordinary door of its own button: its permission in that record's company, its checks, its receipt. Nobody gets a right.
5. The review runs the whole list and undoes it. The person reads the slip's lines and the bill's amounts, through their own reads, and every refusal, before the yes. A draft that would now come out another way is undone with everything else.
6. The same request sent twice drafts once and says the same notes again.
7. "Only when it can" passes over the linked record's own rules (another stage, a check, a missing approval), never a missing right, and never a step that makes something. The page says what did not happen and why.
8. An approval covers the whole list in order; the approver reads every step. An approval given for another list runs nothing.
9. Nothing here posts, issues, pays, receives or takes stock: the slip is Ready, the invoice a draft.
10. An older runtime refuses a design with a list, an engine action or a step that may stay undone.

## Decisions
- Drafts and the clock run after the moves, and a move added later goes before them: a draft must be made from the records as the moves leave them.
- Clocking out as a step leaves no note, and a slip takes everything still owed: the review says so and names the button that asks. Billing clocked time and collecting records onto an invoice are refused in words.
- A record that the list moves cannot also be billed or copied through the same link: refused in words.
- The approver is told that the figures are worked out at the confirmation; they are not bound.
- The rehearsal approves nothing: a booking step is shown from the booking, as before.
- Release verification runs no engine action; it asserts that such an action makes no token there.
- Edits in files of other topics, small: `time-clock.ts`, `line-stock-draft.ts` and `docgen-capability-executor.ts` join a transaction that is already open; `line-stock-hold.ts` locks the stock of several records in one plan. `docgen-bill.ts` is untouched.

## Automations (not built)
To prepare a draft that a person confirms, an automation needs: a stored request that names the action, the record and its revision; a person to show it to; and the review above, run again when that person opens it. The right is the confirming person's, asked then; the automation needs only the right to read the record and to leave the request. It must not hold a token.


