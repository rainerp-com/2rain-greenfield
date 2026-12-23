Verdict: ACCEPT
9c91538cc34e85fbbcb1fa65002dd2a75dcbd528

Independent join review of batch 261 (SERVICE-DUE-1, READ-RIGHT-1, FREIGHT-COST-1, RETURN-CREDIT-1 with BILL-TAKEN-1, INVOICE-WORDS-1, on packet/BATCH-260 395444452). The tip b6ec2c682 is an empty commit on top, the same tree, so the verdict holds there. The pieces were not reviewed again. By reading, by scripts over both parents of each merge, and by pure functions; no database, no browser.

**No silent defect found: no wrong amount, no wider right, no lost code, test or control. Four older controls will fail on GitHub (part 1): loud, but repair them before the controls are run.**

## 1. Must be done before the controls run: four controls that now stop a test they do not declare
The control runner refuses a red test that the entry does not name. In each case one piece's control also stops a test that another piece added. Found by reading; run each once. Smallest fix for all four: name the new test in `kills`, with its message. No product code changes, nothing is weakened.

1. **`taken-credit-frees-its-quantity`** (BILL-TAKEN-1, runs the whole of `bill-taken-credits`). It also stops "INVOICE-WORDS-1: words on a line taken off because its goods came back are quoted once, as gone". That test plays the same story as the declared "a refused press takes off a draft whose own goods came back": 7 billed for 35.00, 2 back and credited, 3 more drafted, 1 and 1 back. With the control something is drafted, and it asserts `refused.drafted` is 0. That assertion has no message: give it one.
2. **`return-credit-draft-that-cannot-be-issued`** (RETURN-CREDIT-1). Its `namePattern` is the parent test, so all its steps run, the same INVOICE-WORDS-1 step too: the press is refused instead of taking the line off.
3. **`cos1-issue-keeps-record`** (COST-OBJECT-SOURCES-1, whole `stock-issue-cost-object`). It also stops "FREIGHT-COST-1: a later cost of the goods taken counts on the record they were taken for": the take's 15.00 is no longer on the job, so parts show 6.00, not 21.00. Message: `the later cost did not reach the record`.
4. **`bc9-list-writes-over-a-person`** (BILL-AT-CAP-1, whole `ready-to-bill`). It also stops "INVOICE-WORDS-1: corrected words are no change of a draft": its last lines set the amount to 1 by hand and expect "Not billed from here"; with the control the row stands under "Due now".

Looked at in the same way and not hit: the other 7 of BILL-TAKEN-1 on `bill-taken-credits`, `bc8`, 7 `htb-*` on `time-billing`, 5 `merge-*` on `merge-owed`, `cos1-return-same-record`, `cos1-panel-once`, `cos1-panel-not-included`, `cos2-put-back-not-counted`. The 5 unpatterned ones on `inventory-valuation` I RAN on a copy: each red exactly as declared.

## 2. Numbers
- **Readers:** every number from 135 up is held by one name. 179 due again, 180 stock cost, 181 credit quantity, 182 credit button, 183 billed by what was taken, 184 words. Each is registered in its family and raised by the compiler; a runtime of this tree accepts all up to 184.
- **Migrations:** 0260, 0261 stock_cost_additions, 0262 supplied_quantity_claims, each byte for byte its piece's own text; no older copy (0243, 0255, 0261_supplied) came along. No function is stated again or wrapped by both, so the order is free. 61 controls name 0261, 12 name 0262. No older control changes a dead text: every older body a control touches is still live, under its new name where it was renamed.
- **Schema snapshot:** compared entry by entry in all 19 lists: exactly 260 plus each piece's own, nothing missing, extra or double, and what 260 had stands in 260's order.
- Shards: 634 files in 285, `pack --check` and `regen --check` clean; tables 329, CLASSIFIED 1785.

## 3. Lost, weakened, doubled
Every added line of every parent compared with the result: what is missing is renumbered or was replaced on purpose. No test file and no test title of any parent is missing. Controls: 6,011 = 5,794 of batch 260 and 217 new (50 freight, 49 bill taken, 42 due, 38 return credit, 29 words, 8 read right, 1 of the batch); no name twice, none missing, each original text once in its file.

