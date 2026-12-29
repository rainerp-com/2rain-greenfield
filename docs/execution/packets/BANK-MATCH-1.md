# BANK-MATCH-1: lines find their entries

Status: DESIGN
CI tier: pull request
Branch `packet/BANK-MATCH-1` from 8533dff33 (BATCH-288). Critical: money. Read from the code; the finder (section 3) is built with this design, nothing of the database is built yet.

**A company adds this by** adding the bank part and saying how sure a match must be, **sees then** a proposal beside each line and what was matched by itself, **and without it** nothing proposes or matches.
**RULE ZERO.** Blocks: the list over a source, the button block, saved designs. A company places, words and takes off each itself. The finder knows amounts, days, names and numbers; it does not know a bank, a paper or a trade.
**An old ruling is replaced by the owner's order:** BANK-RECONCILIATION-1's "one line matches one ledger line, not grouped".

**For the owner's list.** No new login, right or table grant. Functions, all asking `bank_reconcile` in the company inside: `platform.bank_match_candidates` (new, reads, `north_star_runtime`: what is open near these lines); two source readers (new, read, `north_star_module_runtime`: proposals; matches made); `platform.bank_apply_match`, `bank_apply_line_post`, `bank_apply_discard`, `bank_apply_complete` (there today, bodies change). Booking by itself: section 4, closed.

## THE ONE PLACE
**Where.** A payment, credit or deposit is put on its paper by one act: `openItem.apply/v1`, `#apply` in `open-item-capability-executor.ts`. Every way in ends there (alone, after an issue, ticked rows, write-off, a match), and so must every later one. No lane writes an application row, or moves `applied` and `balance`, anywhere else.

**The row's grain.** One row = one source, one target, **one due part of the target**, one amount in the one currency of both papers. It stays a record of the company's design with source, target and amount: no design changes. A row is never edited; taken back, it is archived.

**What settling meant for the books** stands beside it in ONE platform table, `platform.open_item_settlements`, one row per application (same key), append-only, written in the same act. BANK-MATCH-1 needs no column of it (a bank difference belongs to the match), so the table is **not made here**; the first lane below that needs it makes it, the others add columns:

| Column | Lane | What it holds |
|---|---|---|
| `source_home`, `target_home` | CURRENCY-1 | home cents this row lets go of on each paper, at the rate each carries. The row that brings a balance to 0.00 takes all that is left, so parts end at zero. Gain or loss = their difference, never stored as a third figure |
| `consequence_entry` | CURRENCY-1 | the entry that booked that difference |
| `target_part` | DUE-PARTS-1 | which due part it pays; "a target once in a press" becomes "a target and part once" |
| `tax_share` | TAX-ENDS-1 | cents of `amount` that are tax; the split by tax code stands in the tax's own table under the same key |

Not on the company's own type: a company can open that type, and every live design would have to be upgraded.

**One entry per transaction.** The guarantee stays: one entry, or several that the plan of 0272 locked for first, each of a class `ledger_entry_planned` proves from stored rows. **One class is added, once, for all four: the consequence.** It is planned only when
1. its provenance names a match or application written in this same transaction, and that names it back;
2. its reason is on a closed list: `bank.difference` now, `settlement.exchange` with CURRENCY-1;
3. there is one per act, whatever the number of rows: all legs in one entry;
4. it touches no receivable or payable but the one control account of the papers it settles (only `settlement.exchange`).
Order in the act: counterparty, papers by ID, plan (the books row), the paper's own entry, the consequence, the rows of section 2. A consequence never exists alone, and it is mirrored in the act that takes its row back.
- CURRENCY-1: exchange entry in the act of using the payment. - DUE-PARTS-1: no entry; the part only says which balance falls. - TAX-ENDS-1: no second entry; a write-off is a credit, and its share of tax is a leg of that credit's own issue.

**`card_apply_capture` (0117)** writes the row and both balances in its own SQL. It is right today only because it takes a whole invoice in one currency, and nothing else hangs on the row. It is not changed here. It **comes to the one place with PAY-ONLINE-1**: the payment service's worker then runs the ordinary "issue and use in one" (0153) under its own service identity, and this SQL goes. **Until then it cannot do silent harm:** it uses up an apply grant like everybody (0117), and the lane that makes the table adds a check at commit on every used apply grant: "each application of this act has its row beside it". A card payment without one is then refused and goes to its review, not booked half.

## 1. A match is a set of parts
`bank_reconciliation_matches` becomes the parts: `match_set`, `line_id` (BANK-LINES-1: it lives as long as the line, and no match needs a reconciliation any more), entry line, `amount` in signed cents, as the bank shows it. A head `bank_match_sets` keeps who, when, by which way, the difference entry, the proof, and the undo. One line to many entries, one entry to many lines, or both.
- 1,043.00 = 500.00 + 300.00 + 243.00. A payment of 500.00 that came as 200.00 and 300.00 is one entry with two parts.
- **A difference is a part too.** 497.50 with an entry of 500.00: the entry's part is +500.00; a new entry (fee 2.50 debit, bank 2.50 credit) is the part -2.50. The line adds up to the cent, and no reader needs to know of differences.
- Rows of today: each becomes a set of one part with the whole amount, in the same migration. A finished reconciliation keeps its figures.

