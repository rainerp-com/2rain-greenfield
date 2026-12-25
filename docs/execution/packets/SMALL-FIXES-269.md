# SMALL-FIXES-269 — five small faults: a picker, a price control, two stale controls, midnight, a refused archive

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51684533364
Branch `packet/SMALL-FIXES-269` from `origin/main` 28e63b0b0. No migration, permission, role, ledger account or dependency. No tax or currency rule.

## What changed
1. **Picker.** Text typed in a reference picker before the page's script has started was never searched for. At its start the script now searches for the focused field when its text differs from the selected label. It does not search when nobody typed, or when the page already shows the answer for exactly that text. `surface-client.ts`.
2. **Price control.** A control now stands on `agreed-price-fence.ts` itself: with its refusal removed, Issue lets out a draft made before another price was agreed. No product change.
3. **Stale controls.**
   - `work-log-read-company-filter` went red on broken SQL, since the runner reads `$$` as `$`. It writes `$$$$` now and goes red because company A reads company B's entry.
   - `template-operation-floor-beside-rules` named a test that never reaches the check: that release holds a higher reader. A new compiler test puts a validation rule beside a template where the check decides, and the control names it. The older test stays as it was.
   - Found beside them, same `$$` fault: `sign-slot-rerequest-new-consent` (SIGN-SLOT-CUSTOMIZE-S2) is cured and red for its declared reason.
4. **Midnight.** Tests that read the day at each step read two days when a run crosses midnight. `test/helpers/one-day.ts` takes the UTC day and the company's day once per file. The undo tests compare an entry's day with the day of the moment it was recorded; their documents take the day they are made on. Four more expectations read the day once, at the step they speak of.
5. **Archive of a booked record.** The refusal stood on a page of its own, with only "Back". It is now answered on the record's own page, beside the button that cancels or returns the booking.

## Controls (`test/evidence/SMALL-FIXES-269.expected-red.json`, 3; repaired, 3)
All six run red for their named reason and restored here.
- New: `sf269-old-price-issued` (money), `sf269-typed-before-start-lost`, `sf269-archive-refused-elsewhere`.
- Repaired: `work-log-read-company-filter` (company boundary), `template-operation-floor-beside-rules`, `sign-slot-rerequest-new-consent`.

## Gates (sandbox PostgreSQL 16 in en_US.UTF-8, Node 22.22.2, the machine's Chromium)
- Red first: the picker test (the list never opened), the archive test (two cases, no way out on the page), `owner-clicks-rate-card` and `mirror-undo` with midnight inside the run.
- `reference-picker-start-browser` 2/0; the browser spec `price-list-pricing` 1/0, with the machine's Chromium named by hand because its build is newer than the pinned one.
- `resource-allocation-writers` 3/0; clicked by the owner alone, `owner-clicks-hire-correct` 1/0 (Archive refused while booked and while out); `price-kind-agreed` 9/0; `booking-commitments` (compiler) 4/0, 1 skipped (CI only).
- `mirror-undo` 12/0, `-made` 4/0, `-merged` 1/0, `-locks` 30/0.
- 17 unit, contract, architecture and integration files around the changed code: 264 passed, 1 failed: "matrix lock and legacy-process waits" in `repository-hygiene`, red on `origin/main` here too.
- `surface-data-binding` 172/0 and `web-surface-generic-styling-ratchet` 5/0. The page goldens (`section-blocks-s1`) hold the script; made again, the script's new lines are the only difference, on all seven pages.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, expected-red `validate` (6,813): clean.
- Not run: the other PostgreSQL files, the full unit suites, the page budget.

## Midnight, how it was tested
The wall clock of the test, the database and the browser was shifted by a small preload outside the repository, so that 06:00 UTC (midnight in Edmonton by this project's zone data) or 00:00 UTC fell inside the run.
- **Proof on two files.** `owner-clicks-rate-card` before the change: red, "the order does not say which rate was used and why"; after it: green. `mirror-undo`, with the clock moved over midnight between two of its cases: before, red with 25 for 24 December; after, green.
- **Started just before 06:00 UTC, green:** `owner-clicks-bill-at-cap`, `-price-kind`, `-ready-to-check`, `-contract-money`, `three-in-one-rates`, `-long-rates`, `mirror-undo-merged`, `-made`, `bill-stages`, `supplier-credit`, `bill-taken-credits`, `time-billing`, `invoice-words`, `priced-supply`, `many-makers`, `open-accounts`, `step-field`, `prepared-bills`, `due-again`, `credit-invoice-after`, `-lines`, `-typed`, `return-credit`, `customer-credit`, `record-invoiced`, `part-for-record-pages`.
- **Just before 00:00 UTC, green:** `billable-sources`, `billed-charge`, `docgen-bill`, `rated-sources`, five `booking-edges-*`, `hire-corrections`, `hire-dates`, `workflow-scheduled-field`, `ledger-posting-coverage`.
- A green run proves only the step midnight fell on.

## Gaps
- `generated-pdf-file-category-read` (DOCS-1) has the same `$$` fault and is **not** cured: with the SQL put right, the test stops earlier, because its archived reader compares the text of migration 0060 (`MigrationDriftError`). It needs another place to break. Left as it was.
- A unit booked by **another** record: the refusal is on the unit's own page now, but does not say which record holds it. Naming it needs a read that asks what the person may see.
- A line taken off in the document editor keeps the editor's general refusal; whether a line can hold a booking of its own was not established.
- An undo reviewed before midnight and pressed after it is refused by the ledger (`ledger.mirrorDay`), as migration 0273 intends. `mirror-undo` can still go red if midnight falls in the seconds between those two steps.
- Midnight was searched for by text and by the files listed above, not by running all PostgreSQL files across it.

## Decisions
- The archive refusal uses the way a refused move is already shown on a record's page; no new page or block.
- A "Document date" typed in a form still reads the day at that step: a date after the billed time posts, an earlier one would be refused.

## Test it yourself
1. Book a machine on an order, open the order, press Archive and confirm. The order's page says the booking must be cancelled first, with the Cancel button on it.
2. Hand it over and try again: it says "still out. Return it first", with Return on the page.
3. On a slow line, open a new order and type a customer at once: the list opens when the page is ready.
4. Or run `node --import tsx --test test/integration/reference-picker-start-browser.test.ts` (seconds).
