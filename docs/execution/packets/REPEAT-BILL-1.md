# REPEAT-BILL-1 — invoices that repeat are prepared when they are due; a person checks and issues them

Status: BUILT (joined in BATCH-268; its full CI is recorded there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51566997513
Branch `packet/REPEAT-BILL-1` from `packet/BATCH-263` 088454c48. Critical: money. Released from the hold by the owner on 2026-12-23, for exactly this gap. Used by at least three trades: equipment rental (28 days), storage or property rent (a month), service contracts (3 months). No trade word is in the code.

## What a person gets
- **A customization, not a setting.** Change kind `declarePreparedBills` (its own Customize form, a tick on the price rule form, the assistant's draft). It writes one word, `bindings.drafts.prepared`, on the price rules of one record type. Reader 204. Without it no byte of a release moves.
- **A fixed amount** every month, every 28 days or every 3 months in the price rule form, billed when its period has ended.
- **"Ready to check"** beside the invoice list: every prepared draft with customer, record, period, amount, why now, its date, and that the system prepared it, for which rule and in whose name. What could not be prepared stands below it in words, then the daily run: listed, missed, or stopped and why.
- **"Prepare what is due"**: a person presses; one draft for each period, under that person's own rights.
- **Issue several:** tick, one page with every invoice, its date, its figures and the total for each currency, one yes. Each invoice is its own Issue, transaction and entry. The oldest period of a record goes first; when it is refused its later ones wait. The result says what was issued beside what was checked.
- **The daily run** (DAILY-STEP, SCHED-3A): built and tested, started by nothing except the local demo when told to (`NORTH_STAR_PREPARE_BILLS=on`), and refused in a store people sign in to.

## How it differs from the two presses that exist
Generate charges on a record drafts one period onto the standing draft of that customer. "Ready to bill" puts all periods on one invoice. Both keep their bytes. Preparing is the third way: one invoice for each period, dated the company's day, in one transaction.

## Rules, with the numbers the tests hold (250.00 a month, January to June)
| What happens | Result |
| --- | --- |
| Nothing; two workers; a lost answer; the same press twice; by hand at the same moment | six drafts of 250.00, on 1 February to 1 July, each once |
| Nothing ran for three months | three drafts, oldest first |
| The customer's own price is 275.00 from 1 April | 250, 250, 250, 275, 275, 275, by the run alone |
| The price list says 300.00 from 1 April | the run stops in words; after a person generates April on that record: 250, 250, 250, 300, 300, 300 |
| The end moves to 10 May after March was invoiced | five times 250; the May that had begun is charged whole |
| 2 units at 250.00 each become 3 after January and February were invoiced | 500, 500, 750, 750, 750, 750, by the run alone, by "Prepare what is due" and by Generate charges |
| Fewer units; a change and back; a change while the draft lies there | from the first month not invoiced: 250; 500; the draft is made again each time |
| February is voided, the record has 3 now, and it is billed again on purpose | 500.00 once, for the 2 it was invoiced for; the review, the line and the press say so |
| 100 a day, 400 a week, 1,000 for 28 days: 1 unit invoiced for three weeks (400, 400, 200), then 3 | every way stops in words; a record of its own for the 2 added ones bills 800.00 |
| A draft the run made, the record changed | renewed on the same invoice; twice in a row, then the next period |
| A draft a person made or changed, a voided invoice | left alone, and named with the reason |
| 28 days at 1,000.00, reached after 15 days and 4 hours | one draft that day for the whole 28 days |

## What holds "never twice"
The coverage lock of Generate charges, not the day, the item or the key. The key of an item names the record's revision, its charges and voids, the use it bills by, since when and how much, so an old receipt never answers for a renewal.

## A changed quantity (review rounds 1 and 2; the engine every press shares)
- The first invoice ever issued for a day decides its quantity, also after a void; it is read from the stored lines. Time is charged in stretches, each what it adds for one unit times its own quantity; a fee for each unit keeps that of its period. Drafts decide nothing.
- Without a changed quantity the evidence has no new word and its digest is the same (tested), so recorded designs bill as before.
- **Of the two ways the ruling left, the second was built:** units ADDED inside a pricing window that has begun stop in words, unless one day costs the same whatever came before it. Counting them from their own first day needs their own price pins, their own "price reached" and a stated, stored day of change: a packet of its own. Fewer units are billed: those that stay keep their count, and nothing is given back.

## Rights (migration 0272; the join renumbers it)
- `billing_has_grant` answers for a run with its holder's live rights, cut to the signed list and the one company. Its other callers only read: quote terms (one and a page), charges of a page, page facts, and the two new reads. The read of a record's own bookings (`booking_usage_owner`) asks the same rule. `billing_publish` refuses a run by name, first.
- ADR-0073 has the one exception: a run may carry out Generate charges of a type that says `prepared`. Issue, void, a price, a stock movement and a booking stay refused, by the application and by the database.
- Three new functions for the runtime login. No table, role or permission, and no confirmation is ever signed for a run.

## Limits, listed
- An amount billed at the START of its period is drafted then; the books take it only when it is earned. The list says from which day. How that income would be spread is the owner's to decide.
- The run works once a day: a price reached after its hour is prepared the next day. Nobody can sign for a run on a page yet; in the demo only a test does.
- On the signed-in Builder the tick comes with a new price rule. For a rule that is live already, the assistant's draft or the local Customize form is needed.
- A renewed record whose period is no longer owed leaves an empty draft invoice. A date a person gives a draft counts as a person's change: nothing more is prepared for that record until it is issued.
- PAUSE-RENT-1 and a fixed amount on agreed dates exclude each other, and FEE-28-1's percentages come with the same Generate: both need their test at the join.
- Correcting a WRONG quantity on an invoiced period: a void and a new Generate bills the quantity first invoiced, and says to change the amount on the draft.
- An invoiced line that kept no quantity (written before BILLING-FOLLOWUPS-1, test data only) counts at the quantity of now. A usage price whose included amount grows with the units (`perBilledPeriod`, not on the form) takes the quantity of now for invoiced periods too.
- One price "per 4 weeks" and no other is counted month by month, as before this packet: 250.00 comes to 250, 500, 250, 500 for four times 28 days. **For the owner, it looks wrong.** A raise at such a border stops with "This record was invoiced for 2 until 25 Feb and has 3 now ... make a record of its own for the added ones". "A fixed amount every 28 days" and one stretch have neither.
- Changing the agreed end does not say beforehand that a period that has begun is charged whole; the price rule's own words do.

## Gates at 98b2b60a8, the accepted code; after it only tests, controls and this record (Node 22.22.2, PostgreSQL in the sandbox)
- Typecheck, production build, eslint, prettier, boundaries, `regen-shared --check`, `check:schema`: green. `check:app-release` green: the shipped release is the same tree before and after (7a2b19061e49), so not one digest moved.
- Unit: every file and the four billing integration files, 4,524 tests, 4,523 green; one file was killed for lack of memory and is green alone (24), like the combined compile (38.5 s of its 90 s on a quiet machine).
- PostgreSQL: 47 files that bill or run by the day, all green, the seven new ones and two browser journeys included. Before the changed quantity was cured, 20 more: green, but for `standing-authority` 13, which fails on the base too (`stock_cost_additions.principal_id`, 0261, has no guard against a robot). **For the integrator.**
- Architecture, all files, before the cure: six tests fail for lack of Docker or because this machine runs as root, the same on the base. The evidence download is split as on FEE-28-1 and is green.
- Controls: 21 of 21 `rb1-*` red and restored; so are ten older ones whose text moved (four of them, on files the cure did not touch, before it).

## Not verified
Full CI, `check:reachability` and `check:language-coverage` (they need a full run). A closed month refused inside the review of several. "Go on with the next records" after a press of 15 s. Two currencies only in a unit test. The speed of the due reader on a very large item table.

## Decisions
- A run renews only its own draft; who wrote decides, not the revision number. A person's changed draft holds its record, an untouched one does not.
- Drafts carry the day of preparing, and the review can change it. Each invoice is issued alone, so one refusal undoes no other.
- **The owner's:** billing at the start of a period (how income is spread), and whether drafts may ever be made with nobody pressing, and at what hour.

## Test it yourself
1. Customize, "Price rule for ...": "a fixed amount every month", tick "Prepare its draft invoices when they are due". Send, approve, wait for Live, enter 250.
2. Make an agreement that began two months ago. Open the list of the invoices, "Ready to check", "Prepare what is due": two drafts.
3. Tick both, "Check the ticked invoices", read the total, issue.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REPEAT-BILL-1", "base": "088454c48549dfc1430d2dbb2cf1700dbc8aaee7", "head": "f04e6abf3664897252944ff80173f32774fe88fe", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/main.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/ready-to-check.ts", "apps/web/src/staff-design-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0272_prepared_bills.sql", "db/schema.snapshot.json", "docs/decisions/ADR-0073-workflow-isolate-and-authority.md", "docs/execution/audits/AI-COVERAGE.md", "docs/execution/packets/REPEAT-BILL-1.md", "package.json", "packages/canonical-model/src/billing-charge-set.ts", "packages/canonical-model/src/billing-evidence.ts", "packages/canonical-model/src/billing-normalization.ts", "packages/canonical-model/src/billing-refusals.ts", "packages/canonical-model/src/billing-running-charge.ts", "packages/canonical-model/src/billing.ts", "packages/canonical-model/src/calendar-recurrence.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/apply/declare-prepared-bills.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/booked-record-draft.ts", "packages/customization/src/change-kinds/declare-prepared-bills.ts", "packages/customization/src/change-kinds/index.ts", "packages/customization/src/change-member.ts", "packages/customization/src/patch.ts", "packages/customization/src/rate-price-words.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/domain/src/billing/quote.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/charge-so-far.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/daily-items.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/prepared-bills.ts", "packages/postgres-provider/src/rate-set-notes.ts", "packages/runtime/src/daily-work.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/new-change-kind.mjs", "scripts/run-matrix.sh", "test/agent/build-eval-cases.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILL-AT-CAP-1.expected-red.json", "test/evidence/BILLING-MANY-1.expected-red.json", "test/evidence/BOOKING-1.expected-red.json", "test/evidence/CI-EVIDENCE-DOWNLOADS-1.expected-red.json", "test/evidence/DAILY-STEP.expected-red.json", "test/evidence/REPEAT-BILL-1.expected-red.json", "test/evidence/SCHED-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/REPEAT-BILL-1.json", "test/helpers/billing-orders-world.ts", "test/helpers/block-pairs.ts", "test/helpers/prepared-bills.ts", "test/helpers/rate-hires.ts", "test/helpers/reachability-producers.ts", "test/postgres/booking-edges-holds.test.ts", "test/postgres/daily-step-run.test.ts", "test/postgres/owner-clicks-ready-to-check.test.ts", "test/postgres/prepared-bills-changes.test.ts", "test/postgres/prepared-bills-quantity.test.ts", "test/postgres/prepared-bills-release.test.ts", "test/postgres/prepared-bills-safety.test.ts", "test/postgres/prepared-bills.test.ts", "test/postgres/ready-to-check.test.ts", "test/postgres/unit-stock-costs.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/billed-quantity.test.ts", "test/unit/billing-dates-orders.test.ts", "test/unit/calendar-recurrence.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/daily-work.test.ts", "test/unit/declare-prepared-bills-customize.test.ts", "test/unit/learn-tour.test.ts", "test/unit/line-host.test.ts", "test/unit/ready-to-bill.test.ts", "test/unit/ready-to-check.test.ts", "test/unit/schedule-work.test.ts"], "symbols": []}
```
