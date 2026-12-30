Verdict: REVISE
9da94bb35df1123c9306fb5c3146c60dbfe2bc65

**The code of the join is sound; no change of code is a must.** REVISE is only for the words the owner says yes to. No new read is owed after that, and the full run need not wait for it. Read with git only; nothing was run. The pieces were not read again, except the two differences named under "Read here".

## Must (words in `BATCH-290.md`, before the owner is asked)
1. **The sentence on FIRST-STOCK-1 is not what the code does, and three pieces are missing from the list.**
   - The record says "the owner of a company ... may put its stock in the books for good". In `ledger_apply_stock_setup` it is **whoever may set up stock accounting** (`northstar.ledger:permission.stock_setup`, a person), not only the owner. It also leaves out that this works only once opening stock is switched on, that nobody, the owner included, sees an average cost or a stock value before the first such type, and that a role made after a rollback cannot get the read.
   - **Cure:** put in the whole text of `FIRST-STOCK-1.md`, "For the owner's yes". Ask the owner with that text.
   - Not in the table, though inside the batch: **BUTTON-FORMS-1** `274ca0cd1a`, **TOTALS-LINE-1** `93acb9a57b`, **TOTALS-ROOM-1** `58f299aeaa`. TOTALS-LINE-1 has a sentence of its own for the owner about who sees what.
   - **Cure:** three rows; wording below.

## Due when batch 289 (PR 393, read at 5345c15e1d) lands first
Git reports none of the first two. The record does not mention batch 289; it should.
1. **Migrations.** Both batches have 0408, 0409 and 0410 under different file names. Those of 290 become **0413, 0414, 0415**, with their tests, controls, comments, the record and the schema picture. By meaning they do not touch: neither batch states a function of the other again.
2. **Reader numbers of pages.** 289 has 294 (`OWN_PAGE`) and 300 (`OUTSIDE_VIEW`). 290 has 293 (`LAYOUT_TOTALS`), 294 (`PAPER_GAPS`, the same number) and 295 (`NEW_BESIDE`). `rungTable` refuses the double 294, but **not** 293 and 295: a program of batch 289 reads up to 300 and would take a design it cannot read. All three go above 300 (`scripts/renumber-rungs.mjs`). The numbers for actions and queries are free.
3. **`app-server.ts`, a text conflict.** Keep 289's one `frameSources` and give it `'self'` for `page.opensBeside` too. Keep 290's `frame-ancestors 'self'` for `besideForm`, and both conditions for the assistant (`!framed`, `!page.besideForm`). A second `frame-src` in one policy is ignored by the browser.
4. Other conflicts that need both sides: `link-start.ts` (`partnerCodes`, `recordCopies`, `newBeside` and `ownPages`), `linked-names.ts` (289 moved `placeToken` to `link-label.ts`; 290's has the partner in it, which must not be lost; `header` and `hops` are two parameters), `document-linked-names.ts`, `change-kinds/index.ts`, `new-change-kind.mjs`, `design-writes.test.ts`. The rest are lists and pins that are made anew.

## Shoulds
1. **A formula rule "before an action" silently becomes a rule at every save.** `validationMember` in `ai-draft.ts`: TOTALS-RULE-1 refuses `action` with `whenThen` and `atLeastOne`; FORMULAS-1's `formula` came beside it and drops `action` without a word. The assistant could so stop every save where one action was meant. Cure: add `'formula'` to that list, with one test. No harm to data, and a person sees the draft first.
2. On a map page of a company with "+ New", the policy already gets two `frame-src` today; the second does nothing. Point 3 above cures it.
3. **Taking FIRST-STOCK-1 out is more than "its merge commit, alone".** Later commits stand on it: reverting it now conflicts in 0408, the schema picture and `stock-setup-review.ts`. Its part in `batch-290-one-company` and the `stock_cost_owner` line in `standing-authority.test.ts` go too. Write this down, or do it once on a side branch if the answer may be no.
4. "Every new kind of change is refused in the real sign-in" is true, but three new things come with kinds that may already be opened: empty lines and order on a paper, a rule asked at an action, totals as columns. Harmless; one sentence.
5. COUNT-ORDER-2 asked for its time on 2,000 lines in the books, measured once at the join. The record has no figure.
6. A copy reads each line one by one to see whether it is part of a set, before the limit of 500 lines is asked. Ask the limit first.

## The owner's list, as it should read
- **To be asked: FIRST-STOCK-1.** The whole text named in the must. The only new right of the batch.
- **To know, no new right: TOTALS-LINE-1.** Totals stand as columns beside each line, and a total opens the records it counted. Who sees only their own records gets "See your own": the same total over the records they can open already, and the page says it is theirs alone.
- **BUTTON-FORMS-1:** every button's form looks like a record's form, and a link can open it filled in. Nothing happens before the person confirms.
- **TOTALS-ROOM-1:** larger totals fit; one that is too large is said and not cut.
- **Functions:** ten new inner ones (`stock_action_reads`, `stock_cost_before`, `stock_cost_brought`, `stock_cost_gone_needs`, `stock_cost_owner`, `stock_cost_query_reads`, `stock_cost_rolled_back`, `stock_gone_operations`, `stock_moved`, `stock_quantity_column`). None runs with its owner's rights, and nobody may call them from outside. One is gone (`stock_cost_source_gone`, no caller left). No new login, role, table, column, trigger or grant.
- The other rows of the table are right.

## Checked and right
- **Accepted heads.** Every piece is in the batch at the head its published review accepted. **Read here:** the last step of NEW-BESIDE-1 (after 6499a5d3b3) and TOTALS-ROOM-1, which have no published read; nothing wrong. COUNT-ORDER-2's step 3 (after ab762a6447) was accepted by the coordinator, as its branch notes.
- **Conflicts.** No side lost in the merges: stock sources, sums over own rows with the lock on totals, the end of a record with lines, limits, Excel beside scan, partner's codes in search, file and print, copy beside sets. No marks left.
- **Functions written whole again.** Compared with main in the schema picture: each has only its piece's lines, nothing of main is lost. 0410 is main's list of closed parts plus the lines for formulas, and the list in the program agrees. `stock_cost_owner` naming nobody when a design names no read is right, and is asked with a robot.
- **Order after main b4d5630f7b:** 0408 to 0410 follow 0407; all reader numbers are free and above main's.
- **The assistant's currency.** The condition is word for word that of e9552dd16f. Its own test on a made-up "Kite prize": an unknown code is refused, USD that nobody named is refused, USD that was named goes through.
- **FIRST-STOCK-1** is in, and the record says in its status line and in the text that it waits for the owner's answer. **The batch must not merge with it before that yes.**
- **RULE ZERO:** kept. No new code names a type, page or button; the joined test is a company of made-up types, with figures worked out by hand.
- **Controls:** all 8,752 entries with an original text find it exactly once in their file; no name is used twice. The four of the join name sensible claims.
