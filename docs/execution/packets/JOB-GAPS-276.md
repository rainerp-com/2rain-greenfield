# JOB-GAPS-276 — small gaps of a job: a kit brings its prices, an action asks for a line, for a photo and for a price

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/JOB-GAPS-276` from `packet/BATCH-274` 610cd3762. PROOF-3 rows (1), (2), (9). One migration, 0327 (the closed parts of the sign-in, one text with all rows). Two reader rungs, 240 and 241. All three numbers are provisional. No permission, role, account, tax rule or dependency. No question for the owner.

## Built
1. **A ready-made list brings its prices.** “Fill lines from a linked record” lists amounts beside the other fields (“Copy where the currency is the same”). At the press the currency is read on both sides. The same: copied to the cent, never multiplied. Another, or none: left empty, and the review and the result say which met which; nothing is converted. Whoever may not see the amount (a role it is hidden from, a price made of an item's cost, a price agreed with a customer) adds the lines without it and reads only that. New: `lineFills[].amounts`, rung 241. Reused: the fill's form, review, digest, claim and one writer; the currency every amount already names; the rule for hidden fields.
2. **An action needs a line in a named list** (`hasLine`, refuse or warn, rung 240): one more condition of a move, checked by the single state writer. An archived line does not count.
3. **An action needs a price** (`numberGiven`): the condition that asks for a text also takes an optional number or amount the owner built. No rung: the stored condition is the one that exists. 0 counts as filled in. A guard rule could not do it: it does not take an amount whose currency stands on the record.
4. **An action needs a photo** (`filesGiven`): the form writes the guard rule the service already checks. No engine code, no rung.

2 to 4 are each on Customize's “Rule on an action”, in the assistant's list and in the approver's text, in one wording.

## Amounts (`test/postgres/job-gaps-276.test.ts`)
A list for one door: Frame 1 at 18.50, Glass 4 at 4.00, Screws 8 without a price. A record for 2 doors:
| Record in | Person | Lines get |
|---|---|---|
| CAD, as the list | sees prices | 2, 8, 16; 18.50, 4.00, empty |
| USD, or no currency; or a list without one | sees prices | 2, 8, 16; no price, “left empty on 2 lines: it is in CAD there and in USD here” |
| CAD | may not see them | 2, 8, 16; no price, and neither the price nor its currency is told |

## Doors and functions that change
- Fill: `line-fill-schema.ts`, `line-fill.ts`, `readLineFillPreview` and `#openLineFill` (`module-runtime-interpreter.ts`), `#lineFillRequest` (`semantic-operation-gateway.ts`), `copiesOf` (`agreed-prices.ts`: a copied cost stays withheld on the new line), the review page (`surface-runtime.ts`), the assistant's review (`session.ts`), `role-reads.ts`.
- Rules: `move-condition.ts`, `record-fact.ts`, `record-facts.ts`, `record-fact-draft.ts`, `guard-move.ts`, `record-fact-forms.ts`, `customize-screen.ts`, `ai-draft*.ts`.
- Sign-in: `staff-review-kinds.ts` and `staff_member_closed_part` (0327, from 0325's text): `hasLine`, `numberGiven`, `filesGiven` and the fill's `amounts` stay closed.

## Refused in words when drafted
An amount into a plain number or the other way round; into fewer digits; into a field that must be filled in, is worked out or has a starting value; amounts with no other field. A price hidden from a role on the list while that role would still see the one it is copied into. A warning that asks for a price or a photo.

## What existing blocks already answer of PROOF-3's other gaps (read in the code, not run)
- (3) “slipped”: `declareStepDeadline` with the “not before” date as the day of the stage in which the work waits marks it Late.
- (2), where a task is a record type of its own: “waits for every linked record” with all its stages ticked refuses one with no task.
- (4) in part: where only the tasks offer a clock, nobody clocks on the job. “While a task is open” cannot be asked.
- (6) in part: Hand over can wait for the signature. A sentence that only warns does not exist.
- (1) in part before: a price that starts from the item's own price needs no fill.
- Not answered: (5), (7), (8), (10), (11), (12), (13).

## Customer B
Release digests and the approver's text are the same bytes (`company-rule.test.ts`); the offers, the assistant's words and its schema grew by the new choices, so those four pins were taken again.

## Controls (`test/evidence/JOB-GAPS-276.expected-red.json`), all 7 red as declared and restored here
`jg-other-currency-left-empty`, `jg-no-currency-is-not-the-same` (money); `jg-hidden-price-not-copied` (PostgreSQL), `jg-hidden-price-not-copied-where-seen`, `jg-cost-price-followed-onto-lines`, `jg-amounts-older-reader`, `jg-closed-in-sign-in` (permissions). The rules of 2 to 4 are outside the five areas: tests only.
Older ones that point at the new text, run red and restored: `credit-limit-open-for-staff`, `batch-266-shares-closed-for-staff`, `batch-268-prepared-` and `-corrections-closed-for-staff`, `mt-open-in-database`, `chart-closed-in-the-database`, `b271-waiting-lines-open-for-staff`, `papers-linked-closed-for-staff`. None deleted.

## Gates
@@GATES@@

## For the join
- PROOF-3 is not in this base. Its `proof3-refusals` stays green: it puts the price among the plain fields of a fill, which is still refused in those words, and reads the save-check form, which still lists no photo. Its rows S28, 15 and 25 of `PROOF-2-list.md` meet the ones put right here: keep both facts.

## Test it yourself
1. Customize: two record types with a Currency and a list with a Price, a link between them, stages on the second. “Fill lines from a linked record”: leave Price on “Copy where the currency is the same”. Approve, activate.
2. Fill a CAD record from a CAD list: the prices are there. Fill a USD one: the review says why they are empty.
3. “Rule on an action: an action on Extras needs a line under “Tasks””, and the same for “Price” and “Photos”. Press the action on an empty record: each refuses in its own words.

## Filed
- A plain number a fill already copied (not an amount) is not followed as a cost when it starts from one: older than this packet, not changed.
- Where a condition or a save check names a price, hiding that price from a role is refused, as before.
- The price is asked for by its one action; a second action into the same stage needs its own rule.
- The six architecture tests that need Docker or a user who is not root.
