Verdict: REVISE
8e4a81bbe741b496a50f2c06071d0471686ea3a9

Read with git only; nothing was run, so "green" and "red" below are what the texts say. Both bases are contained; only this packet's own part was read (18 commits, 46 files). All examples are invented. The shape, the signs, the rights to the list, the locks and the functions said anew are right. The three musts are small. They lie in four functions of 0414 (`bank_paper_booked`, `bank_type_posts`, `bank_entry_counts`, `bank_counts_twice`) and in what a holder is told.

## Musts

**1. A slip that is turned back and posted again becomes a cost twice, and nobody is told.** `0414:251`: if a record has entries and all of them were turned back, `bank_paper_booked` says "nothing". That is true of a voided bill. It is not true of a type with a posting rule: there "turn back, put right, post again" is the ordinary way to correct (`0210:533`, the next ordinal).
*How it goes wrong:* a slip is posted with a wrong amount, 69.40, entry 212. The line is 96.40, and the bookkeeper books it by hand, entry 214. The match is refused: "take one of them back". They turn the slip back (213). Now the match goes through and the slip stays on the line. Next week somebody puts the slip right and posts it: entry 216, 96.40. Fuel is 192.80 for one purchase of 96.40. Neither the tie nor the match is asked again. The same happens if the slip is tied after 213.
*Cure:* where nothing of the record stands any more, answer `will` as long as its type still posts and the record can be posted again (last entry `postingRule.reverse`); keep "nothing" for a void. *Test and control:* post, turn back, match by hand: refused with the paper on the line; take the paper off: goes through. And a voided bill beside a hand booking: goes through.

**2. Right bookings are refused as "twice".** Four ways:
- *Two slips on one line.* Slips of 60.00 (entry 212) and 36.40 (entry 214) are both on the line of 96.40, and both posted on the card. Matching the line with 212 and 214, as BANK-MATCH-1 allows, is refused: seen from the first slip, 214 is "something else" (`0414:257-264`, trigger `:266`). In the other order the second tie is refused.
- *A slip and a tip.* Slip 90.00 (212) and a tip of 6.40 booked by hand (215) make up the line of 96.40. Refused, though nothing counts twice. The same with a paid bill and a small cost beside its payment.
- *A cost that was owed and is now paid.* A company's own type posts insurance 300.00 against "Costs still owed" (212). The bank line of 300.00 is matched with the entry that pays it, "Costs still owed" against the bank (230). `bank_entry_counts` (`:228`) lets only receivable, payable, money not yet deposited and accounts with lines count as "only settles". So 230 counts, and the pair is refused.
- *A rule that was ended.* `bank_type_posts` (`:235`) does not look at `retired`, though the posting step does (`0210:431`). Slips of that type never post again. Still none can go on a booked line, and a line with one can never be booked by hand. The advice "match it with the entry of its paper once it is booked" can never be followed.

*Cure:* (a) nothing counts twice where the paper's own standing entry, or a payment of it, is itself among the parts of this line; or compare amounts: refuse only if the other parts that count, with what the paper brings, come to more than the line. (b) An entry that pays off the account on which the paper's own entry left it owed settles and does not count. (c) Leave out ended rules. *Tests:* the four above, and that the plain double (96.40 and 96.40) is still refused from both sides. The two controls there are stay as they are.

**3. A holder is told about the books.** The record says of who holds an account without `bank_reconcile`: "No balance, no other account, no books." But `bank_paper_lookup` gives them `booked` and `twice` (`0414:567`, `:571`), `bank_paper_apply` raises both numbers (`:607`), and the page prints them (`paper-steps.ts:80-88`, `:421`, `:452`). They read "This line is booked already as entry 212. This record is in the books too, as entry 214." So a buyer without the journal learns which of their purchases are booked, and under which numbers.
*Cure:* the ledger gives entry numbers only where `every` is true. A holder is told one sentence without a number: "This line cannot take this paper now. Ask who matches the bank." The refusal of the act likewise. *Test and control* in `card-rights`: a holder ties a posted paper to a booked line of theirs, and no number stands in the answer, the page or the refusal.

