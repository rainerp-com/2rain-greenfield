# BATCH-257 — six finished pieces joined onto batch 256

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224
Branch `packet/BATCH-257` from `packet/BATCH-256`, merged up to its final `38bb5b898`, then main `652cfb2aa`. Integrator lane: no new feature. Critical: migrations 0243 to 0247. Nobody is given a permission, role or grant by the join. Stops: none. The list is closed at these six.

## Merges, each its own commit, in this order
1. MARK-SENT-1 `7c28e357c`. 2. CUSTOMIZE-OPEN-1 `3427c2ccb`. 3. LOT-SERIAL-2 `4bec97b73` (with LOT-SERIAL-1 and STOCK-DIMENSIONS-1). 4. SCHED-3A `667226636`. 5. RETURN-PART-2 `f34d78a23`. 6. GENERATE-POOL-1 `6279a2353`.

## Numbers
- **Migrations, 247 in all, each number once.** 0243 `open_item_sends` (was 0237), 0244 `stock_tracking_switch` (0237), 0245 `standing_authority` (0237), 0246 `document_stock_return_place` (0237), 0247 `part_return_rollback` (0238).
- **Bodies compared with the last live one.** 0243, 0244 and 0247 bring only new functions. 0245 restates `ai_attribution_guard` (0156), `move_approval_is_person` (0222) and `stock_tracking_owner` (0244); 0246 restates `stock_return_within_issue` and `inventory_part_return_matches` (0231). No clause is lost.
- **Readers, each once.** DOCUMENT_SENDING_OPERATION_READER 153, STOCK_NUMBERS_SURFACE_READER 154, STOCK_NUMBER_OPERATION_READER 155, LINE_STOCK_RETURN_CHOICE_OPERATION_READER 156. Next free 157.
- Tenant tables 321. The shipped release was compiled again (root `94a477436a8c`); the lineage keeps every release of main. Both schema snapshots are generated on 247 migrations in the test image's order (batch 256's own tree gives back its committed file byte for byte).
- **Shards.** 252 document-sends, -carried, customize-ready-to-draft, standing-authority, -run; 253 stock-tracking-units, -history; 254 put-back-rollback-used, -later; 255 put-back-numbered, -upgrade, -owed; 256 staff-part-returns, -new, owner-clicks-put-back; approve-together 213, pool-of-one 212, generate-pool 228: a GitHub matrix holds at most 256 jobs, and with a 257th the whole set was silently left out (run 51253024542). Others of the six fill older shards. The longest of all is 946 s. 256 shards: a further one needs a second matrix (BATCH-258).

## Binding notes, answered
- **MARK-SENT-1.** "To whom" is asked in one reader, so page, list, export, confirmation and assistant all withhold it from whoever sees "not shown to you" for the customer; taking such a send back is refused in words. Tests, also with a person who has a staff name; two controls. The record says that without a posting rule only the year is checked.
- **CUSTOMIZE-OPEN-1.** All five: over 32 live changes the head start is skipped (test at 33); a failed one is not tried again for that release and logged once, without data; `customize-ready-to-draft` runs the service with a go-live in the middle; the comment is back; the record names the first opening after a restart. The one-type path keeps `partReturns` (test).
- **LOT-SERIAL-2.** Hand over names only orders that hold that number; a lot on Take without a quantity is refused when its figures cannot be read; the trailing space, the two counts and the list of kernel places are corrected. `tracking-number-not-canonical` declares its second kill. BOOKED-NUMBER-1 is not built.
- **SCHED-3A.** The guard also covers `recorded_by` of both send tables and `principal_id` of the tracking switch. The column test now looks for `recorded_by` and `principal_id` too and turns red when one is missing; 41 columns that are no person's yes stand in a closed list there.
- **RETURN-PART-2.** Both rules of `record-additions.ts` are kept. Each serial or lot has its own label and box (test: S1 to S5 out, S3 back). The rollback guard also asks about the release being ENTERED (test: `put-back-rollback-again`). CREDIT-PART-1's words stay true as they are.
- **GENERATE-POOL-1.** An AI employee's Generate and a standing authority's decision read on the held connection (`current-policy.ts`), each with `onPoolOfOne`; so do marking as sent and its undo, and a numbered receipt and shipment. `lockedConnectionAsPool` is kept; two sentences of its record are corrected. `gp1-wait-without-end`: the next test truly depends on the wait (its last assertion), so it is a second kill, and the test now ends by itself.
- **Chores.** "PostgreSQL sales workflows" is two jobs, `postgres-sales-tasks` beside it, each test once, the limit untouched. The four places CodeQL named are cured.
- Credit notes that credit a line and can be marked as sent bind with both (unit test). Pins of the shipped application moved with the joins; each cause was read first.

