# FORM-GAPS-1 — billing by calendar month on the price form, and a reason that belongs to its own action

Status: BUILT (joined by BATCH-266; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51518494159
Lane 2026-12-23, `packet/FORM-GAPS-1` from `packet/BATCH-263` 088454c48. No migration, permission, grant, account, tax choice or dependency. One reader rung, 202 (provisional).

## What was missing, and why
1. **Calendar month.** The billing engine, the compiler and the assistant's change took `{kind: "calendarMonth"}`; the price form offered only "Every month from the start". One choice was missing from its list.
2. **A reason.** Making an action need a text was only possible as a guard rule (`addValidation` bound to the action, no form). A guard is a statement about the STAGE: X3 A3 (`bindLiteralValidation`) refuses it unless every action into that stage is bound ("Bind the guard to every action that moves the record into the guarded state."). That is right for "the unit was checked" and wrong for a reason, which says why this one action was made. So Cancel with a reason was refused as soon as Expire also ended in Closed, and binding both would have asked Expire too.

Searched first: no form, record or unmerged branch had either.

## Built
1. The price form offers "Every calendar month, on its first day". One set of sentences (`CALENDAR_MONTH_WORDS`) serves the form, the preview, the approver's text and the assistant's instructions; `calendarMonthWords` picks the ones true of a plan (round 1).
2. New engine code: a condition of a move, `textGiven`, kept in the move's own `conditions` list, on that one move only. The single state writer checks it under the row lock, so every route asks. Blanks, and characters that draw nothing, are no text. The guard rules and A3 are unchanged.
3. Customize, "Rule on an action: an action on ... needs “...”", one form for each optional text field the owner built. The assistant chooses the same (`guardMove`, `textGiven`). `TEXT_GIVEN_WORDS` is the one wording for form, assistant and approver.
4. Refused in words, when it is drafted and again by the compiler: an action that leaves a stage where the record cannot be edited (nobody could write the reason), a warning instead of a refusal, a field that is no optional text of the record, the same text twice.

Trades that use them: hire (rent by calendar month; cancel or expire a quote) and repair or service (a standing service charge by calendar month; call off or let lapse a visit). No word of a trade is in code.

## Amounts (written out in `calendar-month-bills.test.ts`, unit and PostgreSQL)
| Time | Price | Bills |
|---|---|---|
| 31 January 09:00, one month (28 or, in a leap year, 29 February 09:00) | 1,000.00 a month | 1,000.00 |
| the same and one hour | 1,000.00 a month | 1,000.00 + 1,000.00 |
| 31 January to 29 February, leap year | day 90, week 330, 28 days 840 | 90.00 + 840.00 |
| all of February, 28 and 29 days | day 90, week 330, 28 days 840 | 840.00; 930.00 |
| 1 January to 16 March | 1,000.00 a month | 1,000.00 three times |
| 20 June to 12 July | day 90, week 330, 28 days 840 | 660.00 + 180.00 |

A started month is charged whole, as for every other way of billing: no share of a month is worked out. A one-day hire from 31 January costs 1,000.00 at a month price alone; the form says so. In 560 generated hires the bills came to what one bill at the end charges.

## Code review round 1 (REVISE at eda05f2fc) and what changed
- **B1, right.** The approver read "a started month is charged whole" for every plan cut by calendar month. Now the cut is always said, and the cost only where it is true: charged whole; its share, for part months; at most 4 weeks (or a day, a week) inside a shorter window. Billing at a reached price and time billed in advance have their own sentence of the cut. "Together the bills charge ... what one bill at the end would" is said only for the cheapest combination in arrears. Nothing is refused: no two sentences contradict each other.
- Beside it, the approver's text called every way of adding prices up "Best price" and part months "Tail policy wholeStarted". It now names a ladder, the pro rata combination and which periods are charged for the part used. Other plans read as before.
- Tests against the engine (`rate-card.test.ts`): part months by the day, 1 January to 16 March, 1,000.00 + 1,000.00 + 483.87 = 2,483.87; a month price in 4 weeks, 1 to 31 January, 1,200.00; the early rule, day 100.00 and month 1,000.00 from 5 January, nothing on 13 January and 1,000.00 on 14 January for the period to 1 February.
- Invisible characters alone (zero-width space, no-break space, fillers) are no reason. It is decided in code (`showsText`), so not by the locale of the database.
- Form, approver and assistant say that the text can be changed or emptied afterwards where the stage reached can still be edited.
- Round 2, ACCEPT at c967b408d, one line: under a ladder only the shortest price has a part of a period. Day 100.00 for the part used, month 1,000.00, 1 January to 3 February 12:00: 1,000.00 + 250.00, and no longer "month charged whole". Listed: a plan bound in advance by a later change reads "charges the time up to then" in its first approval.
- Left: `writableIn` asks for any edit of the record in the stage, not one that can write this field (a dead end at worst, never a skipped reason).

## An app that has not added it stays the same
Compiled release and design, SHA-256, on `packet/BATCH-263` and here, equal: the shipped app (51bc1138…), the three-in-one company (d70e2dad…), the FACTS-1 company (e7035342…), and the ticket types of this packet without the rule (78dc2af0…). A plan that already states a calendar month keeps its release; its approver's text gains the sentences true of it. Round 1 changes words and the check of a reason, nothing the compiler writes; the digests were not worked out again.

## Controls (`test/evidence/FORM-GAPS-1.expected-red.json`), all 10 red as declared and restored in the sandbox on d999466c2, and the three of the words again on dae7c4949
`fg-calendar-month-cut`, `fg-calendar-month-words`, `fg-calendar-month-cost`, `fg-calendar-month-early`, `fg-reason-invisible`, `fg-reason-of-its-own-action`, `fg-reason-older-reader`, `fg-reason-nobody-could-write`, `fg-reason-required` (PostgreSQL), `fg-reason-blank` (PostgreSQL).

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16 (en_US.UTF-8), the Chromium already there. No workflow dispatched.
- PostgreSQL, 0 failed (node's counts): `calendar-month-bills` 5 (124 MB), `given-text` 7 (242 MB, large volume), `owner-clicks-calendar-month` 1: the owner alone, in a browser, picks the choice, reads the words in the preview and on Decisions, approves, and it is live.
- Round 1, on d999466c2: the three PostgreSQL files again, 13 passed, 0 failed; 231 unit, integration and architecture files that reach the changed code, 3,224 passed; red were the `surface-data-binding` test named below, the sandbox-only lock deadline, and `compile-perf-combined`, whose 90 s limit ran out beside six other test runs: alone beside two it passed, 5 of 5; typecheck, eslint, prettier, `regen-shared --check` and `expected-red validate` clean.
- Round 2, on dae7c4949: `given-text` 7 and `owner-clicks-calendar-month` 1 on PostgreSQL, `rate-card` and `given-text` unit 30, 0 failed; typecheck and eslint clean.
- Before round 1: unit and integration files that reach the changed code: 191 files, about 2,580 tests, and 56 more run before the last test-only commits. One red: `surface-data-binding`, "a move that needs an approval is asked for ...", also red on the untouched `packet/BATCH-263`.
- Architecture, the whole folder: 417 of 426. Three reds were this packet's, fixed and run again green: the register of block pairs, and the evidence download below. Six are the sandbox-only ones (container guard 3, lock deadline 1, lease 2). `line-host` pinned the newest reader rungs and now names 202.
- Typecheck, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`, language coverage, `expected-red validate`: clean.
- **Not run:** full CI, browser specs, a production build, the older controls, other PostgreSQL files.

## Left, listed
- The reason is written on the record before the action; the action's own page does not ask for it in a box. Values typed on the press exist only for an action with an approval, and no page draws them yet (APPROVAL-FORM-1 lists it).
- A text written earlier counts. After a reopen the old reason still stands until somebody changes it. The form says that a text written before counts.
- The rule is on the Customize page of the composed application, like every other "Rule on an action"; the signed-in owner's Customize has none of these forms.
- A generated list makes no action itself: it leads to the record. The test holds that.
- A raw guard on one of two actions into a stage is still refused, on purpose.

## Decisions
- A condition of the move, not a loosened A3: loosening it would have let a forgotten second way into a stage pass in silence.
- Only optional text fields the owner built are offered; a choice list of reasons is not (nobody asked).
- `publishedEarlier` in `hire-invoices.ts` takes an optional day; its default is what it was.
- Shards 302 and 303 are new and provisional. With 302, more than 32 evidence files end in 2, so `ci.yml` downloads that group in two steps. It is a hand edit under `.github/`: read it, and drop it if the join needs no shard 302. The older control `evidence-download-unbounded` joined groups 1 and 2; it now joins 0 and 1 and was run red and restored.

## Test it yourself
1. Customize, "Price rule for ...": "per month", "When it is billed": "Every calendar month, on its first day". Read the preview, save, approve, publish a price. Hire something from 20 June to 12 July and press Generate charges twice: one bill to 1 July, one for the rest.
2. On a record type with a text "Reason", whose actions Cancel and Expire both lead to Closed: "Rule on an action: an action on ... needs “Reason”", choose Cancel. Cancel without it says "“Reason” on T-1 is empty. Write it there first."; Expire goes.
3. Or: `export PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu; node --import tsx --test test/postgres/given-text.test.ts test/postgres/calendar-month-bills.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "FORM-GAPS-1", "base": "088454c48549dfc1430d2dbb2cf1700dbc8aaee7", "head": "dae7c494924de3d8b9aedd2b66f85bce15fd74f0", "changedPaths": [".github/workflows/ci.yml", "test/evidence/CI-EVIDENCE-DOWNLOADS-1.expected-red.json", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/record-fact-forms.ts", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/given-text.ts", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/record-fact.ts", "packages/compiler/src/compiler.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/booked-record-draft.ts", "packages/customization/src/guard-move.ts", "packages/customization/src/pricing-window-words.ts", "packages/customization/src/record-fact-draft.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/record-facts.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/FORM-GAPS-1.expected-red.json", "test/helpers/block-pairs.ts", "test/helpers/given-text-setup.ts", "test/helpers/hire-invoices.ts", "test/helpers/rate-start.ts", "test/helpers/reachability-producers.ts", "test/postgres/calendar-month-bills.test.ts", "test/postgres/given-text.test.ts", "test/postgres/owner-clicks-calendar-month.test.ts", "test/unit/calendar-month-bills.test.ts", "test/unit/given-text.test.ts", "test/unit/line-host.test.ts", "test/unit/rate-card.test.ts", "test/unit/rate-start-lengths.test.ts"], "symbols": [{"path": "packages/canonical-model/src/given-text.ts", "name": "givenTextProblem"}, {"path": "packages/customization/src/pricing-window-words.ts", "name": "calendarMonthWords"}]}
```
