# BATCH-269 — costs over months, links open for days, two whole businesses, sales tax settings, small fixes

Status: BUILT (joined; join review ACCEPT at ba06c2b80 and, with T1, at 170bca64a; the full run was still going when this was written)
CI tier: pending full
Branch `packet/BATCH-269` from `origin/main` `b2e761bc9`; its last commits stand on `packet/BATCH-269-final`, as the notes ask, so that no push stops the full run of `66f1afd12`. Between `66f1afd12` and the end only documents differ, and LINK-DAYS-1 72295d82d (one evidence and one test file). Integrator lane: no new feature. Critical by content: money that is booked, tax rights, access from outside, three migrations.

## Merges, each its own commit
1. SMALL-FIXES-269 `f383299de` (0dfd6c1b2). 2. PREPAID-SPREAD-1 `a2dfdd2d5` (d68c44e4c), `c00ac25ff` (4f009d10c, one unit test), `bd604900a` (efab57ea4, the record). 3. LINK-DAYS-1 `25c6d8a07` (b74577062), `9dbe4c677` (249c73681, controls only), `32059d91d` (72295d82d, controls and their test). 4. WHOLE-SHOPS-1 `c055656a2` (5dd12ef59), `ebae3b1b7` (its review's corrections). "All pieces joined": `ba06c2b80`. 5. SALES-TAX-T1 `170bca64a` (fecad92b8). Then `66f1afd12`, the orchestrator's: a robot is asked `tax_granted`. SALES-TAX-T2 and T3A go into BATCH-270.

## Numbers
- **Migrations:** 0294 prepaid costs, 0295 link days, 0296 tax settings. All three called themselves 0294, and git reported none of it. The only function that two of them write is `staff_part_waits`; its last text is in 0295. `contact_task` 0295 from 0116. Next free: 0297.
- **`staff_part_waits`, clause by clause:** main's five parts opened by name (`finishedGoods`, `goodsBack`, `approvalStock`, `pricedBy`, `fillGaps`); main's three groups no name opens (`perLinked`, `share`, `unusedTime`; `downTime`, `chargeStop`, `corrections`, `dates`; `prepared`); PREPAID's `spreadCosts`; LINK-DAYS' links above 24 hours. The worker's `onNoForm` holds the same.
- **Readers:** 219 costs over months (operation), 220 links of days (surface; its own 219 clashed).
- **Shards:** 841 files in 456. New: 452 `owner-clicks-prepaid-costs`, 453 `customer-link-days`, 454 `whole-shop-rental`, 455 `whole-shop-appliance`, 456 `tax-settings`. `--repack` would save two jobs and move every file: not taken. Tables 344, CLASSIFIED 2053.
- **The database picture** was made on 296 migrations on a cluster that sorts bytes. Compared entry by entry with the pieces' own pictures: main's plus exactly the three pieces, nothing missing or extra but the one merged `staff_part_waits`. `attest_booking_approval` with `released uuid` stands first.

## Binding notes, answered
- **PREPAID:** ADR-0093 section 4 says that paid-ahead costs are split in equal months and income by days.
- **WHOLE-SHOPS, its six points.** (1) The record, the list and the helper say what the clock moves, what is not proven, what is copied by hand, "ready to bill". (2) "Bill lines" is pressed again: "Nothing new to bill", one invoice, no draft. (3) `waitToDecide(t, f, 2)` stands before `linkOwnContact`. (4) The stock control's claim says what it proves. (5) `customize` is gone, and the unused `valueOf`. (6) `ws1-billed-amount-not-taken-off` is new; the signed price that nothing compares is point 5 of the record's Answer.
- **The general rule (nothing stricter for a recorded change).** SMALL-FIXES, WHOLE-SHOPS and SALES-TAX-T1 change no compile check. PREPAID: its new refusals need its own new choice. LINK-DAYS: more than 24 hours was refused for every link before; it is now accepted for one kind.
- **Customer B's pins:** both texts of every kind were printed on main, on both pieces and on the join. Only `declareOpenItemPosting` and `declareCustomerLink` differ from main, each byte for byte as in its own piece. Release, targets, prompt and the approver's text did not move.
- **The page goldens** were made again: beside SMALL-FIXES' own change only the stylesheet's address differs.
- **SALES-TAX-T1 gives access:** whoever holds "Put account" may now read and enter tax rates and tax numbers. Its record names the owner's yes of 2026-12-24.
- **The appliance journey's time:** 931 s and 923 s of test in two GitHub runs, over the 900 s at which the notes ask for a split and under the packer's 1,068 s. A split is written and **not in the tree**, because only documents may change while the full run goes on: its visits, which no job can name, get a file of their own. It is in `d2f6e02c9`, taken back in `631d238e4`; it was never run. The next batch should take it.

## Gates (PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **GitHub**, read at 23:34Z. The full run on `66f1afd12` (51684533364) was still going: 223 jobs green, none red, among them shard 130, the appliance journey (455) and the customization fields browser job. The one before it, on `170bca64a` (51681299945), was cancelled with 210 green and 2 red: shard 130 (the robot test, cured in `66f1afd12`), and that browser job, one click on "Draft fields" that hung for 180 s. No cause was found for it; the same job was green on `ba06c2b80` and on `66f1afd12`.
- **PostgreSQL files here**, passed/failed: `whole-shop-rental` 1/0 (1,552 s, with much beside it), `tax-settings` 22/0, `tax-catalog` 44/0 on a cluster that sorts bytes (on en_US.UTF-8 its starter table comes in another order and 2 fail), `document-tax` 14/0, `document-tax-issue` 14/0, `prepaid-costs` 16/0, `ledger-recognition` 26/0, `customer-link-days` 10/0.
- `whole-shop-appliance` failed twice here, each time on a wait that ran out (180 s for a design, 20 s for a click) while this lane had too much running at once. Its green runs are GitHub's.
- Unit files that pin words, numbers or lists: 432 cases green, none red, then cut off by this lane before `part-pairs-3` and `part-pairs-4` ended.
- Typecheck, eslint on the files touched up to `ba06c2b80`, prettier on touched files, `regen-shared --check`, `pack-postgres-shards --check`, expected-red `validate` (6,889), `git diff --check`: clean. The page goldens' own file (`surface-data-binding`) 172/0 on PREPAID's join.

## Controls (74 new, 49 changed or re-pointed, 2 gone with T1's ruling)
- **Run red and restored on the joined tree here:** the four closed-part controls `link-days-closed-in-worker`, `prepaid-open-in-sign-in`, `prepaid-open-in-sql` (the fourth, `link-days-closed-in-sql`, was green before the break and its red half was still running when this was written); 32 of the 70 that moved to 0296: `t1-newest-wins-in-the-list`, `t1-newest-wins-for-one-code`, `t1-page-reads-closed`, `t1-ai-within-the-asker`, `t1-ai-group-right`, `t1-ai-one-company`, `tax-read-codes-at-date`, `tax-read-code-at-date`, `tax-read-codes-inactive`, `tax-read-code-inactive`, `tax-read-codes-tenant`, `tax-release-fence`, `tax-review-single-use`, `tax-review-digest`, `tax-review-principal`, `tax-code-write-grant`, `tax-registration-write-grant`, `tax-shared-code-tenant-wide`, `tax-company-scope`, `tax-registration-company-stored`, `tax-confirm-live-grant`, `tax-review-size`, `tax-read-codes-grant`, `tax-read-code-grant`, `tax-company-live-review`, `t1-void-frees-the-rate`, `tax2-round-once`, `tax2-declared-first`, `tax2-rate-at-point`, `tax2-exemption-unmatched`, `tax2-unregistered-recovers-zero`, `tax2-version-before-assessed`.
- **`ws1-billed-amount-not-taken-off`:** put in by hand on `170bca64a`, red for its declared words (1,400.00 drafted, not 400.00), then taken back by git; the green half is the plain run above, on the tree before SALES-TAX-T1. The first try stopped earlier, at a design that was not ready in 180 s, and proves nothing.
- **For GitHub, new:** all of SMALL-FIXES-269 (3), PREPAID-SPREAD-1 (12), LINK-DAYS-1 (16), WHOLE-SHOPS-1 (5), SALES-TAX-T1 (38).
- **For GitHub, changed or re-pointed:** ACCOUNTING-1-s1a-ii `ledger-put-capability`, `ledger-put-access`, `ledger-put-revision`, `ledger-put-policy`, `ledger-put-prior`, `ledger-put-books-started`, `ledger-put-kind`; BATCH-268 `batch-268-price-kind-open-in-sql`; DEFERRED-REVENUE-1 `revrec-total-differs`, `revrec-permission`, `revrec-binding-fail-closed`, `revrec-credit-stands`, `revrec-reachable`, `revrec-permission-review`, `revrec-entry-mismatch`, `revrec-preview-changed`; SIGN-SLOT-CUSTOMIZE-S2 `sign-slot-rerequest-new-consent`; TAX-2 all six `tax2-*` named above; TAX-EVIDENCE-1-s1 the 19 `tax-*` named above, `tax-starter-never-overwrites`, `tax-function-execute`, `tax-registration-date-iso`; TEMPLATE-1 `template-operation-floor-beside-rules`; WORK-LOG-1 `work-log-read-company-filter`; X14-CUSTOMER-LINKS-S1 `x14-one-redemption`, `x14-task-address`.
- Gone: `tax-version-strictly-increasing`, `tax-version-one-per-day` (the newest version wins now).

## Not verified
- The end of the full run. The other 38 controls of the 70 that moved with T1 (31 on `tax-settings`, 7 on `ledger-books-by-hand`), `batch-268-price-kind-open-in-sql`, the two `x14-*` and every other control above that is not named as run.
- Not run by this lane: the production build, the architecture suite, `semantic-gateways`, the page budget, `compile-perf-combined`, `owner-clicks-prepaid-costs`, `staff-open-kinds`, and SMALL-FIXES' and the older customer-link PostgreSQL files. All of them belong to the full run.
- LINK-DAYS-1's own record still says BUILDING in line 3; its lane had not closed it. A price in the hire contract's PDF is never read (WHOLE-SHOPS-1).

## For the owner, two sentences each
- **Small fixes.** A customer typed before the page is ready is found, and a refused archive says on the record's own page what to do first. Five tests that lied or broke at midnight are put right.
- **Costs paid ahead.** A bill for a year of insurance waits in its own account and is booked in equal months, each after your yes. It is closed on the real sign-in until you open it.
- **Links open for days.** A customer can have up to 14 days to accept or decline an estimate, with their own passkey each day. Also closed on the real sign-in until you open it.
- **Two whole businesses.** A hire shop and an appliance repair shop were set up from nothing by their owner's clicks alone, and their books balance. The test also shows what is still missing, first of all that a machine in repair can be hired out without a word.
- **Sales tax settings.** Rates, places and tax numbers can be entered, corrected while no bill uses them, and never changed behind a bill. There is no page for it yet; that comes next.

## Test it yourself
1. Book a machine on an order and press Archive on the order: its own page says to cancel the booking first, with the button.
2. In the local demo, make a supplier bill type with "Costs paid for several months", enter 1,200.00 for 12 months, issue it, and open the company: "Review Book the months that are due" shows 100.00.
3. Or run `node --import tsx --test test/postgres/prepaid-costs.test.ts` (three minutes).