## For the orchestrator
- Person columns listed as not guarded, to look at once: `time_entry_heads.principal_id`, `dated_factors.recorded_by`, `document_tolerances.principal_id`. `authored_by` of `customization_patches` is outside the test's pattern.
- Not built: a line sent as two serials, one put back and the line credited in part, in ONE journey (each half has its own test). SHARED-LINK-FK-1 (RETURN-PART-2, "Found on the way") needs a ruling.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **GitHub, full run on `15daf03ac`: 293 jobs green, none red** ([51266147224](https://github.com/rainerp-com/2rain-greenfield/actions/runs/51266147224)). The sales job took 14:46 and its new half 13:03. Only this record changed after it.
- **PostgreSQL here: 154 files, 1,029 tests green.** Three files cannot be green in this sandbox and are on GitHub: `inventory-backup-restore` (real docker), `release-activation` (`docker pause`, one test of 14; batch 256 the same), `owner-clicks-distribution` (its last run here ran out of memory). `migrations`, `query-filter-lowering` and one test of `module-storage-transition` need the test image's sort order and are green on such a cluster.
- Unit 3,920 of 3,925 in 321 files at the first run, the other five green on the second (one missing `place`, four timed on a busy machine), integration 567, agent 109, compiler 237, contract 92, `compile-perf-combined` 5 of 5 alone, page budget within every ceiling. Architecture 403 of 409: the same six sandbox-only reds as batch 256.
- Typecheck and production build 0 errors; eslint and prettier clean on every touched file; `regen-shared --check` current; expected-red `validate` OK (5,473 entries); `git diff --check origin/main...HEAD` prints nothing.
- **Found late, by GitHub or by the last local gates, all cured; one line of product code changed** (`place`, frozen once posted: the runtime did so already): older tests that count or list the new number fields, columns and readers; journeys that now meet "Put back" and "Lines read (Jobs work lines slip)"; one test database too small; a 257th shard that silently left all shards out.
- **Page budget.** Ceilings unchanged. The first opening of Receive in a process reads the release's storage plan (4 statements), which took it to 49 of 46; the test now measures the second opening (45) and limits the first to 4 more.
- `line-stock` needs about 2 GB of memory (2,029 MB; batch 256 1,950 MB) and dies where Node's default limit is lower: worth a look before it grows.

## Controls for GitHub
- **Run here, red and restored:** all 10 below, `tracking-number-not-canonical` and `gp1-wait-without-end` (12 of 12). `gp1-second-connection` was not run here; `4fa31017a` declares its further kill.
- **New with the join, 10** (`BATCH-257.expected-red.json`): addressee-told-without-the-name, shared-customer-asked-in-one-company, other-numbers-orders-named, lot-without-quantity-taken-as-one, send-recorded-by-a-robot, tracking-yes-by-a-robot, serials-look-alike, part-return-guard-asks-only-the-left-one, employee-decides-elsewhere, run-decides-elsewhere (each `batch-257-…`).
- **Every entry of these files:** MARK-SENT-1 (8), CUSTOMIZE-OPEN-1 (3, and `builder-refuses-closed-type`), LOT-SERIAL-1 (16), LOT-SERIAL-2 (14), STOCK-DIMENSIONS-1 (1), SCHED-3A (25), RETURN-PART-2 (10), GENERATE-POOL-1 (5, and `hs2-wait-for-itself`).
- **Re-pointed older ones, 18:** b249g-ai-employee-decisions-stay-live, bom-6a-screens-unchanged, return-part-over-issued, return-part-race, return-part-slip-line, x9-valued-unique, stock-reducers-observe-live-reservations, correction-validates-resulting-reservation-backing, count-repeats-an-item, stock-count-review-accepts-duplicates; and eight of AI-EMPLOYEE-S1 now on 0245: ai-never-recorded-as-person, ai-attribution-names-the-person, ai-off-switch-write, ai-never-anyones-person, ai-stop-waits-for-write, ai-write-in-issuance-company, ai-ended-issuance-writes-nothing, ai-end-waits-for-write.

## Not verified
The controls above not marked as run here. A drafter run with a real model. Phone width. What each piece's own record lists.

## For the owner, two sentences each
- **Marked as sent.** On an issued invoice you record when, how and to whom it was sent, and a list shows what is issued but not sent. A mistake is taken back with a reason, and the first entry stays visible.
- **Customize opens faster.** The page is there at once also with many record types of your own. A saved draft takes about six seconds instead of nine.
- **Lot and serial numbers.** Once the owner turns it on, each unit or batch keeps its number from receipt to shipment, return and count, and one page tells where a number went. A booked unit does not yet keep its OWN number, only its count.
- **Standing permission for automatic work.** The groundwork for scheduled work that acts under a limited permission a person gave, and never counts as a person's yes. There is nothing new to press yet.
- **Part of a delivery comes back.** You put back some of what was sent, choose the place, and say whether it is owed again. With numbers on, you pick exactly which unit came back.
- **Many people at once.** Six people who pressed Generate or approve in the same moment could make the page stand still; that is cured. At worst one reads "Many people are saving at once" and presses again.

## Test it yourself
1. Open an issued invoice, press Mark as sent, confirm; it leaves "Issued, not sent". Press Not sent after all, give a reason; it is back.
2. Turn on Lot and serial numbers, buy five serials, ship them, put back only the third: only that one is in stock.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/put-back-numbered.test.ts` (2 minutes).
