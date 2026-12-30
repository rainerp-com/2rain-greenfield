# BANK-MATCH-1: lines find their entries

Status: BUILDING (slice 1 is CODE FINAL AGAIN after the read at c865fb1efd; slices 2 and 3 are not begun)
CI tier: pull request
Branch `packet/BANK-MATCH-1` from 8533dff33 (BATCH-288), with packet/BANK-LINES-1 at 7319b5eefe (accepted). Critical: money.

**On the branch: slice 1, by a person.** Migration 0413 (provisional; the brief says 0421): parts, both walls, readers, difference, undo, the void guard. The change `declareMatching` (closed in the real sign-in). The buttons "Match with the books" and "Undo a match", the list "Matches with the bank". The finder and the company's rule for booking by itself (`packages/domain/src/matching`) stand with their unit tests; **nothing uses them yet: slice 2.** Section 7 says what ran.
**Not on the branch:** a payment made from an open paper, the finder in the act, exact proof, booking by itself, money between own accounts, classes a, c and d of the plan, the record fact and the engine fact.

**A company adds this by** adding the bank part and saying how sure a match must be, **sees then** a proposal beside each line and what was matched by itself, **and without it** nothing proposes or matches.
**RULE ZERO.** Blocks: the list over a source, the button block, saved designs. A company places, words and takes off each itself. The finder knows amounts, days, names and numbers; it does not know a bank, a paper or a trade.
**An old ruling is replaced by the owner's order:** BANK-RECONCILIATION-1's "one line matches one ledger line, not grouped".

**For the owner's list.** No new login, right or table grant. **What `bank_reconcile` can do grows:** beside a fee or interest it now books a difference, on the account the company named, up to its limit; both are read again in the act. Functions new to a login, both read and ask `bank_reconcile` (or the tick of who prepares the month) in the company inside: `platform.bank_match_lookup` (`north_star_runtime`: a line and what is open for it, or a match, before the yes); `north_star_internal.bank_source_matches` (`north_star_module_runtime`: the list of matches). Other bodies, same logins: `bank_apply_match`, `bank_apply_line_post`, `bank_apply_discard`, `bank_apply_deposit_void`, `bank_match_review`, `bank_reconciliation_review`, `bank_source_lines`, `bank_source_not_matched`; inside them `bank_lines_plan`. **Three new tables no login reaches directly:** `bank_match_sets` (one row a match), `bank_line_totals`, `bank_entry_totals` (what is matched of each). **For everybody who reconciles or books:** a payment, a journal, a posting rule's entry or a step between own companies that is matched is no longer undone from its own page while its statement is not finished (`bank_receipt_void_guard`). Booking by itself: section 4, closed.

## THE ONE PLACE
**Where.** A payment, credit or deposit is put on its paper by one act: `openItem.apply/v1`, `#apply` in `open-item-capability-executor.ts`. Every way in ends there (alone, after an issue, ticked rows, write-off, a match), and so must every later one. No lane writes an application row, or moves `applied` and `balance`, anywhere else.

**The row's grain.** One row = one source, one target, **one due part of the target**, one amount in the one currency of both papers. It stays a record of the company's design with source, target and amount: no design changes. A row is never edited; taken back, it is archived.

**What settling meant for the books** stands beside it in ONE platform table, `platform.open_item_settlements`, one row per application (same key), written in the same act; only its undo is filled in later. A bank difference belongs to the match, so BANK-MATCH-1 needs no column and does **not** make the table. CURRENCY-1 makes it, the others add columns:

| Column | Lane | What it holds |
|---|---|---|
| `source_home`, `target_home` | CURRENCY-1 | home cents this row lets go of on each paper, worked out on the whole paper. The use that brings a balance to 0.00 takes all that is left. Gain or loss = their difference, never stored as a third figure |
| `consequence_entry` | CURRENCY-1 | the entry that booked that difference |
| `undo_entry` | CURRENCY-1 | the entry that took it back; set once, so a row is undone once |
| `target_part` | DUE-PARTS-1 | which due part it pays; "a target once in a press" becomes "a target and part once" |
| `tax_share` | TAX-ENDS-1 | cents of `amount` that are tax; the split by tax code stands in the tax's own table under the same key |

