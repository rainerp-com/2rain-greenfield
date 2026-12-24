# MAKE-STOCK-1 — what a record made goes into stock at what the record cost

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
On `packet/BATCH-264` 4203ad9ce (merged at 67b935fff). Critical: stock, books, `db/migrations/**`. Migration `0288_stock_finish`, operation reader 201, page reader 202, tables `stock_finishes`, `stock_finish_sources`. Released from the hold by the owner on 2026-12-23 for this gap. No new ledger account, posting role, person's right or tax rule.

## What exists, what was missing, what is built
- Existed: parts leave stock at cost and post cost of sales with the record's name (0202); a supplier bill's line posts its expense with the same name (0188); a cost put on goods already received, with one entry, undo and the check of the books (0261); a receipt with places and serial numbers; a unit record that is also stock (0221).
- Missing: a receipt whose cost is what its record gathered.
- Built: a document "Finished goods" a person makes with the button "Finish" and confirms with "Put into stock"; its undo document; the box "What it makes goes into stock" on "Add to <type>" in Customize, and the same choice for the assistant.
- Shared part, no trade in the code. Trades that use it: a metal shop (a frame from bars, a kit and an outside job), a rental yard (an attachment set it builds for its own fleet), a repair shop (a rebuilt pump back on the shelf).

## The books
Frame: 4 bars at 12.50, 1 kit at 30.00, an outside job of 45.00. The person reads "1 frame into Main store at CAD 125.00" and says yes. ONE entry: debit inventory 125.00; credit cost of sales 80.00 and expense 45.00, both with the record's name. Until then the cost stays where today's booking puts it, and the page shows it as a figure ("... stands on this record and is in no finished goods yet"); work in progress is not on the balance sheet.

## The design read's numbered changes
1. Closed list of sources: parts taken for the record less what was put back, supplier bills that name it (void and credit too), a cost added to those parts. A finished unit sold on the same record is not one. Everything else that names it is shown: "Not counted: CAD 60.00 (entry 12)"; without the right to read journals, only that there is something.
2. "Cost so far was for how many": empty is all still to finish; the page says both figures, the yes binds it, and it says when less was taken than the list needs. 80.00 for 1 of 5 gives 80.00; 400.00, 2 of 5, gives 160.00.
3. Freight on a part after the last finish is named on the record's page.
4. The ledger refuses any entry that would take a cost out of an account below what already went into stock: void and part credit of the bill, "Add cost to stock" of the same money. Parts put back are refused nowhere (ruling): the page names the amount. A journal by hand, also one that takes cost off the record, is not stopped: it is never counted, the totals stay right and the page names it. A scheduled reversal exists only for such journals.
5. A finish is its own kind of added cost (`split = 'gathered'`), one row per account and amount; the sum is checked in `stock_books_reconcile`. 0261 readers that join on the source: `stock_cost_receipts`, `inventory_document_cost_read`, `stock_books_reconcile` (changed); `stock_cost_undo` plan, source guard, names (a finish names no bill, so they do not see it; its undo is its own document).
6. Both rights are asked, for the finish and the undo: receive goods, and "Add cost to stock".
7. Undo is whole and on or after the finish's day. Refused while such goods are out on hire (tested with a real hand-over, and without serials with another unit on the shelf), once stock that took a part of the cost left, while a cost added to them later stands, and in a closed month. The first of two finishes can be undone.
8. Way out when the finished goods are gone and the bill was wrong: enter what the supplier gives back as a credit note without naming the record. The refusal says so.
9. Cents: each account by itself, the last goods take the rest. Thirds of 100.00 lose none.
10. Locks: the record, the item, the stock period, the books row; then the plan is read again. A bill at the same moment is in, or somebody reads "try again" or "changed".
11. A finish, and its undo, stands alone in its press: it is one entry and in no plan of several. It is no step of a list (the form and the assistant do not offer it, the compiler refuses it in words, rule M8); anything else that posted in the same press is refused whole by the ledger, never half booked.
- Rollback: the older design has no Finish and no undo; what was finished keeps its cost, the guard still refuses the void, and with the change made again the same finish is undone to the cent.