## Shoulds, no new round
1. **The red `refusal-words` is this lane's too.** The record puts it down to three codes of BANK-MATCH-1. The test reads every code a live function raises, and seven of 0414 have no sentence in `refusal-words.ts`: `bank.lineNotThere`, `bank.paperThere`, `bank.paperNotThere`, `bank.paperAsked`, `bank.holderUnavailable`, `bank.holderNamesNobody`, `bank.accountHeld`. Add them and put the record right.
2. **A type that begins to post later.** Slips are tied to booked lines; then a new design lets slips post, and an old one is posted: a cost twice, as in must 1. Best is that the posting asks the same question for a record that is a paper on a line. If not now, name it under Limits.
3. **The trigger works out all papers of the company for each part** (`:272`). A press may match 500 lines; with 5,000 papers each part reads all of them again, under the lock of the account. Ask first whether this line has a paper. "Find its line" has the same weight: `may` runs the whole lookup each time a record page is drawn, and for a posted record reads the undone pairs of the whole journal up to 50 times. Measured was only the list. Give `may` a short answer, and work out the record's own part once.
4. **Number before words when a file comes in again** (`:211`). Two purchases of 4.50 on one day with the same words, numbers 1 and 2: the line with number 1 fits by its number, and the other by its words. Two fit, so the paper goes to none, though the number says which. Look for the number first, and for the words only without one. Also, a paper should not go over to a line that stood beside the old one already: that is another purchase.
5. **A holder cannot simply end.** Somebody hands the card back and nobody has it yet. Taking the word back hides the old days too, and gives them to the holder before, if there was one; leaving it shows every new line. Allow "nobody from this day". Until then, say how many lines go to the earlier holder in the review of "Take the account back".
6. **Whether the holder still works in this company** is asked by the pages, not by `bank_lines_seen`. A closed login and a removed person are asked there. Ask for a live role in the company too.
7. **"Half an hour at most" for the photo** is true only once a page of the program is opened again. After signing out on a shared phone the file stays in the browser until then; nobody else is shown it. Empty it at signing out, or say it in those words.
8. **Tests and controls that are missing:** who only has the tick for preparing the month may not say whose an account is (the code refuses, nothing proves it, and it is a right: give it a control); two holders and the day between them, on the list and in the lookup; a closed login; two people on one phone; a voided bill; several lines alike when a file comes again.
9. **One sentence of the record** describes a list that a file is missing from (`link-set-later`). It is cured beside you: take it out.

## The design's four musts
1. *Kept as the person named:* done in `bank_holders`, tested past the pages, control `card-link-is-kept`.
2. *One purchase, one cost:* built from both sides, with a control each. Open: musts 1 and 2 above.
3. *Words of ADR-0093:* as the review wrote them; the act tells it beforehand for costs still owed.
4. *One block that makes a record from a row:* left to slice 3. Nothing is built twice.

The rulings are followed: "none" is an answer and stands as "Not checked"; the way of a supplier's bill through a passing cash account is tested; the photo waits in the browser and the record says if it did not arrive.

## Checked and right
- **RULE ZERO.** No card, bank, receipt or type is known by name. The buttons are offered by what a design has: a type of a company that can be changed, or one with a link to a person. A tab that is no card runs the same way in the tests.
- **Who sees which lines.** List, total, export, search and assistant read one source, and the ledger cuts it by account and day. The holder's day is from the first day up to the day before the next one. Gone, another company's and not theirs are one answer. No balance, no other holder and no other account is told. An edited link, a removed record, a merged person and an unlinked login show nothing.
- **Who decides.** `bank_say_holder` asks for `bank_reconcile` itself. An edit, a merge or an import changes nothing: at most nobody sees the lines.
- **Signs.** A purchase is minus, a payment and money back are plus, the form asks what is owed. A file with a line missing is refused with the difference and nothing is kept. "none" beside a balance is refused, and it does not hold for a paper that was read. Fee, interest and money back are right to the cent.
- **Said anew, compared line by line with 0412:** `bank_came` one condition more; `bank_bring_in` the word that a file prints none; `bank_apply_statement` seven keys and two acts. Nothing is lost, and 0413 does not say them.
- **Functions.** 16 new ones, all on the record's list. Fixed search path; tenant, environment and company in each; nothing for PUBLIC; three grants, to the logins the record names. Two tables, row security forced, reached by no login. Compiling of queries is off in three functions, for the time of the call only.
- **Locks.** A tie takes the account shared, then the line; a match, a file, a take-back and the holder take the account alone; all in "read committed". So a tie and a match see each other, and there is no circle. All are taken by the owner of the functions: `lock-rights.txt` on main needs no new line.
- **The photo.** Kept under the person's key and the record's, not shown to another person, put on the record through the ordinary door with its right, scan and limits, with one key for each file, so nothing is added twice. The button is drawn by the form, not by the script.
- **Words on a receipt** are only words: the test with the ordering receipt changes no line and no entry.
- **Closed in the real sign-in:** engine buttons, lists over an engine's rows and their totals wait there for a review of their own. What changes for everybody at once is only that a file which filled a form is put on the record.
- **Controls:** all eight name what they break, and the texts they change occur once. The moved ones point to where the text now stands.