**When a row must be there.** Only where a paper of the use carries a rate, a part or a share of tax. No row means: home money, whole paper, no tax to tell. The lane that adds a column adds its case to the one check at commit, which every used-up apply grant passes.

**One entry per transaction.** The guarantee stays: one entry, or several that a plan locked for first, each of a class proven from stored rows. These classes are added, and no other:

| Class | Is accepted only when | Rows it locks | Made by |
|---|---|---|---|
| **a. A customer's payment** (`openItem.issue`) | exactly two lines, debit cash or undeposited funds and credit receivable, its number from a series in the plan. The payment to a supplier is there since 0310 | number series, books row | slice 1 |
| **b. The consequence** | its reason is on the closed list, `bank.difference` or `settlement.exchange`; its provenance names a match, or a paying paper whose uses were written or taken back in this very transaction. **One for each act, reason and paying paper** (for `bank.difference`: for each match) | none beyond the books row | slice 1; CURRENCY-1 |
| **c. The undo of a payment, either side** (`openItem.void`) | as 0273 for a customer's invoice: named in the plan, undone once | the payment, its party's key, books row | slice 1 |
| **d. The undo of a consequence** | the plan names it. `bank.difference`: the whole opposite, because a match is undone whole. `settlement.exchange`: **not** the whole opposite, but an entry from the stored cents of the rows taken back, which it names | the entry, books row | slice 1; CURRENCY-1 |

- **Checked at commit for every consequence, planned or alone:** its match, or its uses, stand and name it back; and a match with a difference has exactly that one entry. A fee booked on a payment that was there already is one entry without a plan, and is held to the same.
- **The day.** A payment and a difference are of the day of the bank line. An exchange entry is as CURRENCY-1 says. **Every undo is of the day of the press,** payment and consequence alike, as 0273 asks of all undos in one plan. So an undo never meets a closed month, and one press never writes two days. (A fee booked by "Post bank fee or interest" keeps its own act and its own rule.)
- **Accounts.** `bank.difference` touches the line's account and the account the company named, no control account. `settlement.exchange` may touch the one control account of the papers it settles.
- **Order of locks,** as BANK-LINES-1 has it: company; the account's row (two by ID for own money); the reconciliation; the parties' keys; papers by ID; the plan (series, entries, books row); the entries; `bank_receipt_lock`, and then it is asked again whether the entry is dead; the totals of section 2, last.

**DUE-PARTS-1:** a use writes no entry for a part, because a part can be paid only once it stands on the paper's own control account: what makes it due books that move, before the use.
**Used in the same press:** a credit or write-off takes its home cents from what the paper lets go, not from a rate.
**TAX-ENDS-1:** no third reason. The share of tax of a write-off, of money that comes later (420.00 gives 400.00 and 20.00) and of money taken in advance are legs of a paper's own issue, never of the use.
**CURRENCY-1 (its four asks at fb55395e5f):** (a), (b) and (c) stand above as asked. (d) A line finds papers and entries of its own currency only; the allowed difference is in that currency and is booked at the day's rate. One thing back: the undo of an exchange entry takes the day of the press, not the day of the first entry.

**`card_apply_capture` (0117)** writes the row and both balances in its own SQL. It is right today: a whole invoice, one currency, and nothing hangs on the row. It is not changed here, and by the rule above it needs no row while a card takes home money only. It **comes to the one place with PAY-ONLINE-1**: the payment service's worker then runs "issue and use in one" (0153) under its own service identity, and this SQL goes. A card payment on a paper with a rate, a part or a share of tax is refused before money is asked for.

