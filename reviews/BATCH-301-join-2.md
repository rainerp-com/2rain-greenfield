Verdict: REVISE
981f10969d31bba67ba3b436fc6e2f8c5ac56b2f

Read with git only: the difference from 86b755dc32, without what main has by itself. Each merge against what git alone would have made of it, every commit that is no merge, five pictures of the database side by side by script (the common base, main, 299, 300, the first read) with this one, all controls by script. I ran nothing; I looked at the named tests that GitHub is running on this very commit (run 52924765619, still under way when I wrote this).

Money, keys, rights and what is closed are sound: I found nothing there. The one must about the program is the way of an older company to the new version. It comes from batch 299 and stood on the board since 04:04 (`finding-red-inside-299`, point 1); the record does not name it.

## Musts
1. **A company that still has the Tasks of the books on its page can never take this version, and can change nothing in Customize any more.**
   - What happens: such a company is told "press Keep these buttons" before it may take the new version, and until then every other change is refused ("pending platform upgrade"). That press is refused now: `COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE` for `northstar.app:permission.bookkeeping_currency_account` and the others of its kind. So there is no way forward and none around it. Seen on GitHub on this commit: `test/postgres/books-parts-older.test.ts`, both companies.
   - Why: `apps/web/release/current-policy-bindings.json` got six rights of currencies. `CustomizationService.#compileNext` hands the compiler the list of rights of the NEW version, also for this one change, which is made on the OLD design. The old design does not declare the six, and the compiler refuses a list that names a right the design does not have. Until now no right had come since, so nobody met it. Every later new right would do the same.
   - Cure: for the change that goes ahead of a new version (`onlyKeepsActs`, on a base that is not the current one), and for no other, cut the list to the rights the resulting design declares; `narrowAcknowledgementToDeclared` does that already for history. Keep the cut list with the draft (`compiler_acknowledgement`), because approving and publishing make the change again from what was kept. Do not mark the six `compatibleExtension` and do not loosen the check for ordinary changes: a right that is declared and bound to nothing must still be refused.
   - Proof: that test green as it stands, for both companies and also gone back, and a control that takes the cut away.
2. **Four more places are red on this commit. By reading they are the tests' own arrangement, not the program; but the order is "merge when the full run is green".** Cure each without asking less:
   - `books-parts-older`, third case "the acts and statements looked at are all there are": the seven acts of currencies are in `BOOKS_ACTS` and not in its list. They never were Tasks. Name them apart, by hand, and keep the 24 as they are.
   - `books-ease-written`, "two open statements on one account, each in its own currency": the answer is 422, "Set up USD as another currency first". The test has to set USD up (`useOtherCurrencies`), then ask everything it asks today.
   - `books-ease-jobs` and `ai-five-together`: `CUSTOMIZE_POPUP_CONFLICT`. `withAllParts` puts every part of every engine on the company page; with "Other currencies" that page seems to be at its 32 buttons, and the test's own no longer goes on. Leave the part the test does not need off its page. Do not raise `MOST_IN_A_PLACE`.

## Shoulds
1. **The owner's list LIVE is shorter than that of batch 300, which it takes the place of.** Left out: "what was chosen before" may go by a date of the company's own and no longer by a field above that this person is not shown; the two ready roles are offered in the real sign-in wherever the boxes of a role were opened (the record names them "as data" only); "Save draft" on the approval form says so when a change went live meanwhile. All three are told in `BATCH-300.md`. Cure: the three sentences.
2. **The record does not name the red tests of must 1 and 2.** "Checked in the lane" names no red test of 299, though the note was there. Cure: name them with their cure.
3. In `semantic-operation-gateway.ts` the new `insideSteps` stands between `recordCompanies` and its explanation, so the sentence on "the companies in which a record stands" now explains the wrong one. Move it by one line.

## What the handoff asked
**The short look.**
- `row-make.ts`: right. The worth of a journal with marks, one without, and a step a posting rule posts are each read before the yes, and the yes is compared with them again inside the press. Many rows, and a run of the AI, stop on the same words, so nothing is booked at a rate nobody read. Taking back goes at the old worth. The two looks (`previewMoveWarnings`, `previewRuleWorth`) now read in the transaction of the press, where the new record stands; outside a press nothing changes for them.
- `insideSteps`: right. It only leaves out a question that cannot be asked in a transaction that is over. For a row of a job over many records it leaves the question out too, but such a row then goes alone through the ordinary door, which asks it and says "denied" as before.
- `ledger_boundary_access`: right, and should 2 of the read of 300 with it. The box lets the closing pass whatever a design calls it, in this company alone; opening again stays shut; "not for these roles" is asked of the closing itself. `closing-by-name` proves it with the two names swapped, in the database and through the program.
- `online-payment-book.ts`: right. Warnings and worth are both collected in the look that is undone, stand before the yes, and are compared behind the locks. A payment in the money of the books, with no warning, is not tried beforehand.

**The shoulds of the first read: all three done.** (1) Cases for all back, several in one press, the fee in dollars, back after the payout, by a person who posts no journal; the sentence on the gain that goes back too. I followed the figures: they come out, and what the two rates differ by waits at 0.00 dollars for the end of the month. (2) The words on the mail worker. (3) The map of the kernel has the row for asking for a payment online.

**The database.** No function lost a line it should keep. `bank_match_undo` holds both `bank.lineBooked` and `currency_takes_back`; `ledger_source_lines` and `_balances` hold the home columns and `enable_nestloop = off`; the lists of closed parts hold the rows of every side. `bank_paper_part` and `bank_counts_twice` keep currencies apart, which only refuses where it must. The only things that stand in none of the sides are six guards against robots, all rightly: whatever writes those columns names a person or nobody.

**Opened without being named: nothing beyond should 1.** The new kinds, parts and boxes are closed in the program and in the database, alone and in a set. The real sign-in is given no mail app, payment service, reader of papers or model for guesses. `readySets` is handed on in the local application only.

**Rights.** The counts are right: 39 new tables, all held by row security, no login with a right on one; three logins; no function open to everybody, every one with the owner's rights has its fixed search path. By script I count 130 new functions a login may call against 129 in the record: the one is `bulk_job_undo`, an old one with an argument more.

**Tests and controls.** All 9,620 controls quote text that stands exactly once. No control is gone but the 42 of the old card connection, none names fewer cases than before. No test case is gone but those of the card and two that had to ask something else (another currency than that of the books is refused; a line is tried once for the company's warning). No limit raised, no skip added. The jobs of the full run are the same 41, and every PostgreSQL group stands in it.

## For the next read
Only the difference that cures must 1, and that the tests of must 2 ask as much as before.

## What I could not check
Whether the older company gets all the way to the new version once the first refusal is gone: the test stops there today. What the rest of the PostgreSQL and browser suites says: that is the full run's.
