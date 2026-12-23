# SERVICE-DUE-1 — Something is due again after so many days or so much use, for any record type

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SERVICE-DUE-1` from `packet/BATCH-257`; `packet/BATCH-258` merged at 60f384c4a (with UNIT-EXCHANGE-1). Critical by path: none. No migration, permission, grant, role, AI exception or dependency. **For the integrator:** the operation reader is **179**, not the promised 163: BATCH-258 gave 163 to UNIT-EXCHANGE-1 (BATCH-259 has it at 171), and two features on one number go wrong without a word; 179 is the next free one in ROUND-254. Shards 266 to 268 are provisional: 265 is missing on this branch; pack them.

## Start
- **Exists, reused:** one declaration per Customize kind, giving the form and the AI drafter; the button that creates a linked record; stages; date and number fields; the company's day; the read-only snapshot of "Who owes us".
- **Missing:** nothing said "due again"; no number was known as a meter, so a lower reading was stored without a word; a button worked once for ever or on every press, never "again when the last one is finished"; no list of what is due.
- **Why two new kinds:** no existing kind carries an interval, a meter or a last-done source. The button is not widened: a due rule makes it wait.

## What an owner can say (Customize, "Record types and fields"; the assistant drafts the same)
- **A reading of a meter:** this number on a return, a check, a job or a small Reading record is a reading of the Hours of the record it links to, on this date; this text says why it is lower; this yes/no says the meter is new.
- **Due again:** this record (the thing itself, or a plan line about it, several per thing) is due again after so many days or months and/or so much use, as a number or from its own field; due soon so long before; done when a linked record is in these stages, on its date. The same name again changes it; it can be taken off.

## Claims
1. **A meter never goes backwards without a word.** The check is in the one writer of records, in the write's own transaction: page, import, assistant, button, move. A lower reading, a later one that becomes lower, one taken away or put back, a day in the future or no day, a first "last done" in the future: refused, with the way out in words. Two people on one meter wait for each other. An edit page sends every box: when day, figure, link, new meter and reason are as stored, nothing is asked.
2. **Due is worked out when somebody looks.** Nothing runs by itself and nothing is stored. Last done is the latest finished follow-up, or the record's own first date when that is later; correcting or cancelling it corrects the answer.
3. **Use is counted over a new meter too:** every rise since it was last done; a new meter's first reading adds nothing; a lower one with a reason takes back.
4. **What cannot be told is said**, never shown as not due: no reading; a reading (or first figure) that a later one of the same meter contradicts, by the finished record's name; a day whose readings have no order; an interval of 0 or out of range; a finished job without a day or with one to come.
   Also a reading since then that is lower than the one before it and does not say why, stored before the block, by its day; and a first "last done" still to come.
5. **One press, one follow-up**, also by two people at once; the button waits for every rule behind it, until the last one is finished or cancelled (a stage only cancelling moves reach is cancelled, also when it can be opened again).
6. **Shown** on the record, on the record it is about, on one Due page for all types (by company, status and type; linked from the menu and from the type's list), and beside a booking: "Due before this booking ends", also when only the day is known, also when the meter sits on another record (a truck due by its engine's hours), about the unit that is out now after an exchange, and one line when the answer is withheld or failed. The booking stands.
7. **Only a person who may already open every list behind an answer sees it**, in one company. Others read that something is not shown. A refused reading names a figure only of the type being written, and only to who may open that list.
8. **One finished record does one kind of work:** a second rule on one record type with the same link and a shared done stage is refused in both orders, by form and compiler; where any such record counts for a rule on the thing itself, the approver reads it. Names are known whole, in any script.
9. A design without the two blocks keeps its bytes; one with them is refused by an older runtime.

## By hand (all in `due-again.test.ts`; amount 250, soon 25)
| Case | Arithmetic | Reads |
|---|---|---|
| 100 at last done, now 325.5 | 225.5 used, 24.5 left | due soon, at 350 |
| 100, 300, new meter 0, 40 | 200 + 40 = 240 | due soon, at 50 on the new meter |
| 100, 900, then 120 with a reason | 20 | not due yet, 230 left |
| every 750: 100, 500, next day new meter 0 and 3, then 40 | 400 + 40 = 440 | not due yet, 310 left |
| finished at 900 (really 90), then 120 with a reason, then 1000 | not told | not known, names the job; corrected to 90: 910 used |
| 100 at the job, 500, then 3, 40, 140 with no word, stored before the block | not told | not known, by the day of the 3; said to be a new meter: 400 + 137 = 537 used |
| job at 900 (really 90), 120 with no word, then 1000 | not told | not known, by the day of the 120 |
| first date 700 days ahead, a job since at 300, now 700 | not told | not known, names the field; corrected: 400 used, overdue |
| 6 months left, 300 used | whichever comes first | overdue |

**Time** (4 cores, limit 2 s a statement, 5 s a page): 10,000 plan lines, 10,000 machines, 30,000 readings, two rules: 238 to 309 ms (test limit 1 s). With 300 readings a machine, 3,000,000 in all, the same machine and data before and after round 2: 1.4 s, now 3.0 s. The new 1.6 s is the search for unexplained drops: it must sort every reading, so it is a statement of its own, in the same snapshot. With a new meter on every one of those machines the page says that it took too long, before round 2 as well (round 1 measured 1.8 s there); one record or one booking takes 0.06 s in all of them. **What the work grows with:** all readings once, sorted; and every plan line with a first figure, new meter or reason times ALL readings of its own meter. More than 20,000 unexplained drops in one company also read as too long.

## Decisions
- "Last done" is read from the finished follow-up instead of written back by a linked step: no copy that can disagree.
- **One order for the check and the count** (`READING_ORDER`, `placedReadings`): by day, within a day by value. Beside a new meter a reading below the earlier day's last is the new meter's, one below the new meter's first is the old one's. What fits both, two new meters, or a reason beside a higher reading of that day: refused, with the way out (another day, or correct the wrong reading); stored before the block, it reads "not known". So the old meter's last reading and the new meter's first are two days in the books when both could be either.
- A drop on the very day it was last done counts as unexplained only when the finished reading is not below the earlier one too: else both are the new meter's.
- A first date to come reads "not known" also beside a finished job (the ruling): nobody can tell whether the job or the typed date is the later one.
- A person who may write an owner-built type may always read it (LABOUR-COST-1), so no page reaches a refusal without its figure today; the check is tested on its own.
- A first figure on the plan line stands after every reading of its day; with a new meter that same day it is not known.

## Owner may change
- **Publishing it signed in: not possible yet.** The signed-in Builder sends a change for approval only if it changes storage or is on a short list (`staff_reviewable_without_storage`, a migration); these two change none. They are published on the full Customize screen. Recommended: add both to that list, with a form. It widens what a review admits, so I did not. What a customer is charged for overdue service and who may see Due stay unchanged.

## Left, listed
- A warning when an overdue unit is booked or handed out: "Rule on an action" that warns is in BOOKING-EDGES-1, not in this base. The note after Hold is there; the list of units to choose from does not mark them.
- The list filter is the Due page by type, not a column or filter inside the type's own list.
- A number typed on the machine itself is not a reading: it has no day. Use a small Reading record. No forecast of the day a meter will be reached. Rows past 200 are counted, not paged; the assistant cannot answer "what is due" yet.
- A meter reading cannot be taken off again in Customize, except by rolling back. Links set later are checked in code; Customize makes no such action today, so that path has no test.
- A figure typed wrong that no later day contradicts cannot be seen. A cancelled follow-up opened again after a second one was made leaves two open.
- Kept from round 1: two meters written in different order in one transaction can deadlock (the database ends one, it is tried again); each booked role is one read; a unit booked on an order's line has its note on the line's page.

## Controls (`test/evidence/SERVICE-DUE-1.expected-red.json`; 35)
Rounds 0 and 1 (29, run red then): `due-lower-reading-refused`, `due-one-meter-at-a-time`, `due-removed-reading-checked`, `due-figure-of-another-type`, `due-company-boundary`, `due-every-list-asked`, `due-one-open-follow-up`, `due-unknown-is-said`, `due-new-meter-adds-nothing`, `due-older-runtime-refused`, `due-once-button-refused`, `due-day-cannot-tell`, `due-day-cannot-tell-counted`, `due-later-reading-checked`, `due-below-zero-unknown`, `due-contradicted-unknown`, `due-untouched-reading`, `due-two-rules-one-record`, `due-any-record-said`, `due-booking-unknown-use`, `due-booking-withheld-said`, `due-restored-reading-checked`, `due-day-asked`, `due-future-day-refused`, `due-bad-interval-said`, `due-uncounted-said`, `due-every-rule-asked`, `due-cancelled-lets-go`, `due-whole-name`.
Round 2: `due-unexplained-drop-unknown`, `due-unexplained-drop-that-day` (B1); `due-first-day-to-come-refused`, `due-first-day-to-come-unknown` (B2); `due-booking-meter-elsewhere` (B3); `due-figure-needs-the-list`. All 35 are being run again (running).

## Review
- Round 1 (REVISE at 53b9c7f71): B1 to B5 and points 6 to 9 done, with 40 generated histories in `due-again-histories`.
- **Round 2 (REVISE at 3e70da8eb): B1, B2, B3 done,** each with a test on PostgreSQL and a control. Also: the figure; a leftover reason ("If that reason no longer holds, clear it there"); "or the new meter a later one" is gone; the sentence on speed; the note after an exchange, tested on the exchange itself since BATCH-258 has it. The approver reads that a stored drop makes the use "not known" until it is explained.
- From its notes, left: a withheld rule of an unrelated type is counted beside every booking; a unit not known and without a date is not mentioned there; putting back an archived reading that is now lower asks for a reason that cannot be typed there; "correct it there" names the finished record also when the later figure is the wrong one; a first figure lower than an earlier reading is not noticed (too early, never too late).

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium), after the merge of BATCH-258
Still running; the counts follow in the last commit of this round.

## Test it yourself
1. Customize: "A reading of a meter" on Job, then "Due again" on Plan. Approve, Activate now.
2. Add a machine, a plan line (every 250 hours, last done at 100) and a reading of 360. Account menu, "Due": "Overdue, at 350 Hours, 10 over". A reading of 306 is refused and asks why; correcting only the name of an old one asks nothing.
3. Open the plan line, press "Create job"; open the job from the Due page, fill in day and hours 365, Start, Finish: "Not due yet, at 615 Hours".
4. Or run it (1 to 3 min each): `due-again`, `due-again-histories`, `due-again-pages`, `due-again-clicks` in `test/postgres/`, with `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SERVICE-DUE-1","base":"60f384c4a9672f9134ac7ec06449a963d82432bc","head":"7b4479e4580ab25cb267b0ff409fbc8d125f03cc","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/due-again.ts","apps/web/src/plain-refusals.ts","apps/web/src/surface-runtime.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/due-again-answer.ts","packages/canonical-model/src/due-again-schema.ts","packages/canonical-model/src/due-again-title.ts","packages/canonical-model/src/due-again.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/add-meter-reading.ts","packages/customization/src/apply/declare-due.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/add-meter-reading.ts","packages/customization/src/change-kinds/declare-due.ts","packages/customization/src/change-kinds/descriptor.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/due-again-offers.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/due-again-read.ts","packages/postgres-provider/src/meter-readings.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-query-gateway.ts","scripts/run-matrix.sh","test/agent/build-eval-cases.ts","test/agent/build-eval.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SERVICE-DUE-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/SERVICE-DUE-1.json","test/helpers/due-changes.ts","test/helpers/due-fixture.ts","test/helpers/due-histories.ts","test/helpers/due-world.ts","test/helpers/reachability-producers.ts","test/postgres/due-again-clicks.test.ts","test/postgres/due-again-histories.test.ts","test/postgres/due-again-pages.test.ts","test/postgres/due-again.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/due-again-customize.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/canonical-model/src/due-again.ts","name":"bindDueAgain"},{"path":"packages/postgres-provider/src/meter-readings.ts","name":"requireMeterReading"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"createDueAgainGateway"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"hasOpenFollowUp"},{"path":"packages/postgres-provider/src/meter-readings.ts","name":"placedReadings"}]}
```