## 2. The wall
Two small tables of kept totals, one row per line and per entry line that has a live part: `amount`, `matched`, and `CHECK (matched lies between 0 and amount)`, by sign. A trigger on the parts, once per statement, adds the net change of each row in key order. Whoever comes second waits on that row, then the CHECK refuses. The two unique indexes of 0199 go.
Totals are touched last, after every entry. So who holds a total waits for nothing, and there is no circle.
Kept: same account and currency; no entry after the statement's end; no voided deposit unless both halves; no reversed entry; a finished reconciliation refuses.
Readers that change: `bank_open_lines` and the unmatched source tell what is **left**, `bank_figures` adds parts, outstanding items carry the rest, a line counts as done when nothing is left.

## 3. The finder (fixed code, `packages/domain/src/matching`)
In: one amount with day and text; candidates with amount, day, party, names, numbers. Out: ranked answers, each with its reasons, and whether all was searched. It reads and writes nothing.
1. One candidate with the amount. 2. Several of one party. 3. Up to four of different parties. 4. One candidate, or one party's together, within the allowed difference.
- **Rank:** number in the text, name in the text, chosen before for such a text, fewer parts, nearer day. Every point is a sentence the person reads.
- **Name:** all words of the party's name in the text, whole and in order. **Number:** the whole number of the paper, at least three digits, standing alone. Part of a name helps the rank, never the proof.
- **Cut short is said:** where a party has too many open entries to try all, the answer says so and is never exact.
- **Candidates** are open entry lines of the account, and open papers. A paper becomes a payment by the engine of `settle`, into this account, dated as the line, used on the papers, and matched, in one transaction. `settle` learns an amount per paper. Only papers this person may open count; if some were kept from them, nothing is exact.
- **Own money:** a line out here and the same in on another own account within the days: `moveMoney`, one entry, a part on each line. Between own companies: the pair writer of 0185 with its two rights, a part on each side, both or none.
- **The assistant** gets the numbered answers and may name one. It cannot send an amount.

## 4. Exact proof, and booking by itself
Exact = all four: **(a)** one possible answer: no other entry or set of one party with this amount in the days, whatever its name, and no other open line that could take the same amount (the same payment twice); **(b)** to the cent; **(c)** name or number agrees for every part, or a rule of the company says so; **(d)** each day within the company's days.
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

**Refusals:** "Somebody matched this line just now. Look again." · "Entry 212 has 200.00 left, you chose 300.00." · "The parts come to 1,040.00, the line is 1,043.00. 3.00 is more than the 2.50 you allow." · "No account is set for differences." · "Account 5400 is not in use." · "This statement is finished. Reopen it first." · "The books are closed through 30 April." · "Something changed since you looked. Nothing was matched."
**Undo:** in one transaction, all parts, the difference mirrored on its own day, and what the press itself made: payment off its papers, payment voided. If something happened with it since, or its day is closed, it is refused and says which. The set stays as history.
**Once only:** the form's key is the operation's key; the walls hold between two people. **Design changed:** a rule taken off matches nothing more; what was matched stays, with the rule it had. **Part taken off:** lists, buttons and proposals go, sets stay.
**Rights:** as today `bank_reconcile`, or the tick of who prepares the month, who undoes only their own. A payment or move needs its own right too. One company; both rights on both sides for own companies.

## 6. Cost, tests, left out
A line over 200 open entries under a second, measured; the list works out only its page. The walls add two rows per part.
**Tests:** every "done when" of the brief, on a type the test makes; a second company sees nothing. **Controls:** both walls with two connections; a consequence without its match; a changed answer after the locks; undo of half a set; a match across companies.
**Left out:** rules on text (BANK-RULES-1), the memory (CHOICE-MEMORY-1; until then earlier sets are asked), cards' signs (BANK-LINES-1), a second currency (CURRENCY-1).
**With BANK-LINES-1** (its design at 07742d6866 fits; nothing more is asked): parts point at `line_id`; `bank_line_bound` learns "has live parts", so such a line is neither replaced nor withdrawn; a reconciliation counts the parts of the lines it holds. Lock order: company, the account's row (shared by a match), the reconciliation, the writer's, the totals.

## Questions for the reader (the build goes on with the answer in brackets)
1. Does an equal amount under **another** name make a line "not exact"? [yes: asks more, never wrong]
2. Does a payment and its fee stand as two entries of one act, not as one entry with three legs? The brief says "in one entry with the match". [yes: the difference is one entry with its match; the payment stays an ordinary payment, and all is undone together]
3. Is the table beside the row right, rather than fields on the company's type? [yes]