## 1. A match is a set of parts
`bank_reconciliation_matches` becomes the parts: `match_set`, `line_id` (BANK-LINES-1: it lives as long as the line, and no match needs a reconciliation any more), entry line, `amount` in signed cents, as the bank shows it. A head `bank_match_sets` keeps who, when, by which way, the difference entry, the proof, and the undo. One line to many entries, one entry to many lines, or both.
- 1,043.00 = 500.00 + 300.00 + 243.00. A payment of 500.00 that came as 200.00 and 300.00 is one entry with two parts.
- **A difference is a part too.** 497.50 with an entry of 500.00: the entry's part is +500.00; a new entry (fee 2.50 debit, bank 2.50 credit) is the part -2.50. The line adds up to the cent, and no reader needs to know of differences.
- Rows of today: each becomes a set of one part with the whole amount, in the same migration. A finished reconciliation keeps its figures.

## 2. The wall
Two small tables of kept totals, one row per line and per entry line that has a live part: `amount`, `matched`, and `CHECK (matched lies between 0 and amount)`, by sign. A trigger on the parts, once per statement, adds the net change of each row in key order. Whoever comes second waits on that row, then the CHECK refuses. The two unique indexes of 0199 go.
Totals are touched last, after every entry. So who holds a total waits for nothing, and there is no circle.
The kept `amount` comes from the stored line and entry line, never from the caller. An undo and a new match in one press change the totals in one statement.
**A dead entry is no candidate.** An entry that was undone, for any reason, and its opposite net out in open lines, the unmatched list, figures and outstanding items, as `bank_entry_netted_as_of` does for deposits. **A matched entry is not undone from elsewhere** while its reconciliation is open or it has none: "Matched with the bank. Undo the match first." After a finished one it may be, on a later day, by the rule of 0204 (a returned cheque). Match and void take the same lock, `bank_receipt_lock`.
Kept: same account and currency; no entry after the statement's end (a line on no reconciliation: none after the days the company allows); no voided deposit unless both halves; no reversed entry; a finished reconciliation refuses.
Readers that change: `bank_open_lines` and the unmatched source tell what is **left**, `bank_figures` adds parts, outstanding items carry the rest, a line counts as done when nothing is left.

## 3. The finder (fixed code, `packages/domain/src/matching`)
In: one amount with day and text; candidates with amount, day, party, names, numbers. Out: ranked answers, each with its reasons, and whether all was searched. It reads and writes nothing.
1. One candidate with the amount. 2. Several of one party. 3. Up to four of different parties. 4. One candidate, or several of one party, within the allowed difference.
- **Rank:** number in the text, name in the text, chosen before for such a text, fewer parts, nearer day. Every point is a sentence the person reads.
- **Name:** all words of the party's name in the text, whole and in order. **Number:** the whole number of the paper, at least three digits, standing alone. Part of a name helps the rank, never the proof.
- **Cut short is said,** and is never exact.
- **Candidates** are open entry lines of the account, and open papers. A paper becomes a payment by the engine of `settle`, into this account, dated as the line, used on the papers, and matched, in one transaction. `settle` learns an amount per paper. Only papers this person may open count; if some were kept from them, nothing is exact.
- **Own money:** a line out here and the same in on another own account within the days: `moveMoney`, one entry, a part on each line. Between own companies: the pair writer of 0185 with its two rights, a part on each side, both or none.
- **The assistant** gets the numbered answers and may name one. It cannot send an amount.

