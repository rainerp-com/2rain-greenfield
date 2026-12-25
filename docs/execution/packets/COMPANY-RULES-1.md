# COMPANY-RULES-1, slices 1 and 2 — a customer's own rule is asked when a person presses the action

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Lane 2026-12-24, `packet/COMPANY-RULES-1` with `packet/BATCH-263` at its final record merged. Tier: Critical. Slice 1 accepted at 033ce634a. Slice 2 code final at 78c419dc6; review round 1 (REVISE) answered: product code final at 5c6d464fe, tests at f9b175e24. No migration, permission, grant or dependency. Operation reader **208** (it takes the place of slice 1's 194; provisional).
Charter, design: `COMPANY-RULES-1-charter.md`, `-design.md`; the paragraph for slice 2: `-slice-2.md`.

**Joins only together with BILLED-CHARGE-1** (accepted, not in this base): without it a charge on an issued invoice can be archived and raised again.
Still open: `COMPANY-RULES-1-question.md`. Our setup can put a rule in, or take it off, only before the customer's sign-in is opened, until slice 4.

**Review round 1 of slice 2:** B1, a step the rule asks for could be left undone or replaced by another action: cured, claim 4, its own kind beside “gives back”, with the control `company-rule-older-kind` that brings the old kind back. S1, the database controls did not run their test: they do, below. S2, an engine that does not start is “press again”. S3, a rule's move that lets go of a loader the hire has: tested. S4, the old line about `RULE_NOT_ASKED` is gone.

## Claims of slice 2
1. The owner's example works, also when “Needs service” is a stage in which a loader cannot be booked: 249 and 250 hours add nothing; 251 moves the loader and raises one charge of 150.00, which the customer's own Collect button bills. Proved on the demo server and, on real pages, on the staff server.
2. The person reads the rule's name, the values it read, each step with its figures, or that it adds nothing. Exactly that is done, or nothing.
3. A step answered no asks for nothing: no link, right, revision or lock. A step the person may not do stops everything, at the review and at the yes.
4. A step the rule asks for is that very move, or already done. A loader that stands anywhere else (On hire, In repair), or that another hire still has, refuses the whole press; the page names the loader, its stage, the stage asked for and who has it. Never another action than the approved one.
5. The yes is about the hours the rule read. Changed before, during or after the review, or by a calculation inside the press: nothing is done and the reason is said.
6. The same press twice gives the first answer. Returned again after a reopening: the charge that stands is named with both amounts and linked, and none is added; if it is gone at the yes, the person looks again. Only a rule's step gets this answer.
7. An empty field stops the action and is named. A program that fails (never ends, breaks, other output, two answers) offers the action without any rule's steps, and the history says so. A busy server, or an engine that does not start, says to press again and never offers that.
8. While a rule runs or waits, no connection or transaction is held. Rules have places of their own: 1 per customer, 2 waiting, 4 per server, 5 seconds for all rules of one press.
9. The closed list is asked again when a release is admitted. A server of slice 1 refuses a release with a rule by its number.
10. Customer B: release, definition, artifacts and pointer do not move (slice 1's proof, green again); its own action that makes a charge still makes one, then refuses, with no word of a rule.

## Decisions
- **No migration.** A rule's move is a kind of its own (`asked`): it never makes the hire *have* the loader, so the database's own functions, which do not see a rule's step, stay right, and “Service done” is never refused because of it. What a record has, and the way it gives it back, is read from the action's own steps only.
- When the rules have answered, the action is cut down to its own steps and those answered yes; review, locks, writer and notes read that one list.
- A rule cannot stand on an action that opens another record (stricter than slice 1).
- Every step not done is in the history as `notProposed`, `ruleFailed` or `raisedBefore`.
- The approver no longer reads that the action stops. New lines: what happens with an empty field or a failed rule; that the hire does not keep the loader; that a move the rule asks for has rules of its own (N5: a later change to that move prints the rule again).
- The guard on where a program may run (`logic-block-authority.test.ts`) names one more file, `company-rule-press.ts`, and holds that it reaches no database, gateway or kernel.
- `removeCompanyRule` belongs to the block of calculations (`block-pairs.ts`): the check came in with batch 263.
- Slice 1's four controls that slice 2 made untrue are replaced, none dropped without one.

## Controls (`test/evidence/COMPANY-RULES-1.expected-red.json`, 31)
All 31 run red for the declared reason and restored in the lane, on 4d09392b5; after it only one doubled guard went (below). `validate`: every entry of the tree names live text. The runner's own lines for the database controls of slice 2, two put on one:
```
MUTATION_RED company-rule-older-kind 2 killed            EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-called-off-keeps 1 killed      EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-older-read 1 killed            EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-holds-a-connection 1 killed    EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-raised-again 1 killed          EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-raised-gone 1 killed           EXPECTED_RED_RESTORED 14 passing
MUTATION_RED company-rule-changed-inside 1 killed        EXPECTED_RED_RESTORED 1 passing
MUTATION_RED company-rule-steps-answered-no 1 killed     EXPECTED_RED_RESTORED 1 passing  (staff server)
MUTATION_RED company-rule-guest-in-release-check 1 killed EXPECTED_RED_RESTORED 1 passing
```
`company-rule-guest-in-release-check` first survived: the guard stood twice, and the made-up hire has so many hours that the rule said yes. One guard is left, the test's rule has an upper limit, and the control is red (run again at f9b175e24, as was `company-rule-press`).
No control: the right to a step at the review and at the yes (LINKED-STEP-MOVE's controls stand; a test here); page words.

## Gates
- Typecheck, eslint and prettier on touched files, `regen-shared --check`: clean.
- Unit: 30 files (`company-rule`, `company-rule-press`, and those around steps, holds, bookings, approvals and calculations): 273 passing, none failing.
- Architecture, all files: 8 of 429 red at first. Two were ours (`block-pairs`) and are cured and green. The other six need Docker or a matrix lease, and fail the same on `packet/BATCH-263` without this packet. `logic-block-authority` green.
- PostgreSQL 16 here (en_US.utf8), on the code of round 1: `company-rule-press` 13 parts and the change inside the press, `company-rule-staff` 1, `company-rule-release` 1, `company-rule-setup` 1, `company-rule-engine` 1. Unchanged and green: `step-list` 8, `linked-step` 14, `linked-step-move` 14, `step-actions` 11, `step-posting` 7, `returned-unit-holds` 6, `has-now` 12.
- Not run here: the other PostgreSQL files and the browser files; full CI has them.

## Not verified
- A real platform update with a rule in place: only that it passes the same admission.
- B's pins hold for this tree's shipped application; take them again when a join changes it.
- `check:language-coverage` needs CI's receipts. No new authored language in slice 2.
- Undo of an older press is slice 5; the separate process is slice 3. Until then only code written by us runs as a rule.

## Filed
- **Not of this packet, found while setting up a test:** adding two links, stages and a button in one change to a record type that is already live fails with a foreign key error (23503) at go-live, when only archived rows of the release check are in its table. Installed as one finished release, the same design works. The cause was not looked for. To repeat: `customerAChanges()` of `test/helpers/company-rule-world.ts`, sent one by one; the third fails.
- Two customers with different finished applications cannot be installed into one database (`CATALOG_DRIFT`); through Customize they can.

## For the integrator
- Renumber 208 only through the script. Keep `mergedSteps`, and `!step.rule` in `record-holds.ts` and `record-finish.ts`, when another branch edits them.
- MANY-MAKERS-1 and EVERY-LINKED-1 restate `platform.docgen_raised_for`: `raisedStanding` in `company-rule-raised.ts` reads it.

## Test it yourself
1. `node --import tsx --test test/unit/company-rule-press.test.ts`: 249, 250 and 251 hours, and every way a rule can fail, in half a minute.
2. With PostgreSQL: `test/postgres/company-rule-press.test.ts`; each part is one line of the claims above.
3. In a local demo nothing is new: no menu, field or word.
