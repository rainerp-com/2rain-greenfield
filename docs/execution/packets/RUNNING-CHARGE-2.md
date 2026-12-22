# RUNNING-CHARGE-2 — lists and the record page show what a record has been charged so far

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/RUNNING-CHARGE-2` from `packet/RENTAL-FORMS-1`, merged again at 4f929bf17; `packet/BATCH-251L` 12b491d25 merged in review round 1. Money: Critical. One migration (0223, provisional: 0222 is taken by the merged branch and the stream must be contiguous), one surface reader rung (144, provisional). No permission or grant added or widened.

## What existed, what was missing, what this builds
- Existed: price rules (`bindRatePlan`), Generate charges, and its review, which shows one next draft. The older branch `RUNNING-CHARGE-1` never landed; `grep -ri runningcharge` on the base finds nothing.
- Missing: any figure of what a record has been charged so far, on a page or in a list.
- Built: (1) one review function that Generate and the reader both call; (2) a panel on the record page of every record type a price rule bills; (3) a list column, "Charge so far (before tax)", as `chargeSoFar: true` on the existing `saveListView` change, in the Customize form and for the AI drafter alike.
- From the older branch: the column in the model, the page-wide price read and its SQL, the row batching. Dropped: the plan choice (the figure is the record's, over all its rules), the "charge to date" that mixed billed and unbilled, the change to the shared query gateway.
- **Not reachable signed in yet:** the signed-in Customize admits no `saveListView` at all, for any column. A signed-in owner sees the record page panel without doing anything; the list column needs the full Customize screen. See follow-up 1.

## Review round 1 (ACCEPT; five things to fix before the join, all done)
(1), (2) and (4) were failing PostgreSQL tests first; (5) is shown by its control; for (3) see there.
1. **Bookings permission.** Without it, one look at 25 rows wrote 25 denied audit rows. Every read a rule makes is now asked for first; the person sees no column and no panel, and nothing is recorded.
2. **Work of one page.** 25 rows of 26 unbilled weeks took 4.9 to 7.2 s and kept other requests waiting up to 6.5 s. Now 1.1 to 1.5 s and at most 82 ms (1.9 s and 179 ms with several other suites running). A page follows every row's first 3 periods and 120 more, one row at a time, at most 60 a record; between two periods others are served. A row past that shows no amount and says "Open this record to see its charge." In that case 5 of the 25 rows show their figure; each record's own page shows it. Most of the time went on asking for the same wall-clock times again, so `civil-calendar.ts` now remembers them (same answers, bounded).
3. **"No billing period is due yet."** Shown only when nothing was ever charged; a billed record says "Nothing more is due now." In the PostgreSQL case the old code did not show the false sentence (a closed service is reviewed as due with nothing left); the unit test covers the state the review names.
4. **Billed once at the end.** Beside 0.00, list and panel say "Billed once, when it ends." (or "One part is ..." of several rules).
5. **The join.** BATCH-251L's double-billing guard stands in `reviewChargeBinding`, so Generate, its preview and this figure all refuse. `b251l-dropped-component-refused` re-pointed.
- Also: a cell's reason is written in the cell, not only a tooltip; with several companies chosen the record page shows no panel (note 10).
- Listed, not changed: the list shows no "as of" (5); the unfiltered list gains the column too and the preview does not say so (6); several closed periods billed by one period's readings (8); a later period without a price hides the earlier amount and says why (9).

## Claims
1. Not yet billed = every line Generate would still draft, to the cent. Generate drafts one closed period a press, so the reader follows the later presses with the same review (bounded, see round 1; past the bound the row says so and shows no amount).
2. Billed = lines standing on an invoice, drafts included. A billed period is not counted again; a voided invoice is owed again; a draft that a later return made stale is owed once.
3. Both parts come from one read-only snapshot, "as of" the engine's own instant. A price or record change shows at the next look.
4. Shown only to a person who may make every read behind it: each rule's quote, record, parent and bookings, the invoice type and its lines, in that company. Otherwise no column and no panel, never a zero. A page over several companies shows no column.
5. A record that cannot be billed shows the billing engine's reason, and the other rows still show.
6. Looking writes nothing: no coverage row, charge, draft, receipt or denied audit row.
7. Generate behaves as before: its code moved into functions, the same calls in the same order; outside a page every read is still made.

## Time (sandbox, 4 cores; limit in the tests 3 s)
| Page | Measured |
|---|---|
| 25 rows, two rules, agreed dates | 530 to 730 ms; up to 1174 ms with other suites running |
| 25 rows, hand-over to return | 921 to 1027 ms; up to 1451 ms with other suites running |
| Whole list page over 1,000 records, charges included | 1089 ms; up to 1651 ms with other suites running |
| 25 rows of 26 unbilled weeks | 1129 to 1467 ms with another suite running; up to 1946 ms with several |

A list with the column shows at most 25 rows a page, in all its views. At 50 rows the hand-over case took about 2 s here, and GitHub ran the older branch about four times slower than a sandbox. Half of that time is Booking's own use read, once per record.

## Controls (`test/evidence/RUNNING-CHARGE-2.expected-red.json`; red and restored in lane: 8/8, before round 1)
`rc2-every-unbilled-period`, `rc2-billed-time-once`, `rc2-stale-draft-once`, `rc2-price-permission`, `rc2-invoice-permission`, `rc2-own-customer-price`, `rc2-company-boundary`, `rc2-reader-floor`.
Round 1, run red and restored, 8/8: `rc2-bookings-permission` (new), `rc2-part-never-whole` (new), `rc2-price-permission` (its line changed), `b251l-dropped-component-refused` (re-pointed), and, because the code around them moved, `rc2-every-unbilled-period`, `rc2-stale-draft-once`, `rc2-billed-time-once`, `rc2-invoice-permission`.
Four older controls named text that moved; they now name it where it is, and I ran them again, red and restored, 4/4: `bb1b2-use-read-from-anchor`, `supply-seam-stale-role`, `supply-seam-stale-code`, `rf1-period-charged-again`.
By hand, not in the file because the migration number will change: without the company check in `billing_charges_page`, "the page functions check the grants and the size themselves" fails ("Missing expected rejection."); restored after.

## Gates of round 1 (Node 22.22.2, sandbox PostgreSQL 16)
- typecheck; declaration build; eslint and prettier on touched files; `regen-shared --check`; `expected-red validate` (4906 entries); language coverage: clean.
- PostgreSQL, 21 files, 125 passed, 0 failed: `charge-so-far` 8, `-possession` 6, `-periods` 3 (new), `-at-end` 3 (new), `billing-binding-rollback` 10, `-button` 5, `-interval` 4, `-possession` 15, `billing-many-bindings` 12, `billing-many-possession` 1, `billing-drafts` 8, `billing-supply-posting` 3, `-tax` 5, `billing-terms-quote-gateways` 1, `billing-terms-cycle-journeys` 6, `rate-price-form` 9, `rental-invoice-journey` 5, `builder-line-billing` 4, `staff-signin` 10, `owner-clicks-rental` 1. `named-approver` 6 (only its shard tag changed).
- `migrations` 7 of 10: three compare the schema snapshot, and this sandbox orders one older pair of functions (`attest_booking_approval`) the other way. With a snapshot regenerated here all 10 pass, and that pair is the only difference; the committed file is unchanged.
- Unit, 80 files that touch these areas: 1340 passed, 0 failed.
- `preflight` found three gaps of this packet, now fixed: no language coverage decision for the new column, two exported types the declaration build could not name, two shards over their time budget (`billing-many-possession` to 95, `named-approver` to 189, by the packing script). What still fails here needs real Docker or a non-root user: four matrix lock cases and two lease cases.

## Not verified
- Full CI. The three-second limits on GitHub's machines.
- Records billed from meter readings: the reader stops at the period whose readings exist, as one press of Generate does. No PostgreSQL case covers it here.

## Follow-ups, not built
1. Let the signed-in Customize save a list view, so an owner can switch the column on (`STAFF_REVIEWABLE` and a form; BUILDER-EXISTING-1's area).
2. The running period: an "if it ended now" line needs its own decision on wording, and must use the same engine.
3. A blank tax code stops Generate but not this figure; the amount is still owed.
4. A page form of Booking's use read would halve the hand-over case. Exports and queue previews leave the column out.

## Decisions
- One figure per record over all its rules, because one Generate drafts them together; one rule that cannot be billed leaves the whole row without a figure.
- Drafts count as billed, because Generate would not draft them again.
- An unread figure never takes the page down: the row or panel says it cannot be shown now.
- Outside my topic, kept small: `billing-generate.ts` and `billing-quote.ts` (code moved, page reads), both composition roots, the discovery step S34, two checks in the clicked rental.

## Test it yourself
1. Signed in as the owner, open an order that a price rule bills. Above the prices, "Charge so far" shows what is on an invoice, what is not yet billed, and the total.
2. Press Generate charges and confirm. Go back: the amount has moved to "Already on an invoice" and the total is the same.
3. On the full Customize screen: Save a list view, tick "Show the charge so far", save and publish. The list shows each row's total with its two parts.
4. As someone who may not read prices, or not read invoices, open the same order and list: neither shows the figure.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RUNNING-CHARGE-2", "base": "4f929bf1759bfa221de75fe8ea6e598b09fe2c0b", "head": "6911cadb63b128bdb64247d584b8351ab81595f0", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/list-declaration.ts", "apps/web/src/surface-launcher.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0222_billing_charges_page.sql", "db/schema.snapshot.json", "docs/design-notes/RUNNING-CHARGE.md", "docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md", "package.json", "packages/canonical-model/src/billing-running-charge.ts", "packages/canonical-model/src/billing.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/surface-list.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/list-view.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/charge-page.ts", "packages/postgres-provider/src/charge-so-far.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/release-repository.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILLING-BINDINGS-1B2.expected-red.json", "test/evidence/BILLING-SUPPLY-SEAM.expected-red.json", "test/evidence/RENTAL-FORMS-1.expected-red.json", "test/evidence/RUNNING-CHARGE-2.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/charge-so-far-reads.ts", "test/helpers/reachability-producers.ts", "test/helpers/rental-discovery-steps.ts", "test/postgres/charge-so-far-possession.test.ts", "test/postgres/charge-so-far.test.ts", "test/postgres/owner-clicks-rental.test.ts", "test/unit/charge-so-far.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/billing-generate.ts", "name": "reviewChargeBinding"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "coverageAfter"}, {"path": "packages/postgres-provider/src/charge-so-far.ts", "name": "chargesSoFar"}, {"path": "packages/canonical-model/src/billing-running-charge.ts", "name": "chargeSoFarOf"}, {"path": "packages/canonical-model/src/billing.ts", "name": "RUNNING_CHARGE_SURFACE_READER"}]}
```