## 4. Join notes, one by one
| Note | Answer |
|---|---|
| 179; 0261 and 180; 0262 and 181 to 183; 184 | done, see 2 |
| FREIGHT: the sentence begins "For freight or another extra cost:" | done, `ordered-for-cost.ts:169`; test `stock-cost-for-record.test.ts:210`, walked to its end |
| FREIGHT: its `stock_cost_reads` in READ-RIGHT-1's list of SQL places; stale places of its record; shard packed; 329 tables; both sides of the change-kind lists, `block-pairs`, AI-COVERAGE | done |
| FREIGHT: one test that asks SQL and TypeScript who may read, for every type | not done (a suggestion). `stock_cost_reads` (0261:1159) and `recordReadQuery` read alike today. List it |
| READ-RIGHT: the shared rule in `docgen-credit`, `docgen-taken`, `readableRecordTypes` | done, `docgen-credit.ts:94`, `docgen-taken.ts:199`, `press-notes.ts` |
| RETURN-CREDIT: the owed sentence, one and two reductions | done, `taken-billing-words.ts` `usedAmountSentence`, `return-credit-plan.ts` ~1377; tests in `return-credit-one-draft` (page and review, played to 0 owed: 10.00 and 6.00) and the unit walk; control `batch-261-later-goods-told` |
| RETURN-CREDIT: `reviewed.table` kept; both sides of `plain-refusals` and the executor's imports | done, `surface-composition.ts:5890` |
| INVOICE-WORDS: writes that raise a billed line's revision without a change document | looked at, none, see 5 |
| INVOICE-WORDS: `bill-stages` expects its sentence; two controls re-pointed | done |
| SERVICE-DUE small point: judge each plan line by itself in a merge | NOT done, `due-merge.ts` `compare`. It refuses too much, never too little. List it |
| `ue1-back-before-out` made certain (10 pairs) | done, 9fb16ffce |
| 260's red tests merged; the Add form named | done; 260 has moved once more, see 6 |
| Notes on GREEN-TAG-1, STEPS-1, BOOKING-EDGES-1, FACTS-1 | not needed here (262) |
| Record `BATCH-261.md` | not there yet; what it must hold is in 6 |

## 5. Where two pieces meet
- **Freight and invoice words.** Freight writes to its own tables and the ledger only and locks the supplier bill for reading; no order line and no customer invoice line gets a new revision. A stored total raises the header, never a line. So "First four weeks" typed on a draft stays, and Issue goes through.
- **Freight and goods sent back.** 10 in at 8.00, 12.00 freight, 2 sold and back: the customer's credit is the billed price (from the claim), whatever the cost; the goods come back at the cost they left with. Goods back to the supplier leave at their own cents, the freight stays on the rest, and the page says so.
- **Credit and corrected words.** The credit reads the claim (quantity, amount) and the order line, not the words or the revision of the invoice line. The words carried over are stored inside the claim's first source as a digest and disturb no reader of it. The credit names the product, not the corrected words: right, it is about what came back.
- **Who may read.** Credits, bills by slip and freight ask the same read (the one the create reads back). One spelled `_get` is left, in `supplied-line-words.ts:356` (INVOICE-WORDS-1): the same answer, but it is not in READ-RIGHT-1's list. Add it there.
- **Service due.** Archived records are left out; a merge that would lose a reading, a follow-up or a first figure is refused by name; in the merge both this reason and the owed credits of RETURN-CREDIT-1 stand and are looked at again at the confirmation.
- **Lock order (ADR-0094 point 9, existing line before header).** Held: `keepTypedWords` locks the old lines before `writeSuppliedDraft` takes the header; the credit button locks the record, then the invoices, and no line after them; freight takes the bill, the items, the books and no line. A merge against a press has its own two-connection test.
- **Add form.** Only RETURN-CREDIT-1 adds a box there. It shows only when a credit note takes back lines of the invoice; the owner in `owner-clicks-add-boxes` has none, so its count of one stays right. Freight's box is on the form for supplier bills.
- **Nothing stricter for a live design:** the new compile checks look at the new blocks only.

## 6. Small points and what the record must say
1. Merge packet/BATCH-260 22f2e7c9f (two clicked tests find Chrome). The clicked tests this batch adds already ask for `/usr/bin/google-chrome`: `due-again-clicks:47`, `invoice-words:285`, `happened-world:404`.
2. The unit walk of RETURN-CREDIT admits fewer than 120 of 6,000 stories that end too low and says "listed in BATCH-261's record" (`return-credit.test.ts:1091`). Write both ways there, with figures.
3. List: the merge of two machines (above), the SQL and TypeScript rule without a common test, BILL-TAKEN-1's `unnamedTakenTotal` asked of recorded changes too (262 puts `!recorded` before it).
4. Stale words: `INVOICE-WORDS-1.md:69` "RETURN-CREDIT-1's 0261 is the one" (0262); `BILL-TAKEN-1.md:43` "(provisional)".
5. TOTALS-SHOWN: run once a list total over an item's cost for a person without the cost right, now that freight is in that cost.
6. Controls for GitHub: all 217 new ones, the re-pointed ones, and the four of part 1 with the files they share.

## 7. Not verified
Nothing ran on PostgreSQL or in a browser; no typecheck, no build, no full suite. The four controls of part 1 are by reading. I searched for new test TITLES under old controls; an old test that only got a new assertion was not searched. Pure unit files I ran in a copy: 12 were started; no failure but one, "the box adds a number and a button…" in `return-credit.test.ts`, which my copy's linked packages caused (a child process may not read `zod` outside the tree). The run was cut off by the restart, so some of `invoice-words`, `stored-release-reads` and `customization-ai-draft-gates` never ended. Two people at one moment were read, not tried.
