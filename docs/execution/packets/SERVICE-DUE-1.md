# SERVICE-DUE-1 — Something is due again after so many days or so much use, for any record type

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SERVICE-DUE-1` from `packet/BATCH-257`, merged at its tip f903acc18. Critical by path: none. No migration, permission, grant, role, AI exception or dependency. Provisional: reader rung 157 (operation), shards 235 to 237.

## Start
- **Exists, reused:** one declaration per Customize kind, giving the form and the AI drafter; the button that creates a linked record; stages; date and number fields; the company's day; the read-only snapshot of "Who owes us".
- **Missing:** nothing said "due again"; no number was known as a meter, so a lower reading was stored without a word; a button worked once for ever or on every press, never "again when the last one is finished"; no list of what is due.
- **Why two new kinds:** no existing kind carries an interval, a meter or a last-done source. The button is not widened: a due rule makes it wait.

## What an owner can say (Customize, "Record types and fields"; the assistant drafts the same)
- **A reading of a meter:** this number on a return, a check, a job or a small Reading record is a reading of the Hours of the record it links to, on this date; this text says why it is lower; this yes/no says the meter is new.
- **Due again:** this record (the thing itself, or a plan line about it, several per thing) is due again after so many days or months and/or so much use, as a number or from its own field; due soon so long before; done when a linked record is in these stages, on its date. The same name again changes it; it can be taken off.

## Claims
1. **A meter never goes backwards without a word.** The check is in the one writer of records, in the write's own transaction: page, import, assistant, button, move. A lower reading, a later one that becomes lower, one taken away or put back, a day in the future or no day: refused, with the way out in words. Two people on one meter wait for each other. Changing another field of an old record asks nothing.
2. **Due is worked out when somebody looks.** Nothing runs by itself and nothing is stored. Last done is the latest finished follow-up, or the record's own first date when that is later; correcting or cancelling it corrects the answer.
3. **Use is counted over a new meter too:** every rise since it was last done; a new meter's first reading adds nothing; a lower one with a reason takes back.
4. **What cannot be told is said** ("No reading yet"), never shown as not due.
5. **One press, one follow-up**, also by two people at once; the button waits until it is finished or cancelled.
6. **Shown** on the record, on the record it is about, on one Due page for all types (by company, status and type; linked from the menu and from the type's list), and beside a booking: "Due before this booking ends". The booking stands.
7. **Only a person who may already open every list behind an answer sees it**, in one company. Others read that something is not shown. A refused reading names a figure only of the type being written.
8. A design without the two blocks keeps its bytes; one with them is refused by an older runtime.

## By hand (all in `due-again.test.ts`; amount 250, soon 25)
| Case | Arithmetic | Reads |
|---|---|---|
| 31 Jan 2024 + 1 month | last day of February | 2024-02-29, overdue |
| 100 at last done, now 325.5 | 225.5 used, 24.5 left | due soon, at 350 |
| 100, now 360 | 260 used | overdue, 10 over |
| 100, 300, new meter 0, 40 | 200 + 40 = 240 | due soon, at 50 on the new meter |
| 100, 900, then 120 with a reason | 20 | not due yet, 230 left |
| 6 months left, 300 used | whichever comes first | overdue |

**Time:** the Due page over 10,000 plan lines, 10,000 machines and 30,000 readings, two rules: 345 to 429 ms (4 cores, another suite running). The test's limit is 1 s. Two faults found by it and fixed: joins without counts (over 2 s) and statement compilation (1.9 s).

## Decisions
- "Last done" is read from the finished follow-up instead of written back by a linked step: no copy that can disagree.
- Within one day there is no order of time: ordinary readings first, then a new meter's, then one with a reason. A new meter's later readings of that same day count from the next day's reading.
- An open follow-up is one whose stage can still move and is not a done stage. Due on the day itself is "due soon"; the day after is overdue.

## Owner may change
- **Publishing it signed in: not possible yet.** The signed-in Builder sends a change for approval only if it changes storage or is on a short list (`staff_reviewable_without_storage`, a migration); these two change none. They are published on the full Customize screen. Recommended: add both to that list, with a form. It widens what a review admits, so I did not.
- What a customer is charged for overdue service, and who may see Due by default: unchanged, nobody gains a right.

## Left, listed
- A warning when an overdue unit is booked or handed out: "Rule on an action" that warns is in BOOKING-EDGES-1, not in this base. The note after Hold is there; the list of units to choose from does not mark them.
- The list filter is the Due page by type, not a column or filter inside the type's own list.
- A number typed on the machine itself is not a reading: it has no day. Use a small Reading record. No forecast of the day a meter will be reached.
- A meter reading cannot be taken off again in Customize, except by rolling back. Links set later are checked in code; Customize makes no such action today, so that path has no test.
- Rows past 200 are counted, not paged. The assistant cannot answer "what is due" yet.

## Controls (`test/evidence/SERVICE-DUE-1.expected-red.json`; 11 of 11 red for the declared reason and restored)
`due-lower-reading-refused`, `due-one-meter-at-a-time`, `due-removed-reading-checked`, `due-figure-of-another-type`, `due-company-boundary`, `due-every-list-asked`, `due-one-open-follow-up`, `due-unknown-is-said`, `due-new-meter-adds-nothing`, `due-older-runtime-refused`, `due-once-button-refused`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
- PostgreSQL, 0 failed. New, on the final product code: `due-again` 9, `due-again-pages` 6, `due-again-clicks` 4 (all on the larger install volume). Neighbours: `link-set-later` 17, `record-import` 1, `booking-slot-ui` 3; `docgen-raise` 27 and `open-accounts` 22 ran one commit earlier.
- Unit, all four groups, 3944 tests, 4 red. Two were red on the base too and are green since its tip f903acc18 is merged. Two were mine (the list of buttons, the coverage decision), fixed and green. The groups were not run again whole; after the last merge `due-again`, the four unit files and typecheck were.
- Architecture 403 of 409; the same 6 fail on the base here (Docker, lease files).
- Typecheck, production build, released app check, boundaries, language coverage, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`, `expected-red validate`.
- **Not verified:** full CI, `check:reachability` (needs a full run's evidence), a live model on the two new drafting cases (MR01, DA01), the pages on a phone, a signed-in staff server.

## Test it yourself
1. Customize: "A reading of a meter" on Job, then "Due again" on Plan. Approve, Activate now.
2. Add a machine, a plan line (every 250 hours, last done at 100) and a reading of 360. Account menu, "Due": "Overdue, at 350 Hours, 10 over". A reading of 306 is refused and asks why.
3. Open the plan line, press "Create job"; open the job from the Due page, fill in day and hours 365, Start, Finish: "Not due yet, at 615 Hours".
4. Or run it (30 to 60 s each): `due-again`, `due-again-pages`, `due-again-clicks` in `test/postgres/`, with `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SERVICE-DUE-1","base":"f903acc1882b52c51e7711c77c286b788bdd7b31","head":"c474fcdb0c5743b97c555797029acf73b38ed6da","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/due-again.ts","apps/web/src/plain-refusals.ts","apps/web/src/surface-runtime.ts","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/due-again-answer.ts","packages/canonical-model/src/due-again-schema.ts","packages/canonical-model/src/due-again-title.ts","packages/canonical-model/src/due-again.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/add-meter-reading.ts","packages/customization/src/apply/declare-due.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/add-meter-reading.ts","packages/customization/src/change-kinds/declare-due.ts","packages/customization/src/change-kinds/descriptor.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/due-again-offers.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/due-again-read.ts","packages/postgres-provider/src/meter-readings.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/semantic-query-gateway.ts","test/agent/build-eval-cases.ts","test/agent/build-eval.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SERVICE-DUE-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/SERVICE-DUE-1.json","test/helpers/due-changes.ts","test/helpers/due-fixture.ts","test/helpers/due-world.ts","test/helpers/reachability-producers.ts","test/postgres/due-again-clicks.test.ts","test/postgres/due-again-pages.test.ts","test/postgres/due-again.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/due-again-customize.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/canonical-model/src/due-again.ts","name":"bindDueAgain"},{"path":"packages/postgres-provider/src/meter-readings.ts","name":"requireMeterReading"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"createDueAgainGateway"},{"path":"packages/postgres-provider/src/due-again-read.ts","name":"hasOpenFollowUp"}]}
```
