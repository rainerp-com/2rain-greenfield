Verdict: REVISE
c865fb1efdeba16e7a0a1e4f7f8d85b2c2b386ee

Read: `git diff 08f8b4e5af...c865fb1efd`, slice 1 only. Nothing was run. Line numbers are of `db/migrations/0413_bank_match_parts.sql` unless another file is named.

RULE ZERO holds: the buttons stand on two lists any company can place, the rule is a kind of change, no paper, page or trade is known by name.

What is right: parts in signed cents, both walls with a CHECK, the consequence asked at commit from both sides, the limit and the account read again in the act, the undo of the day of the press and once, the receipt lock taken before the entry is asked again, finished months refuse, companies apart in the trigger too. The four sentences of THE ONE PLACE stand in the record. Classes a and c of the plan are not on the branch, and the record says so.

## Musts

**1. A matched line that is on no reconciliation can be replaced or withdrawn, and its match stays.**
The record says "such a line is neither replaced nor withdrawn". Only `bank_line_bound` learned it (line 285). What comes in with a new file is decided by `bank_lines_plan` (0412, lines 290-293, 322-329, 349), and that asks only whether a reconciliation holds the line. `bank_keep` then sets `live = false` with no other question, and no trigger refuses.
Example: a line of 500.00 came by a file and is matched. The next file shows it with another day or without it, and the person answers "changed" or "gone". The old line is gone, the payment stays used up by it, and the new line of 500.00 finds nothing open.
Cure: in `bank_lines_plan`, `held` is true too for a line with live parts (so: `bound`, and never `missing` or `moved`). And a wall in the table: `bank_lines` may not go to `live = false` while it has a live part. Discarding undoes the matches first, so it passes. Test: a matched free line, then a file that changes it, and one that leaves it out. One control.

**2. An undone entry between own companies is neither netted nor held back.**
The migration says "an entry that was undone, for whatever reason". The undo of a step between own companies has the reason `intercompany.reversal` and no `reverses_entry_id` (0212 says so in its first lines), and its account may be any account, a bank account too. It is missing in `bank_undone_pairs` (line 230) and in the `WHEN` and the loop of `bank_receipt_void_guard` (lines 846-865).
So: a matched payment of that kind is undone from elsewhere while its month is open, and the match stands on a dead entry. Unmatched, both halves stay in the open lines and are offered alone.
Cure: use what 0212 has already, `intercompany_reversed_entry(...)`, in both places. The trigger's `WHEN` learns the reason. Test on both halves. It also has to be in the test that lists all reasons: each reason that takes an entry back must be answered here, so that the next one cannot be forgotten.

**3. An ordinary month end cannot be finished, and the words tell the person to book the money again.**
A line on no reconciliation may be matched with an entry up to 5 days later, also where the company said nothing (`bank_match_make`, `first_free + after`). Then the statement is started and takes the line.
Example: the bank shows 100.00 on 30 April, the payment is booked on 2 May, they are matched, then April is started. Cleared has the 100.00, the books through 30 April do not, and `bank_open_lines` shows only entries up to 30 April. The difference is 100.00, every line is matched, nothing is listed. The refusal reads "Match the remaining lines, or book what is missing", and who follows it books 100.00 twice.
Cure, the better one: such an entry is an outstanding item of the month with the opposite sign (what its lines told, -100.00). The month then comes to 0.00, and in the next month it is told whole by a finished one, which `told` in `bank_open_lines` counts already. The smaller one: finishing names these entries and says what to do. Test: match first, start the month after, finish both months.

## Shoulds
- By the tick of who prepares the month, the review says "The difference of 2.50 is booked on 6100", and only the yes says that the role does not do that. Say it before the yes.
- `bank_match_lookup` works out the allowed difference for every line. A rule of 2.50 for all accounts makes `bank_amount` raise for a currency without cents, so no line of such an account opens at all. Treat it as no difference there, and say so.
- `bank_match_make` reads all undone pairs of the company at each match. The old button sends up to 500 matches in one press, so the journal is read 500 times. Ask only for the entries at hand.
- "Matched with the bank. Undo the match first." is wrong after a finished month, where the match cannot be undone and a later day is all it takes. Two sentences for the two cases. For a posting rule the opposite always has the day of the first entry, so there only reopening helps. Say that too.
- `bank_match_review`, part `typed`, tells the whole amount of an entry, and the lists beside it what is left.
- When an old press takes back two lines of one match, the second is refused with "not matched", because the first took both.

## The owner's list, from the migration
No new login, no new right, no table opened to anyone. It is complete except for the last two points, which stand elsewhere in the record and belong in the list.
- `bank_reconcile` can do more: with a match it books a difference, up to the amount and on the account the company named in Customize. The tick of who prepares the month cannot.
- Two functions that read, new to a login: `platform.bank_match_lookup` for `north_star_runtime` (a line and what is open, or a match), `north_star_internal.bank_source_matches` for `north_star_module_runtime` (the list of matches). Both ask the right in that company inside.
- Other bodies, same logins: `bank_apply_match`, `bank_apply_line_post`, `bank_apply_discard`, `bank_apply_deposit_void`, `bank_match_review`, `bank_reconciliation_review`, `bank_source_lines`, `bank_source_not_matched`.
- **Add:** three new tables that no login reaches directly: `bank_match_sets` (one row a match), `bank_line_totals` and `bank_entry_totals` (what is matched of each).
- **Add:** a payment, a journal or a posting rule's entry that is matched is no longer undone from its own page while its statement is not finished. This is for everybody who reconciles (`bank_receipt_void_guard`).

## At the join
- 0412 at dc5236b172 changes only `ledger_own_money`. Nothing of 0413 is lost by it.
- 0408 to 0413 are taken on many branches, so the numbers go by the join. 0413 must stay behind BANK-LINES-1.
- `AMOUNT_MATCHING_OPERATION_READER = 293` is the same number as `READY_BEFORE_OPERATION_READER` in CLOSE-LIST-1. One must move.
- `bank_apply_discard`, `bank_source_lines`, `bank_source_not_matched` and `bank_line_bound` are written whole here from 0412. If a later BANK-LINES-1 touches them, 0413 has to take it over.
- Tests and controls: six controls, each with the reason it names. None stands for musts 1 to 3.
