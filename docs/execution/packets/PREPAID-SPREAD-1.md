# PREPAID-SPREAD-1 — A cost paid for several months waits in an asset account and is booked month by month

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/PREPAID-SPREAD-1` from `origin/main` 28e63b0b0. Critical: money, one migration. Used by at least two trades: insurance of rented machines, yearly licences of a workshop. No trade word is in the code.

## Question for the owner (built as the brief says; nothing waits for it)
**Equal months, or by days?** ADR-0093 §4 knows one split, by days, which income uses: 1,200.00 for a year gives January 101.91 and February 92.06. The brief asks for 100.00 a month, and 333.33, 333.33, 333.34. So costs are equal months, with the same rounding (floor of the running total, so shares differ by one cent at most and odd cents fall inside the row), and income stays by days. *Recommended:* yes; the ADR then needs one sentence. The same question stands open for income (DEFERRED-REVENUE-1, ruling 1).

## What a person gets
- **A customization.** On the form "Issue posting" of a supplier bill with lines: "Costs paid for several months: wait in Prepaid expense" (or Other current asset). The assistant has the same choice (`spreadCosts`). The lines get "Cost from" and "Number of months". The account is the company's own active account of that kind; with two of one kind and none assigned, the issue is refused in words. The same for the cost account each month goes to.
- **The bill:** 1,200.00 goes to Prepaid. Before the yes, the review says "12 monthly shares, 2025-01 to 2025-12: 100.00 a month"; 100.00 over 12 is "8.33 or 8.34 a month, 100.00 in all" (8.33, 8.33, 8.34, four times over).
- **Each month,** on the company page, "Review Book the months that are due": one prepared entry, with every share named by bill and month. Nothing is booked before the yes. It is one entry with income over time, if the company has both.
- **Ending early:** when nothing is due, the same button lists the bills with months left. Choose one, read one entry for the whole rest, say yes. It is booked once, dated that day. "Reverse last recognition" takes it back, and the months return on their own days.
- **Voiding** a bill with booked months is refused and names each entry (day and amount) and the way out. With none booked it goes through, and no month comes after it.
- **A closed month** is refused in words before the yes. Close waits while a share is due.

## How
Income's engine (0198), not a second one: same tables, run, reversal, digest, right and Close guard. A row whose role is an expense is a cost, and its two sides are turned round. An early end keeps no state: it is a run that names one bill.
- Migration **0294** here, because the stream must have no gap; 0299 was reserved for me. The integrator renumbers. One new column (`ends_record_id`), no table. `ledger_recognition_review` has one more argument and the same one EXECUTE as before. No role, permission, account kind or wider grant.
- Reader **219**, only for a release with the choice. Shard 356. Both provisional.
- Closed in the real sign-in, in the worker and in the database (`staff_part_waits`): no form writes it, and no name opens it.

## Found on the way, older than this packet, and mended
1. **Nobody could open "Recognize revenue" by clicking.** The company page asked for its review without a company, so every person read "Access denied". Now the record is the company.
2. The two buttons lay over each other on that page (one narrow column each). Each has its own row now. This is the one change that a company without the part can see.
3. A run and a void of one document could wait for each other until the database ended one. The void now takes the rows first, as a run does.

## Company B
`company-rule-pins.json` moved in two of its five words. Both texts were printed and compared with main's. New are only: the optional `spreadCosts` in the assistant's schema of `declareOpenItemPosting`, and one sentence that explains it. B's release, prompt, offers and approver's text are the same bytes.

## Round 2, after the review (ACCEPT at c8ce1d09d)
Points 1 to 4 and 6 had a red test first; the tests of point 5 found the code right. Nothing else changed.
1. The words before the yes and in Customize tell the true shares (they said "the last 8.34", which adds up to 99.97).
2. Nothing due, nothing scheduled, a line below zero and a total that does not match are sentences, for costs and for income; they read "Access denied" or a code.
3. A credit note locks the rows of the invoice it names before it posts. A void at the same moment waits for it; before, the database ended one of the two.
4. The cost account is looked up when the bill is issued, so one bill does not stop the month's run and Close for the company.
5. New tests: two accounts of one kind; accounts changed or closed between the bill and a later month; no button, and no answer, for a person without the right.
6. A line with tax that is not claimed back is refused in a sentence of its own (first limit below).

Found by the wider unit run and mended, a round 1 gap: `merge-points-at` was red, because the new column `ends_record_id` had no answer for a merge of two records. It has one now (a posted run is history); no product code changed for it.

## Limits, listed
- **A bill line with non-recoverable tax cannot be spread:** the asset would hold cost plus tax, the months know the cost only. It is refused in words. This matters once tax on bills is joined.
- A second account added after the bill, with none assigned, still stops the month's run, in words, until one is assigned.
- Other refusals of a dated income line (no end, too many months, a role that is not income) still read "Access denied".
- A bill type that posts already cannot take the choice (as for income), and the ready bill forms do not offer it. An owner needs both before it can be opened in the sign-in.
- A supplier's credit does not lower the months that are left; a bill type with the choice is not offered for credit notes. End it early or reverse the months instead.
- A dated line that also names a job is refused by the ledger's one writer (as for income).
- The choice is between two kinds of account at design time, not an account on each bill.
- "Reverse last recognition" takes back the newest entry only, so other bills in it must be booked again.
- **Read, not run (income):** an invoice voided later, with a month before the void not recognized, seems to keep Close waiting while the page says nothing is due. Costs do not have this; income is unchanged. A ticket of its own.

## Controls
`test/evidence/PREPAID-SPREAD-1.expected-red.json`: nine, each red for its declared reason and restored: `prepaid-months-sum`, `-void-under-months`, `-voided-month-due`, `-month-before-its-day`, `-rest-twice`, `-closed-in-words`, `-open-in-sign-in`, `-open-in-sql`, `-older-reader`.
Re-pointed to 0294, because it restates their functions: six `revrec-*` of DEFERRED-REVENUE-1 and `batch-268-price-kind-open-in-sql`: all seven red and restored.
Round 2 adds three: `prepaid-words-are-the-shares`, `-credit-takes-rows-first` (red on the database's own deadlock count, 40P01), `-account-at-issue`. The new tests also die under `prepaid-months-sum`, `revrec-credit-stands` and `revrec-reachable`, which now declare them. All six red and restored, and this packet's five other PostgreSQL controls on the same file again.
Without a control of its own: that another company cannot end this bill (tested; two checks hold it, so removing one alone shows nothing).

## Gates
Round 2, same sandbox: `prepaid-costs` 15 of 15 (seven were red before), `ledger-recognition` 25 of 25 (two were red before), `owner-clicks-prepaid-costs` 1, `open-item-issue-apply` 37, `mirror-undo-locks` 30, `step-posting-locks` 26, `ledger-close` 23, `supplier-credit` 14, `open-item-taxed-posting` 10, `migrations` 10, `open-item-posting` 9, `open-item-payable-posting` 8, `engine-grants-explicit` 6, `open-item-issue-confirmation` 4, `application-grants` 4, `credit-invoice-after` 1, `staff-finished-goods-closed` 1, `posted-freeze` 1 (16 minutes alone; beside other suites it ran past its own 20-minute limit twice, and round 1's code passed only 7 seconds inside it here, so watch it on GitHub), 101 unit and integration files that name what changed (1,417 tests), 29 more that read the migrations or the snapshot (435 green, 3 red that need Docker and are red on main here too), typecheck, eslint, prettier, boundaries, `check:app-release`, schema snapshot, `regen-shared --check`, shard check, static check of all controls: green but for those three. The production build was not run again. The lines below are round 1.
In the sandbox, Node 22.22.2, PostgreSQL 16, the locked packages:
- New: `prepaid-costs` 10 of 10, `owner-clicks-prepaid-costs` 1 of 1 (a real browser, the deployed sign-in; the design is installed, everything after it is clicked), unit `prepaid-costs` 6 of 6.
- PostgreSQL around it, no failure: `ledger-recognition` 24, `ledger-close` 23, `open-item-posting` 9, `open-item-payable-posting` 8, `open-item-issue-apply` 37, `posted-freeze` 1, `mirror-undo-locks` 30, `stock-ledger-gates` 7, `migrations` 10, `application-grants` 4, `engine-grants-explicit` 6, `tenant-isolation` 2, `bill-clearing-history` 3, `standing-authority` 15, `staff-open-kinds` 1, `staff-finished-goods-closed` 1 (now also asks for this choice), `owner-clicks-part-purchase` 1.
- 66 unit, integration and web files that use what changed: 1,097 tests. One was red, the page goldens: compared, they differ only in the address of the stylesheet, and were taken again.
- Typecheck, production build, eslint, prettier, boundaries, `check:schema`, `check:app-release` (the shipped release is unchanged), `regen-shared --check`, shard check, static check of all controls: green.
- Architecture (four files): 56 green, 4 red that need Docker or are red on the base in earlier records too.
**Not verified:** full CI; the rest of the unit suite; `check:language-coverage` past the new shape and `check:reachability` (both need a full run); the choice clicked on the local demo's Customize page; a real company with both a customer invoice over time and a cost in one entry (tested with the invoice's row stored by hand); the size of the test databases.

## Test it yourself
1. `node --import tsx --test test/postgres/prepaid-costs.test.ts`: every figure above, one minute.
2. In the local demo, Customize: make a supplier bill type with lines, then "Issue posting", "Costs paid for several months", Prepaid expense; approve it.
3. Enter a bill dated last month: 1,200.00, cost from the first of last month, 12 months. Issue it.
4. Open the company, "Review Book the months that are due": 100.00. Confirm. Press it again: choose the bill, read 1,100.00, confirm.
5. Try to void the bill: it is refused and names both entries.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PREPAID-SPREAD-1","base":"28e63b0b0d555bd7920ac75118ccfedba4f8bd1a","head":"4f009d10c4625579e50f166121822a599a093c13","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/ledger-styles.ts","apps/web/src/plain-refusals.ts","apps/web/src/surface-runtime.ts","db/migrations/0294_prepaid_costs.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/execution/packets/PREPAID-SPREAD-1.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/posted-amounts.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/recognition.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/open-item-posting.ts","packages/customization/src/open-item-posting.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/ledger-capability-executor.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/staff-review-kinds.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BATCH-268.expected-red.json","test/evidence/DEFERRED-REVENUE-1.expected-red.json","test/evidence/PREPAID-SPREAD-1.expected-red.json","test/fixtures/company-rule-pins.json","test/fixtures/g2/language-conformance/decisions/PREPAID-SPREAD-1.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/open-item-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/ledger-recognition.test.ts","test/postgres/owner-clicks-prepaid-costs.test.ts","test/postgres/prepaid-costs.test.ts","test/postgres/staff-finished-goods-closed.test.ts","test/unit/learn-tour.test.ts","test/unit/line-host.test.ts","test/unit/merge-points-at.test.ts","test/unit/prepaid-costs.test.ts"],"symbols":[{"path":"packages/canonical-model/src/recognition.ts","name":"costSpreadSentence"},{"path":"packages/canonical-model/src/recognition.ts","name":"declaresCostSpread"},{"path":"packages/runtime/src/semantic-operation-gateway.ts","name":"SpreadEndChoiceNeeded"},{"path":"apps/web/src/surface-runtime.ts","name":"renderSpreadEndChoice"}]}
```