## 4. Exact proof, and booking by itself
Exact = all four: **(a)** one possible answer, among open entries, open papers, moves between own accounts and their sets of one party, whatever the name, and within the allowed difference where there is one: an answer to the cent beside one with a difference asks too. It must hold from both sides: no other open line that could take the same amount. **The set searched is up to four parts**; a larger one is proposed and a person says yes; **(b)** to the cent; **(c)** name or number agrees for every part, or a rule of the company says so; **(d)** each day within the company's days.
With an allowed difference it is "exact with a difference", told apart, and books by itself only where the company ticked that too.
All else waits, with the best guess and one reason: "Two entries of 850.00 fit", "The name does not stand in the line", "12 days apart, you allow 5".
**What a company sets** (one kind of change, `declareMatching`, for all accounts or one): days before and after, for what is booked and for papers not yet paid; always ask, or book when exact; the largest amount it may book; the allowed difference in money, and the account by its number, any income or cost account (looked up as 0375 does). Nothing set: propose only, 5 days, no difference.
**By itself** is the same act pressed by a standing authority (0245). The act finds again after its locks and refuses unless the answer is the same and still exact. The kind of work is **not registered**, nothing starts it, and it stands on the owner's list.
**The proof kept** in the set: the line as read, the four answers, the number of candidates seen, the rule and its release. BOOKS-PROOF-1 shows it.

## 5. What a person reads and presses
| Thing | In the catalogue, of the part Bank |
|---|---|
| "Lines and what fits": line, best guess, why, how many others, what is left | source, worked out for the rows shown |
| "Matched": line, entry, amount, difference, by whom or by itself, undone | source |
| Match with this / choose others and amounts / match all exact of the ticked | steps; the yes shows every part and the difference |
| Undo | step; the whole set at once |
| "matched with the bank" on any posted paper; "a line was matched" | record fact; engine fact |

**Refusals:** "Somebody matched this line just now. Look again." · "Entry 212 has 200.00 left, you chose 300.00." · "The parts come to 1,040.00, the line is 1,043.00. 3.00 is more than the 2.50 you allow." · "No account is set for differences." · "Account 5400 is not in use." · "Matched with the bank. Undo the match first." · "This statement is finished. Reopen it first." · "The books are closed through 30 April." · "Something changed since you looked. Nothing was matched."
**Undo:** in one transaction, all parts, the difference turned back, and what the press itself made: payment off its papers, payment voided. If something happened with it since, it is refused and says which. The set stays as history.
**Once only:** the form's key is the operation's key; the walls hold between two people. **Design changed:** a rule taken off matches nothing more; what was matched stays, with the rule it had. **Part taken off:** lists, buttons and proposals go, sets stay.
**Rights:** as today `bank_reconcile`, or the tick of who prepares the month, who undoes only their own. A payment or move needs its own right too. One company; both rights on both sides for own companies.

## 6. Cost, tests, left out
A line over 200 open entries under a second, measured; the list works out only its page. The walls add two rows per part.
**Tests:** every "done when" of the brief, on a type the test makes; a second company sees nothing. **Controls:** both walls with two connections; a consequence without its match; a changed answer after the locks; undo of half a set; a match across companies.
**Slices, each lands whole:** (1) parts, wall, readers, difference and undo, by a person; (2) finder in the act, a payment from papers, exact proof, by itself (closed); (3) money between own accounts. Own companies last, by a note.
**Left out:** rules on text (BANK-RULES-1), the memory (CHOICE-MEMORY-1; until then earlier sets are asked), cards' signs (BANK-LINES-1), a second currency (CURRENCY-1).
**With BANK-LINES-1** (its design at 07742d6866 fits; nothing more is asked): parts point at `line_id`; `bank_line_bound` and `bank_lines_plan` learn "has live parts", so such a line is neither replaced nor withdrawn, and the table refuses it whatever the way; a reconciliation counts the parts of the lines it holds. Lock order: company, the account's row (shared by a match), the reconciliation, the writer's, the totals.

