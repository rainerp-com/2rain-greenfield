# BATCH-296 — rules for rows, cards and their papers, bills that are not here yet, companies as one, "say what changed", a proof of what the assistant read

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-296` from `packet/BATCH-294` at 0a51e8a756. **It holds batch 295 at e91e67b544 (with 293, 294 and main as that batch has them), so it lands after pull request 398.** Integrator lane: no new feature. Critical: money, rights, company separation. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Lists over a source, buttons, conditions, reports and rules that a company declares itself; each piece widens blocks that stand (its record). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
Beside batch 295: **no new login, no right on a table for any login, no new role, tick or clock.** Nine tables that no login reaches, 19 functions a login may call, 35 inner functions that nobody can call.
| New | What it is, in plain words |
|---|---|
| Tables of the rules | `row_makes`: what was made of which row, by which rule, by whom, and whether it was undone; never changed or deleted. `row_rule_looks`: that somebody looked at what a rule did. |
| Tables of the cards | `bank_account_holders`: whose card an account is, from which day. `bank_line_papers`: which paper belongs to which line of a statement. |
| Tables of missing bills | `no_bill_yet_words`: what a person said of something expected. `no_bill_yet_takes`: which draft was made for it. |
| Tables of the assistant's proof | `agent_trail`: each answer that read something and each act, for whom and under whose yes. `agent_trail_contents`: the values it was given; never the person's sentence. `agent_trail_ties`: which change a proof belongs to. |
| The pages, rules | `row_make_keep`, `row_make_undo`: write a note, undo it. `row_makes_of`: what stands made of these rows. `row_rule_accounts`: the accounts a rule names. `row_rule_looked`: notes a look. `bank_row_hold`, `bank_rows_open`: hold a line while it is booked; which lines are open. |
| The pages, cards | `bank_paper_lookup`: which lines could belong to a paper. `bank_paper_apply`: says that it does, or no longer; no entry, no amount. |
| The pages, missing bills | `no_bill_yet_read`, `no_bill_yet_say`, `no_bill_yet_take`: read, say, take. `no_bill_yet_draft`: asked at each Post of a journal: was this draft made for something missing. |
| The pages, proof and companies | `agent_trail_write`, `agent_trail_rows`, `agent_trail_contents_of`: keep and read the proof: a person's own answers, and acts on records they may read. `ledger_together_goods`: the papers two own companies made for each other, only for who may read all of them in both. |
| The lists | `row_makes_source`: "What was made from rows". `bank_source_papers`: "Lines and their papers"; a holder sees the lines of their own days alone. |
| Said anew, 14 functions | Bringing in, matching and undoing lines know what was made of a line and whose it is; the two lists of closed parts got longer; two that reports read by got a setting; `bank_shown` gives the same answer faster (below). |

**Stays closed in the real sign-in,** alone and inside a set, in the program and in the database: every button of an engine and `declareMatching`; `declareRowRule`, `declareNoBillYet` and `declareOddRule` whole; and as parts: a rule that goes by itself (`alone`; nothing calls that run either), a button with several lists, chosen lines, answers or addresses, a bill with a customer on each line (`eachCustomer`), a report that says what changed (`explain`).

## The pieces, each a merge commit of its own, at the commit the brief or a note names
| Piece | Migration | Reader |
|---|---|---|
| OUTSIDE-1-A5 `9fd1701639` | 0438 | pages 319 |
| BANK-RULES-1 `4e11ca15c5` | 0439 | operations 320, 321 |
| CARD-1 `bf3faad341` | 0440 | none |
| ACCRUE-2 `b9401d5982` with ACCRUE-1, BOOKS-ASK-1, BOOKS-PROOF-1 | 0441, 0442 | operations 322 |
| TOGETHER-1 `8339a248f9` | 0443, 0444 | pages 320 |
| EXPLAIN-1 `3619a4e2f8` | 0445, 0446 | pages 321, operations 323 |
| COLLECT-SAYS-1 `915f810f3e`, QUOTE-ZONE-1 `6062e9a785`, ONE-COPY-1 `bf3c8bf50d`, AI-WARNS-1 `1ad27ba875` | none | none |

**One step of the brief was not needed:** the migration "books-marks" of BOOKS-ASK-1. 0417 gives the same column already, and restating it would have taken away what 0417 says of rights.

## What git joined and was not right
- **A rule did a move past a warning that nobody read** (BANK-RULES-1 with AI-WARNS-1). At the row the words now stand before the yes, and the yes is to them; where many rows go at once, and in a run of the AI, the row stays with the words; the undo says them too. The unit test of AI-WARNS-1 names the new file. On the Post of a journal no condition can stand, and that is asserted (`batch-296-warned`).
- **500 lines of a card took 17 s to match, where CARD-1 had measured 0.3 s.** "Is this entry matched whole" (batch 294) read every line of the company's books for each entry. Said by the entry itself: 0.7 s, the same answer (0446; `card-asked` counts what is looked at).
- **A list of what the rules know lost rows.** Each list that shows a cost asked every right to read of the release, hundreds of questions (BUILT-IN-OUT-1); several lists on one page ran out of time. It is asked once in a request and under one version of the policy; a right that is taken away holds at once.
- **Two equal payments of a connection stay two,** also when the first is booked, and a line that something was made of is not changed by the service (`batch-296-joined`).
- **"Make this a rule?" was offered for papers that were only asked for.** They book nothing, so they are no way of booking.
- **A figure over several companies** (TOGETHER-1) would have been told on to a person who was asked for one company alone. It is told to who asked. Such a list stands beside no other list and carries no rule for odd entries.
- **"Not here yet" and "what changed"** had each a second answer to what batch 293 answers (what an offer says, what was chosen before); one stands.
- **The six hundred characters of a refusal** cut the sentence that counts the rest (COLLECT-SAYS-1, shoulds 1 to 3): fewer are told in full first. Of another company nothing is told, now with a test.
- **With batch 295:** a list of the company that a rule reads and a question is picked from stands once; the cards use the one form of ticked rows, whose boxes say what is wrong with them.
- **The assistant's first call:** 16,307 bytes before, 16,355 with everything in, 29 left of 16,384. Purposes were shortened, the limit was not raised. **The next new kind has no room.**

### Functions that two pieces state in full
`staff_member_closed_part` and `staff_part_waits`: the last text of batch 294 with the lines of A5, BANK-RULES-1, TOGETHER-1 and EXPLAIN-1, in that order; `onNoForm` holds the same. `bank_lines_plan`: the text of 0433 with BANK-RULES-1's lines. `bank_apply_statement`: the text of 0433 with CARD-1's. `ledger_source_lines` and `_balances`: stated last in 0417, their setting last in 0446. None is stated by batch 295 as well.

## Checked in the lane (no run on GitHub)
@@CHECKS@@

## Open, none a must of its read
BANK-RULES-1 shoulds 1 to 3, CARD-1 shoulds 2 to 4, TOGETHER-1 should 1, OUTSIDE-1-A5 should 1. The undo of a made record says a warning by the same code as the booking; no test of its own has a design for it.

## Test it yourself
The walks stand under this heading in the records of the pieces. For the join, in the demo as owner: make a type with an action, say on that action that a line is needed and only warn; make a rule for rows that makes such a record and does the action; put "Book" on the row and "Book what the rules know" on the list. The second leaves the row and says why; the first shows the words before the yes.

## Next
One read of the join. For it: `make` and `undoing` in `row-make.ts`, `isOwner` in `item-costs.ts`, `bank_shown` in 0446, `listsOfTheCompany` in `engines-in-use.ts`, the last texts of the two lists of closed parts (0438, 0439, 0444, 0445). It lands only after the owner's own yes.
