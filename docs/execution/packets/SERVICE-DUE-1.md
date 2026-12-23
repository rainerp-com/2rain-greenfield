# SERVICE-DUE-1 — Something is due again after so many days or so much use, for any record type

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SERVICE-DUE-1` from `packet/BATCH-257`, merged at its tip 15daf03ac. Critical by path: none. No migration, permission, grant, role, AI exception or dependency. Provisional: reader rung 163 (operation), shards 266 to 268. **For the integrator:** with these the CI matrix has 259 PostgreSQL shards and GitHub holds 256; pack them at the join ; numbers 258 to 265 are BATCH-258's, so this branch alone has a gap.

## Start
- **Exists, reused:** one declaration per Customize kind, giving the form and the AI drafter; the button that creates a linked record; stages; date and number fields; the company's day; the read-only snapshot of "Who owes us".
- **Missing:** nothing said "due again"; no number was known as a meter, so a lower reading was stored without a word; a button worked once for ever or on every press, never "again when the last one is finished"; no list of what is due.
- **Why two new kinds:** no existing kind carries an interval, a meter or a last-done source. The button is not widened: a due rule makes it wait.

## What an owner can say (Customize, "Record types and fields"; the assistant drafts the same)
- **A reading of a meter:** this number on a return, a check, a job or a small Reading record is a reading of the Hours of the record it links to, on this date; this text says why it is lower; this yes/no says the meter is new.
- **Due again:** this record (the thing itself, or a plan line about it, several per thing) is due again after so many days or months and/or so much use, as a number or from its own field; due soon so long before; done when a linked record is in these stages, on its date. The same name again changes it; it can be taken off.

## Claims
1. **A meter never goes backwards without a word.** The check is in the one writer of records, in the write's own transaction: page, import, assistant, button, move. A lower reading, a later one that becomes lower, one taken away or put back, a day in the future or no day: refused, with the way out in words. Two people on one meter wait for each other. An edit page sends every box: when day, figure, link, new meter and reason are as stored, nothing is asked.
2. **Due is worked out when somebody looks.** Nothing runs by itself and nothing is stored. Last done is the latest finished follow-up, or the record's own first date when that is later; correcting or cancelling it corrects the answer.
3. **Use is counted over a new meter too:** every rise since it was last done; a new meter's first reading adds nothing; a lower one with a reason takes back.
4. **What cannot be told is said**, never shown as not due: no reading; a reading (or first figure) that a later one of the same meter contradicts, by the finished record's name; a day whose readings have no order; an interval of 0 or out of range; a finished job without a day or with one to come.
5. **One press, one follow-up**, also by two people at once; the button waits for every rule behind it, until the last one is finished or cancelled (a stage only cancelling moves reach is cancelled, also when it can be opened again).
6. **Shown** on the record, on the record it is about, on one Due page for all types (by company, status and type; linked from the menu and from the type's list), and beside a booking: "Due before this booking ends", also when only the day is known, and one line when the answer is withheld or failed. The booking stands.
7. **Only a person who may already open every list behind an answer sees it**, in one company. Others read that something is not shown. A refused reading names a figure only of the type being written.
8. **One finished record does one kind of work:** a second rule on one record type with the same link and a shared done stage is refused in both orders, by form and compiler; where any such record counts for a rule on the thing itself, the approver reads it. Names are known whole, in any script.
9. A design without the two blocks keeps its bytes; one with them is refused by an older runtime.

## By hand (all in `due-again.test.ts`; amount 250, soon 25)
| Case | Arithmetic | Reads |
|---|---|---|
| 31 Jan 2024 + 1 month | last day of February | 2024-02-29, overdue |
| 100 at last done, now 325.5 | 225.5 used, 24.5 left | due soon, at 350 |
| 100, now 360 | 260 used | overdue, 10 over |
| 100, 300, new meter 0, 40 | 200 + 40 = 240 | due soon, at 50 on the new meter |
| 100, 900, then 120 with a reason | 20 | not due yet, 230 left |
| every 750: 100, 500, next day new meter 0 and 3, then 40 | 400 + 40 = 440 | not due yet, 310 left |
| finished at 900 (really 90), then 120 with a reason, then 1000 | not told | not known, names the job; corrected to 90: 910 used |
| 6 months left, 300 used | whichever comes first | overdue |

**Time** (4 cores, limit of the page 2 s a statement): 10,000 plan lines, 10,000 machines, 30,000 readings, two rules: 235 to 342 ms (test limit 1 s). Measured once with 300 readings a machine, 3,000,000 in all: 1.28 to 1.32 s with a new meter on one machine in ten, 1.77 to 1.81 s with one on every machine; the first rewrite still ran out of time there at 2 s. Readings are now gone through twice for each meter, whatever the number of plan lines; no plan is paired with its earlier readings.

## Decisions
- "Last done" is read from the finished follow-up instead of written back by a linked step: no copy that can disagree.
- **One order for the check and the count** (`READING_ORDER`, `placedReadings`): by day, within a day by value. Beside a new meter a reading below the earlier day's last is the new meter's, one below the new meter's first is the old one's. What fits both, two new meters, or a reason beside a higher reading of that day: refused, with the way out (another day, or correct the wrong reading); stored before the block, it reads "not known". So the old meter's last reading and the new meter's first are two days in the books when both could be either.
- A first figure on the plan line stands after every reading of its day; with a new meter that same day it is not known.
- An open follow-up is one whose stage can still move and is not a done stage. Due on the day itself is "due soon"; the day after is overdue.

## Owner may change
- **Publishing it signed in: not possible yet.** The signed-in Builder sends a change for approval only if it changes storage or is on a short list (`staff_reviewable_without_storage`, a migration); these two change none. They are published on the full Customize screen. Recommended: add both to that list, with a form. It widens what a review admits, so I did not. What a customer is charged for overdue service and who may see Due stay unchanged.

## Left, listed
- A warning when an overdue unit is booked or handed out: "Rule on an action" that warns is in BOOKING-EDGES-1, not in this base. The note after Hold is there; the list of units to choose from does not mark them.
- The list filter is the Due page by type, not a column or filter inside the type's own list.
- A number typed on the machine itself is not a reading: it has no day. Use a small Reading record. No forecast of the day a meter will be reached.
- A meter reading cannot be taken off again in Customize, except by rolling back. Links set later are checked in code; Customize makes no such action today, so that path has no test.
- Among readings stored before the block, a drop without a reason is taken as a correction, as the approver reads. A figure typed wrong that no later day contradicts cannot be seen. A cancelled follow-up opened again after a second one was made leaves two open.
- Kept from the review: two meters written in different order in one transaction can deadlock (the database ends one, it is tried again); each booked role is one read; a unit booked on an order's line has its note on the line's page.
- Rows past 200 are counted, not paged. The assistant cannot answer "what is due" yet.

## Controls (`test/evidence/SERVICE-DUE-1.expected-red.json`; 29 of 29 red for the declared reason and restored)
Kept, on the new text: `due-lower-reading-refused`, `due-one-meter-at-a-time`, `due-removed-reading-checked`, `due-figure-of-another-type`, `due-company-boundary`, `due-every-list-asked`, `due-one-open-follow-up`, `due-unknown-is-said`, `due-new-meter-adds-nothing`, `due-older-runtime-refused`, `due-once-button-refused`.
New: B1 `due-day-cannot-tell`, `due-day-cannot-tell-counted`, `due-later-reading-checked`; B2 `due-below-zero-unknown`, `due-contradicted-unknown`; B3 `due-untouched-reading`; B4 `due-two-rules-one-record`, `due-any-record-said`; B5 `due-booking-unknown-use`, `due-booking-withheld-said`; also `due-restored-reading-checked`, `due-day-asked`, `due-future-day-refused`, `due-bad-interval-said`, `due-uncounted-said`, `due-every-rule-asked`, `due-cancelled-lets-go`, `due-whole-name`.

## Review round 1 (REVISE at 53b9c7f71): B1 to B5 and points 6 to 9 of the ruling are done
Each has a test by hand. B1 also has 40 generated histories (`due-again-histories`; a model that knows the true moment of every reading; 236 figures right, 63 not known, 72 readings refused, none wrong; 93 steps not compared, a typing error no later day contradicts). B3 is clicked on the real edit page: a second reading of a day, and a job stored before the block with hours and no day.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
- PostgreSQL after the last merge, 0 failed: `due-again` 12, `due-again-histories` 1, `due-again-pages` 8, `due-again-clicks` 6; neighbours `docgen-raise` 27, `link-set-later` 17, `booking-slot-ui` 3, `record-import` 1.
- Unit, whole, before the last merge: 3948 of 3949. Architecture: 402 of 409. **Two reds are the shard gap** ("the tree is packed", "numbered 1..N without a gap"), gone when BATCH-258 is joined; the other six need Docker or lease files, as on the base. The unit files of this packet again after the merge: 194.
- Typecheck, production build, released app check, boundaries, eslint, prettier, `regen-shared --check`, `expected-red validate`.
- **Not verified:** full CI, `check:language-coverage` and `check:reachability` (need a full run's evidence), a live model on MR01 and DA01, a phone, a signed-in staff server.

## Test it yourself
1. Customize: "A reading of a meter" on Job, then "Due again" on Plan. Approve, Activate now.
2. Add a machine, a plan line (every 250 hours, last done at 100) and a reading of 360. Account menu, "Due": "Overdue, at 350 Hours, 10 over". A reading of 306 is refused and asks why; correcting only the name of an old one asks nothing.
3. Open the plan line, press "Create job"; open the job from the Due page, fill in day and hours 365, Start, Finish: "Not due yet, at 615 Hours".
4. Or run it (1 to 3 min each): `due-again`, `due-again-histories`, `due-again-pages`, `due-again-clicks` in `test/postgres/`, with `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SERVICE-DUE-1","base":"15daf03acf84c372f2109c328d512ac63edfaf68","head":"5dec40138a61e2f9d6260ceaf39a0ca7b423908d","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/due-again.ts","apps/web/src/plain-refusals.ts","apps/web/src/surface-runtime.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/due-again-answer.ts","packages/canonical-model/src/due-again-schema.ts","packages/canonical-model/src/due-again-title.ts","packages/canonical-model/src/due-again.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/add-meter-reading.ts","packages/customization/src/apply/declare-due.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/add-meter-reading.ts","packages/customization/src/change-kinds/declare-due.ts","packages/customization/src/change-kinds/descriptor.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/due-again-offers.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/due-again-read.ts","packages/postgres-provider/src/meter-readings.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-query-gateway.ts","scripts/run-matrix.sh","test/agent/build-eval-cases.ts","test/agent/build-eval.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SERVICE-DUE-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/SERVICE-DUE-1.json","test/helpers/due-changes.ts","test/helpers/due-fixture.ts","test/helpers/due-histories.ts","test/helpers/due-world.ts","test/helpers/reachability-producers.ts","test/postgres/due-again-clicks.test.ts","test/postgres/due-again-histories.test.ts","test/postgres/due-again-pages.test.ts","test/postgres/due-again.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/due-again-customize.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/canonical-model/src/due-again.ts","name":"bindDueAgain"},{"path":"packages/postgres-provider/src/meter-readings.ts","name":"requireMeterReading"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"createDueAgainGateway"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"hasOpenFollowUp"},{"path":"packages/postgres-provider/src/meter-readings.ts","name":"placedReadings"}]}
```