## Code review round 1 (REVISE at cbf01e1bd): what changed
- B1, reproduced and cured: the undo wrote its cost after its goods, so the only unit's item stood at 0 units and 125.00 and could never be used again. The cost now stands right before the goods. Tested on the item afterwards: finished again, Inventory value read, taken at 125.00, put back, undone twice, merged; with another unit in between, with a serial and with a lot.
- Can an older undo write that state? No, for a company with its stock in the books; four places refuse it (0261): the void of an arrival (`voidLeavesCost`), goods sent back (`returnLeavesCost`, and `stock_cost_outcome_guard` for any posting), "Take cost out of stock" once stock left, and a reversal while an added cost stands. Without stock in the books the void of an old goods receipt has no such check; the value page then says "Unstated". Older behaviour, not changed here.
- B2: the undo is refused while a cost of a bill added later stands on these goods, alone or beside others. S1: what the record made is never a part of it, also after "Makes" names another item (80.00, not 133.33). S2: numbers and amounts of journals only with the right to read them, also for the assistant. S3: a taxed bill that names the record is refused in words, as "Add cost to stock" does.
- The tie in one millisecond the reviewer named was compared against the minus's own place already; the variable is now called so.
- My mistake: 2fc0354db left out two tested provider edits (one keeps the probe below away from installations); they came in ed40910ee, before the join.
- Left as it is and listed: Finish has no stage (a closed or cancelled record can still be finished); a finish whose share rounds to 0.00 does not ask at its undo whether stock left since (no money moves).

## The join with BATCH-264
Its migrations 0272 to 0275 restate none of this packet's functions (compared by name), so nothing had to be stacked; readers stay 201 and 202. `mirror-undo-made`: a unit the company made for 9,400.00 is lost and billed in one press and taken back in one press by LEDGER-ENTRIES-2, without a late cost, with 10.00 added before it went, and with 10.00 added while it was gone. Never 0 units with a value; ledger, item and value page equal; the finish is undone afterwards to the cent.

## Shared changes, outside the stock files (please read)
- `module-storage-materializer.ts`, `module_links_unmatched`: a link to an item (any type not kept per company) added LATER to a type kept per company could never go live, with or without this packet; found by clicking. PostgreSQL checked the stored link as the storage login, which cannot see items. Only when such a link is stored, a probe asks the same of every row first. Tested: the probe runs once, for that link, and never at installation or for another link.
- `module-runtime-interpreter.ts`: a rule of a line may read what the line links to when a button makes that line from the record itself (`ownLine`, new here), with the person's own reads. Lines copied by any other button read what they read before (tested on the undo's button).

## An app without it stays the same
`compile-app-release --check` and `release-lineage-base`: unchanged. Compiled digests of four neighbouring designs, before and after (measured on BATCH-263), equal: 0effe8f2, 97d88e40, 29efdfbc, 274c7a8e.

## Slice 3, a finished unit in the company's own fleet
Works with the unit record that exists: its name is the serial number, its item the one made; hand over and return keep the 125.00 and post nothing (`stock-finish-fleet`). Not built: one press that makes the unit record, and the question about a fixed asset, because taking goods from inventory to a fixed asset is an entry nobody has yet (owner, below).

## Gates (lane, Node 22.22.2, sandbox PostgreSQL)
On the joined tree unless said otherwise.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, boundaries, `compile-app-release --check`, `release-lineage-base`: green. Schema snapshot written anew, `check-schema`: 276 migrations, no drift.
- Unit and architecture, 18 files: 294 passed, 0 failed. Before the join the whole unit and compiler folders, 398 files: four red closed lists, answered here. `performance-budget`, alone on the joined tree: 7 passed.
- PostgreSQL, 44 files: 351 passed, 0 failed. Own: `stock-finish` 3, `-share` 8, `-refused` 7, `-sources` 5, `-people` 6, `-again` 8, `-credit` 1, `-rollback` 1, `-fleet` 1, `mirror-undo-made` 4, `customize-link-later-item` 2 (split in 3 since, green), `owner-clicks-finish` 1 (the owner alone, by clicking, from a blank company). Neighbours: added costs, supplier returns and credits, stock documents, merges, unit stock, parts for a record, two entries in one press, storage changes, migrations. 25 more neighbour files ran before or during the join and not again after it, 0 failed.
- Controls, `test/evidence/MAKE-STOCK-1.expected-red.json`: 24 of 24 red and restored, the seven of round 1 on the joined tree too; and the five older ones that moved (UNIT-STOCK-2 two, X9-RECEIVE-BOOKS-1, X9-S2-RETURN, CI-EVIDENCE-DOWNLOADS-1).
- Red only in this sandbox: tests that need a real `docker ps` or a user that is not root (dependency-boundaries 2 to 3, repository-hygiene 1, test-lock-observability 2).