## The reds
- *Cured beside you:* `link-set-later`, on packet/BANK-MATCH-1. Nothing to do here.
- *Yours in part:* `refusal-words` (should 1); `company-rule` (the pins are taken again at the join, after the last lane).
- *Not yours, by the text:* `preflight`, `language-coverage-recursion`, `customization-two-stage-draft`, `role-shared-tables` (your two tables are answered). `record-names`: you add no such read.
- *Not told apart by reading:* `g16-linked-reads-s2`, `staff-review-kinds`, `semantic-gateways`. The joiner runs them on the base and on the join.
- *For the joiner:* `unit-parts` and the shards.

## Conditions for slice 3
1. It presses the `make` of BANK-RULES-1. The act `asked` in `bank_paper_apply` is reached by no page now and takes any record there is: bind it to a record made in the same transaction, or take it out. It allows one paper of any type on a line; what was agreed is one live make of each type that does not book.
2. "Ask for a paper" says before the yes if the type posts.
3. No rule goes by itself on a line with a paper that posts. The trigger refuses that already; the rule has to say it as a reason, not as a fault.
4. The done-when whole: 2,310.40, two papers asked for from their holder, who sees the request and nothing else.

## For the joiner
- **Number.** 0408 to 0415 are taken on main (batch 290) and 0416 to 0419 by batch 291. The bank migrations go after these in the order lines, parts, then BANK-MATCH-1 slice 2, BANK-RULES-1, CARD-1, BANK-LINK-1. The number stands in the controls too.
- **`bank_apply_statement` is written whole here and in BANK-LINK-1, from the same 0412 text,** and git reports no conflict. Whoever comes second carries both: keys `entityId, recordId, relationId, fromDay, personId, holderId, noBalances` and `answer, rows`; acts `sayHolder, unsayHolder` and `answerRows`. The controls of BANK-LINES-1 and BANK-RECONCILIATION-1 that point here must then point to the last text.
- `bank_came` and `bank_bring_in` are written by nobody else. BANK-LINK-1's `bank_lines_review` calls the first and gets the new rule by itself. BANK-MATCH-1 slice 2 and BANK-RULES-1 write none of the three.
- **`match-steps.ts`:** keep the sentence for `bank.countsTwice` when slice 2 comes in; it has none there. Payments of slice 2 count as "settles", so the trigger lets them through.
- **Two indexes on the same column:** `bank_lines_that_replace` here and `bank_lines_replacing` in BANK-LINK-1. Keep one.
- **BANK-LINK-1:** lines of a connection do not come through `bank_came`, so an account that owes gets them without balances and shows "Not checked", as ruled. A row that is withdrawn (`gone`) takes its paper out of sight; one that is replaced hands it on.
- `companyListOf` and `titlesOf` moved to `company-lists.ts` and are still handed out by `step-deadline.ts`; main and batch 291 did not touch them.
- By hand: `step-catalog.ts`, `standing-open-sources.ts`, `standing-open-read.ts`, `statement-steps.ts`, `ledger-capability-executor.ts`, `design-writes`, `merge-points-at`, `press-undo-tables`, `role-shared-tables`. Made anew: snapshot, `CLASSIFIED` (8 more from here, and what the cures add), number of tables (2 more), shards (867 and 868 are taken by other lanes too), golden renders.

## For the owner, each in one sentence
- **Wider right:** a person who holds an account sees day, words and amount of its lines of their own days, without the right to match the bank.
- **Wider right:** who may match with the bank can also say whose an account is, and take that back.
- **For everybody:** a file or photo that filled a form is put on the record when it is saved.
- `bank_source_papers`: reads the list of lines and their papers, all of them for who matches, only their own for a holder.
- `bank_paper_lookup`: reads before the yes which lines a record could belong to, and for who matches also who holds which account.
- `bank_paper_apply`: writes that a record belongs to a line or no longer does; it books nothing.
- `bank_say_holder` (inside): writes whose an account is from a day on, and takes it back.
- `bank_holders`, `bank_lines_seen`, `bank_line_seen` (inside): say who holds what now, and which lines the person who asks may see.
- `bank_records`, `bank_papers` (inside): say which records are there and whom they name, and which record is on which line.
- `bank_owes` (inside): says whether an account is one of what is owed.
- `bank_entry_counts`, `bank_type_posts`, `bank_paper_booked`, `bank_counts_twice` (inside): say whether a line and its paper would both be in the books.
- `bank_match_beside_paper` (inside): refuses a match that would book a purchase a second time.
- `bank_holder_rows_guard` (inside): lets a row of the two tables be ended once, and never changed or deleted.
- `bank_came`, `bank_bring_in`, `bank_apply_statement`, said anew: ask for both balances of an account that owes, take the answer that a file prints none, and take the two words about the holder.
- Table `bank_account_holders`: whose an account is, from which day, and who said it.
- Table `bank_line_papers`: which record is on which line, who put it there and who took it off.
