Verdict: ACCEPT
3b1593fff5a6eb0ee8a59c4df883da04a05ef031

INTERCO-BILL-1, the difference since my code review of 19490c3cc (REVISE, claude/review-INTERCO-BILL-1-code, 920eb8326): cf1751669, 46dcfb9b7, 3b1593fff, and what the merge ff73746ed made of the lane's own files. What that merge brings from BUTTON-ACTS-1 and BATCH-281 is not read here. Git reads only: I ran no test, gate or control. This file replaces the design read of c48eef588 (e747ae865), whose four points are cured.

## 1. P1 is closed
- **`owedOnDay`.** `intercompany_bill_between` (`0380:328-342`) takes the two companies, asks the rights once for each pair of types, and has no limit. Every link of that pair or NULL. A type that left the part, or that may not be read, gives NULL. The accounts it then adds from (`open-accounts.ts`) also answer whole or not at all: too many rows, a customer that is not visible or an item without a number is another kind of answer, and `owedOnDay` makes null of it.
- **One company only.** Who may not read the books of both gets NULL, and the same NULL whether there are links or none, so it tells nothing.
- **An empty list** now means one thing: this person reads both books and nothing of a linked paper was open that day.
- **Days before a bill was made again** count the old bill too: replaced links are in it (filed last time, cured).
- **`pairs`** counts one more than the limit before anything is left out. `more` is true above the limit, for a type that is gone and for a company that is not theirs; the provider adds what it left out itself. Who holds none of the other companies reads "none, and no more".
- **Lost answer.** The form's key finds what it made, also when that bill was removed, voided or replaced since. Inside an open list a refusal after the first row is thrown, and a review there is refused.
- Two more controls, both on the real guard; the case with three companies is tested both ways.

## 2. The two entries
**Make the bill at the other company** (`own-company-bill-step.ts`, `step-catalog.ts`)
- Rights at EVERY press (shown, read, yes): the two create rights in the company that is answered; then `offer`: the invoice and its lines whole in the selling company, the bill and its lines to read and make in the buying one. The database asks both again when it links.
- Another company than the named one, a customer who is none of ours, and no right all give the same sentence and the same reason. The company is offered, and named, only to who passes all of it.
- Before the yes: company, supplier, reference, dates, every line with its amount, total and currency, what the design fills in, what was credited already, and that goods moved between the companies would be owed twice. The yes is compared with that, and the draft again inside the transaction.
**This is our own company**
- The right to set up the books is asked in the company answered, at every press; the other company is offered only to who may read its books, and the database asks both once more under both company rows.
- It shows who stood for that company and who will. A naming somebody else made meanwhile is refused, not overwritten.
**Shut to everything else (points 14 and 24).** Both are of the family `engine`: no operation, so no step of another act can name them. Neither carries `proposable`, so no company rule. Nothing on this tree runs an engine's entry in an import. The two triggers refuse a naming or a bill by a robot. Neither pays, posts or sends, so `onlyByYes` is rightly absent.
**Real sign-in.** The gateway is now also composed there. It stays shut by the design: `declareOwnCompanyBills` is in the list that waits for its own review, and a button on an engine's act is refused by 0378.

## 3. RULE ZERO
No page, panel or list of its own. In `apps` the difference is one general thing: a record that an act names may carry its own company, so its link opens there; any act may use it. The buttons are written as ordinary saved design, once, and a company that changed or took one off keeps its choice. A button of a type a company made up is pressed in the test.

## The merge
0379 is the old 0363 to the byte. 0380 is the old 0364 with one comment changed, then the two entries. Reader 273 is free. The restore question and the merge guard still stand where they stood. All controls name the new file.

## Filed (no round)
- The record is behind the code: status "the screen waits", "nothing can be clicked yet", ENGINE_ACTIONS, 0363, 0364 and 268; no proof of the runs since 19490c3cc, nor the time for 200 links; no table "Blocks that exist near this one". Bring it up to date before the join.
- The entry's lock key is `intercompany-bill:<invoice>`; the database's holds customer and environment too. Contract 2 takes keys before records, a single press takes the companies first and then the key. For TICK-ACT-1: one text and one order, or a list and a single press can wait on each other (a try again, nothing wrong is written).
- Every page of an invoice asks the whole offer to draw its button. Measure it on a large design.
- The time bound of the 200-link test is 15 s for both reads: wide for one page.

## For the join of batch 282
- `companies_taxed` comes from two packets: keep ONE. If INTERCO-STOCK-1 joins first, 0379 goes. Migration, reader and shard numbers are provisional.
- `owedOnDay` null reads "not taken out", never 0.00. Take the smaller of the two sides out and name the rest.
- Test: 314.00 with a draft bill, with an issued bill, after a credit of 14.00 on one side and on both.