## Not verified
Full CI. Two currencies on one record, a company without stock books and parts whose cost does not name the record: refused in words, without a test of their own. A finish right after a merge of the item: refused by name, not tested.

## Test it yourself
1. On a job type whose lines take stock at cost, with "Add cost to stock" on a supplier bill: Customize, Add to Jobs, "What it makes goes into stock". Name the two documents, preview, save, send, approve.
2. On the company page enable "Put into stock" and "Take out of stock again" (leave cost of sales empty).
3. On a job choose what it Makes and How many, open it and take its parts. Its page says what cost stands on it.
4. Press Finish, Mark ready, Put into stock. Read the amount before you say yes. The job then says "1 of 1 finished and in stock".
5. On the finished goods press "Take out of stock again" and confirm its document: every cent is back on the job.

`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-finish.test.ts`

## The owner may change
- Work in progress on the balance sheet? Now no; yes needs a new account.
- Tax on a supplier bill in the cost of what is made? Refused until decided.
- Hours of own staff in the cost? The page says they are not in it (`FINISH_HOURS`); nothing is posted.
- Parts put back, or a cost, after the last finish: named on the page and left where it is booked. Or refuse them until the finish is undone?
- A finished unit the company keeps: ask "is it a fixed asset?" and book it so? Needs an entry from inventory to a fixed-asset account.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "MAKE-STOCK-1", "base": "4203ad9cedf538424dbff25e9a211a7904dd8684", "head": "7408cdc926bb5b20e5d202291141c8233cd4e69a", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-composition.ts", "db/migrations/0288_stock_finish.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/MAKE-STOCK-1.md", "package.json", "packages/canonical-model/src/date-time-field.ts", "packages/canonical-model/src/document-generation-schema.ts", "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-posting-schema.ts", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/inventory-document-posting.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/posted-amounts.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/stock-finish.ts", "packages/compiler/src/document-posting-admission.ts", "packages/compiler/src/document-stock-dependencies.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/apply/lifecycle-receive.ts", "packages/customization/src/apply/lifecycle-send-back.ts", "packages/customization/src/document-generation.ts", "packages/customization/src/finished-goods-draft.ts", "packages/customization/src/patch.ts", "packages/customization/src/published-posting-requirements.ts", "packages/customization/src/record-additions.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/docgen-capability-executor.ts", "packages/postgres-provider/src/document-stock-cost-inputs.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock-finish.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/ledger-cost-object-read.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/module-storage-materializer.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/MAKE-STOCK-1.expected-red.json", "test/evidence/UNIT-STOCK-2.expected-red.json", "test/evidence/X9-RECEIVE-BOOKS-1.expected-red.json", "test/evidence/X9-S2-RETURN.expected-red.json", "test/fixtures/g2/language-conformance/decisions/MAKE-STOCK-1.json", "test/helpers/finish-designs.ts", "test/helpers/finish-world.ts", "test/helpers/inventory-value-reader.ts", "test/helpers/made-unit-design.ts", "test/helpers/mirror-undo-world.ts", "test/helpers/part-for-record-bills.ts", "test/helpers/part-for-record-books.ts", "test/helpers/part-for-record-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/charges-together.test.ts", "test/postgres/customize-link-later-item.test.ts", "test/postgres/mirror-undo-made.test.ts", "test/postgres/owner-clicks-finish.test.ts", "test/postgres/stock-finish-again.test.ts", "test/postgres/stock-finish-credit.test.ts", "test/postgres/stock-finish-fleet.test.ts", "test/postgres/stock-finish-people.test.ts", "test/postgres/stock-finish-refused.test.ts", "test/postgres/stock-finish-rollback.test.ts", "test/postgres/stock-finish-share.test.ts", "test/postgres/stock-finish-sources.test.ts", "test/postgres/stock-finish.test.ts", "test/postgres/universal-calculations.test.ts", "test/unit/finished-goods.test.ts", "test/unit/learn-tour.test.ts", "test/unit/line-host.test.ts", "test/unit/link-set-dependents.test.ts", "test/unit/merge-points-at.test.ts"], "symbols": []}
```
