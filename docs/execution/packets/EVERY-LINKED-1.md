# EVERY-LINKED-1 — A finished record stays finished, and a line is billed in shares

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/EVERY-LINKED-1` from `packet/BATCH-263` (088454c48), with `packet/BILLED-CHARGE-1` and `packet/MANY-MAKERS-1` merged. Critical: money, who may finish a record, locks. Released from the hold by the owner on 2026-12-23 for this gap only. No permission, role, grant to a person, ledger account, tax rule or dependency. Migration 0274 (after MANY-MAKERS-1's 0272 and 0273), reader 198 in the actions' and in the pages' family.
Trades: a workshop that bills a made-to-order job section by section, a repair shop with a long job, a rental company with a fitting-out before the hire. No industry word is in the code.

## Found first
- "Every linked record is in one of these stages" stands (FACTS-1 `linkedHereIn`; GREEN-TAG-1 `linesIn`): used, not built again. "No record in this stage" is said by ticking the other stages: not built.
- Missing: a task saved one moment after Close left a closed job with an open task, also when the two race.
- The Bill button billed a line whole, once. Shares went into that button and its claims, not beside it.

## Part 1: "Keep it so" on an action's rule (`stays`)
1. A job is closed only when every task that links to it is Done: the refusal names the first ones and how many more; no task at all does not block, and the form says so. Made by clicking on Customize's own form, refused by clicking Close.
2. While a job stands in a stage it can only come to through that action, no write brings a task or a line of it outside the wanted stages: made, reopened, brought back, stepped, linked, an answer changed. The compiler works these stages out. The words name neither the job nor its stage.
3. What was open **before** the rule came is not trapped: it is noted on, moved on, finished.
4. The writer reads the job `FOR SHARE` after its own write (`FOR NO KEY UPDATE` where its own step writes the job; several jobs in ID order). Close holds the job from its write to its commit. So Close sees the task, or the task waits and is refused.
5. Merging two jobs cannot bring an open task onto a closed one: a job that is open, or that an open task names, is not merged (MERGE-RECORDS-1; tested here for both), and a merge moves no task to another job.
6. "Reopen both", which takes the job back in the same press, is let through. An action that goes round the rule to the same stage is said to the approver.

## Part 2: a line billed in shares (`share` on the Bill button's lines)
1. **The phase is a line** with an agreed amount and, if wanted, an agreed deposit; a phase that is a record of its own carries one line. The percent is typed **at the press** ("up to how many percent"), never on the source line.
2. A bill takes agreed × percent, half a cent up, less what the live bills of the line charge. 10,000.00: 4,000.00 at 40 %, then 6,000.00 at 100 %. 100.00 at 33.3333, 66.6667 and 100 %: 33.33, 33.34, 33.33. Deposit 2,000.00: 800.00, then 1,200.00.
3. **Frozen.** Each claim keeps the STEP it billed (40, then 60), where it starts, the agreed amount, its cents and its deposit part; the database refuses any change. So a void in any order gives back exactly its own.
4. **Never above 100 %, over all buttons and kinds of bill.** What is billed is summed by source line. Under the line's lock (0262) the database refuses a share that does not start where the others end, shares above 100 % or the agreed amount or deposit, and a line billed whole beside shares, in both orders. The supply key keeps its first parts; `share:<bill line>` stands last.
5. **One customer, one currency.** The rest of a line goes to the customer and is in the currency of what is billed of it. The press refuses in words that name the bill, and the database refuses it for every caller; a void frees it. A customer who was merged into another one is the same customer (0274 follows the merge); a record that still names the old one is told to set the customer of now. The page never adds two currencies.
6. Refused in words: above 100 %, below what is billed, a changed agreed amount or deposit that the bills exceed (never a negative step), a deposit below zero or above the agreed amount; a step that comes to 0.00 is said. A share on a draft is "removed from" it, a share on an issued bill is "voided".
7. Between the press and Issue: another percent drafts the same share again; a changed agreed amount, or an amount typed over on the draft, is not issued.
8. **What is not billed stays in sight:** Close and Issue pages say CAD 6,000.00 after 4,000.00 of 10,000.00; the page of the record says percent, amount, what is left, what is on a draft. Two customers are not merged while a part of a line is still to bill. A line billed the other way before a design changed (whole, or in shares) keeps its true rest. Who may not read every kind of bill the figures come from is told none of them; the same where a bill is of a kind the application no longer has.
9. **A credit note** gives no share back; the page says "CAD 1,000.00 of it was credited" and that charging it again takes a line of its own.
10. **The deposit** is a figure on the bill, not a line of it (tax, no new account). **Taking it off is a person's second yes:** Apply on the customer's payment. The page says "deposit to take off this bill CAD 800.00; money really applied to it so far CAD 0.00, and credits of CAD 1,000.00, which are no deposit", and how. Only payments count as money, never a credit note; who may not read payments is told so. Nothing is applied by itself.
11. **"Bill lines" without a lock is closed** (from the review of BILLED-CHARGE-1): what was billed of a line on an issued invoice cannot change and the line is not archived, for every design; other fields are free; every issued invoice of it is named; a void frees it. A table without a company column is compared too, and a type that cannot be looked at is never "nothing changed".

## Decisions
- A second button onto another kind of bill for the same lines stays refused by Customize (MANY-MAKERS-1), except when both bill shares: they add up.
- Shares are not offered for lines that take stock or for documents with calculated prices.
- The currency of a deposit is the record's own, so none can be typed in another one. If the record's currency is changed after a bill, nothing more is billed until it is set back or the bills are void, and the page says so.
- Merging two customers now also counts a line billed WHOLE as open when its amount was raised after Issue: the rest was never billed. This reaches every app with "Bill lines", not only those with shares.
- "A total over records a button made" is closed without a second stored figure: the claims are "billed so far".
- The bill line says "40 % of 10,000.00" and no longer from which percent to which: after a void that would be untrue.

## For the join
- **`priced-supply`: found, and cured by MANY-MAKERS-1's 369d6ddef.** Red from its 0273 on: in the unit file "a priced bill takes its own reader rung; another bill keeps its rung"; on PostgreSQL "Bill takes a discount once onto a priced invoice, and the journal equals the page" and "a press never takes a line off a draft without saying so, on the page and in the receipt", all three with "Lines are billed by Bill onto priced invoice already, onto another type of invoice, and a line is billed once."; and "the result decides: a line is billed at the amount the owner chose, or not at all" with "A on mixed_order ... is already billed on the draft priced invoice of CAD 90.00". Its fixture billed one line table onto two types of invoice. A join that holds b6f8fcf4b must hold 369d6ddef too. On the merged tree: unit 30/0 (with `step-edges`), PostgreSQL 4/0.
- 0274 restates `open_item_supply_lines`, `open_item_billed_whole`, `open_item_billed_twice` (0273), `open_item_supplied_forward` and `open_item_supplied_by_key_prefix` (0262): it must stay after them, and a later packet that replaces one must carry the shares. Controls of older packets on these functions point at 0274.
- With these tests there are 305 PostgreSQL shards; above 301 `test-reachability` refuses the evidence batch (more than 32). `pack-postgres-shards --repack` gives 301, but moves nearly every file: left to the join.

## Controls (`test/evidence/EVERY-LINKED-1.expected-red.json`)
Each of the 23 was run red for its declared reason and restored on PostgreSQL or, for three, without a database:
- **Amounts:** `el-earlier-bills-not-taken-off`, `el-deposit-above-agreed`, `el-above-the-caps` (the database asked past every press), `el-figures-not-frozen`.
- **Billed twice:** `el-one-share-by-two-buttons`, `el-whole-beside-share`, `el-free-line-archived`.
- **Crossed:** `el-shares-of-another-company`, `el-two-currencies`, `el-two-customers`, `el-press-other-party`, `el-merged-customer-forgotten`.
- **Untrue or lost figures:** `el-credit-as-deposit`, `el-deposit-called-used`, `el-credit-not-said`, `el-rest-lost-from-sight`, `el-merged-while-open`, `el-hidden-bill-told`.
- **An older release:** `el-older-runtime-shares`.
- **Closed jobs:** `el-open-task-made`, `el-finished-task-reopened`, `el-reopened-by-a-race`, `el-old-task-trapped`.
- Older controls this packet moved, run again: `bc1-archived-billed-twice`, `merge-bill-button-lines`. Only pointed at the new text, not run: `taken-returned-then-shipped-again`, `taken-billed-other-way`, `mm-line-on-two-types`, `owner-bill-picker`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- **PostgreSQL, tests passed/failed:** `billed-shares` 14/0, `billed-shares-buttons` 9/0, `billed-shares-money` 1/0, `record-stays` 12/0, `merge-owed` 6/0, `docgen-bill` 21/0 on the code after round 1. Before it: `billed-charge` 10/0, `many-makers` 14/0, `many-makers-linked` 12/0, `docgen-raise` 27/0, `bill-taken` 23/0, `bill-taken-credits` 12/0, `bill-taken-drafts` 1/0, `taken-claims` 10/0, `taken-stages` 2/0, `bill-stages` 22/0, `builder-line-billing` 4/0, `credit-invoice-lines` 1/0, `guard-move` 7/0, `invoice-words` 19/0, `invoice-words-link` 1/0, `merge-taken` 1/0, `record-facts-linked` 6/0, `owner-clicks-bill-stages` 1/0.
- **Unit:** eleven touched files, 281/0. **Architecture:** all that name this code; red only for the cases that need a real docker (red on the untouched base too) and the shard number above.
- **Without the new choices no byte changes:** the release digests of two companies (a job with facts; three trades in one, 23 artifacts each) equal those of 088454c48.
- Clean: typecheck, eslint and prettier on touched files, `regen-shared --check`, `check:boundaries`, `check:app-release`, `check:language-coverage`, expected-red `validate`. Both schema snapshots were generated again.

## Not verified
Full CI, `check:schema`, the browser specs, the rest billed after a real merge (the tests write what a merge leaves), a hand-written operation that sets a link onto a closed job (Customize makes none; it meets the same check), the share boxes on a phone, a line with some tens of bills.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH; node --import tsx --test test/postgres/billed-shares.test.ts` (about four minutes), `billed-shares-money`, `billed-shares-buttons`, `record-stays`.
2. In Customize, "Bill lines": choose a line amount "in shares, up to a percent typed each time", with a deposit. On a record with a line of 10,000.00 press the button, type 40, confirm: the bill says 4,000.00. Issue it. The record says "Billed so far 40 %". Press again with 100: 6,000.00. Press a third time: nothing is left.
3. In Customize, "Job waits for every Task record": choose Close, tick Done and "Keep it so". Close a job with an open task: refused, with its name. Finish the task, close, then add a task: refused.