## 7. Slice 1: what ran, and what is open
**Decisions.** A match tells its line whole, or it is refused. An entry may be dated up to the end of the reconciliation that holds the line; on none, as many days after the line as the company says (5). By the tick of who prepares the month no difference is booked. Whoever matches takes the account's lock alone, not shared: matches of one account go one after another. A finished reconciliation counts only the parts of its own lines and of earlier finished ones; the rest of an entry is still out.
**Changed for everybody who reconciles:** a payment, journal or rule's entry that was undone nets with its opposite and is no candidate alone; one that is matched is not undone from its own page while its statement is not finished ("bank.entryMatched"). Discarding a statement keeps the matches of lines that came by a file.
**After the read at c865fb1efd (REVISE, three musts, all built).** (1) A line with live parts is held as one on a reconciliation is: `bank_lines_plan` stands in 0413 whole, with that one word changed, so **whoever changes it in 0412 changes it here too**; the trigger `bank_lines_matched_stay` is the wall. (2) `intercompany.reversal` is an undone pair and is held back, by 0212's `intercompany_reversed_entry`; `entry-take-back-reasons.test.ts` lists every reason of an entry, and an unanswered one is red. Reasons on accounts no bank shows (goods, income over time, wear) are answered as such. (3) Ruling: an entry dated after the month whose line the month has is an outstanding item with the opposite sign, named with its day; the next month has nothing left of it. Shoulds: a role that books no difference is told before the yes (the ledger says it, `mayDiffer`); an amount a currency cannot have allows nothing there, and the form says so; the journal is read once a step; after a finished month other words (`bank.entryFinished`, and `bank.entryFinishedReopen` where only reopening helps); `typed` tells what is left; two lines of one match go in one press.
**Joined by hand with BANK-LINES-1:** 0413's `bank_apply_discard` names the later files that have to come in again (`bank_counted_since`), in the event and in the answer; its order stays: undo the matches, let the lines go, withdraw. `bank_lines_plan` starts from 0412's text at 7319b5eefe.
**Tests, green in the lane.** PostgreSQL: `bank-match` 18 (three entries on one line, one entry on two lines, difference, both walls with two connections, another company, undone entries, a month with a rest, a payment undone after its month, a published design), `bank-match-pages` 9 (real pages, double yes, two people, the tick of who prepares the month), `bank-reconciliation` 30, `-product` 7, `bank-lines`, `-reconciled`, `-carried` and `-pages`, `role-shared-month` 11, `books-gaps-month` 6, `money-to-bank` 1, `when-paid-ways` 1, `ledger-intercompany-gateway`, `posting-rule-mirror-guards`, `intercompany-reversal-asset`. Unit: `find-parts` 21, `match-rule` 5, `declare-matching-customize` 3, and those that list kinds and buttons. Types of both parts, lint of the touched files, `regen-shared --check`.
**Controls run red and restored:** the nine of `BANK-MATCH-1.expected-red.json`, and the 27 older ones of the bank whose text moved to 0413 (in ACCOUNTING-WIRING-1 and -2, BANK-RECONCILIATION-1, BANK-LINES-1, BOOKS-GAPS-1, POSTING-RULES-2, ROLE-SHARED-1). `bank-match-entry-once` now breaks the CHECK that took the place of the index. Two older tests were declared as red by a control and are not any more; the entries say so. For whoever writes one: the runner puts `$$` in as `$`, so a control whose new text holds it breaks the whole migration.
**Red here, not of this lane:** `role-shared-tables` (`bulk_job_records`, from EXCEL-IN-1) and `staff-review-kinds` (fields of `declareBudget`, from EXCEL-IN-1). `repository-hygiene`: one test on a lock fails in this sandbox, on 8533dff33 too.
**Not run:** whole suites, the whole of `customization-upgrade` (longer than nine minutes here; its case for `declareMatching` is green), clicking in a browser, a line over 200 open entries through the page, the assistant's draft against a model.
**Waits for BOOKS-PARTS-1:** the part Bank names these two acts and this list when its register is accepted; until then a company adds each by itself.
**Limits.** A match of several lines with several entries goes through the act, not through the form. At most 300 open entries are shown for a line, the nearest first, and the form says how many there are.

## Test it yourself
Customize: add the lists "Lines of accounts with statements" and "Matches with the bank", on the first the button "Match with the books", on the second "Undo a match"; then "Matching with the bank": 5 days, 2.50, account 6100. Bring in a statement with 497.50, open the line, tick an entry of 500.00: the review says that 2.50 goes to 6100. Yes. Undo it on its row: both entries stand in the journal, and the line is open again.
