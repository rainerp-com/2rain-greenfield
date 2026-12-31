# BATCH-296 — rules for rows, cards and their papers, bills that are not here yet, companies as one, "say what changed", a proof of what the assistant read

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-296` from `packet/BATCH-294` at 0a51e8a756. **It holds batch 295 at b4920fac54 (with 293, 294 and main as that batch has them), so it lands right after pull request 398.** The read of the join says ACCEPT at b20d36da9c, no musts (`claude/review-BATCH-296-join`). Integrator lane: no new feature. Critical: money, rights, company separation. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Lists over a source, buttons, conditions, reports and rules that a company declares itself; each piece widens blocks that stand (its record). The join adds no page, block, button, table or right.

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
| Said anew, 14 functions | Bringing in, matching and undoing lines know what was made of a line and whose card it is on; the two lists of closed parts got longer; two that reports read by got a setting; `bank_shown` gives the same answer faster (below). |

**Stays closed in the real sign-in,** alone and inside a set, in the program and in the database: every button of an engine and `declareMatching`; `declareRowRule`, `declareNoBillYet` and `declareOddRule` whole; and as parts: a rule that goes by itself (`alone`; nothing calls that run either), a button with several lists, chosen lines, answers or addresses, a bill with a customer on each line (`eachCustomer`), a report that says what changed (`explain`).

**Worth knowing.** Who may match bank lines says whose card an account is (two new acts of `bank_apply_statement`); from that day that person sees the lines of that card: day, words and amount, never a balance. **From the first day in the real sign-in:** Collect says when work can be billed but no press finds it; fifteen older parts that were closed alone and open inside a set of changes are closed there too. **The assistant's proof is not kept yet in the real sign-in's chat:** that chat is off; were it switched on, an act would leave a row that says its proof was not written down, and an answer nothing. Batch 298 brings it, and the chat stays off until then.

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
- **A rule did a move past a warning that nobody read** (BANK-RULES-1 with AI-WARNS-1). At the row the words now stand before the yes, and the yes is to them; where many rows go at once, and in a run of the AI, the row stays with the words; the undo says them too. `batch-296-warned` tests both. The unit test of AI-WARNS-1 names the new file, and asserts that no condition can stand on the Post of a journal.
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
`staff_member_closed_part` and `staff_part_waits`: the last text of batch 294 with the lines of A5, BANK-RULES-1, TOGETHER-1 and EXPLAIN-1, in that order. `alone` and `explain` stand in the first alone, for their kinds are no kinds of a ready form; the others stand in both, and in `onNoForm`. `bank_lines_plan`: the text of 0433 with BANK-RULES-1's lines. `bank_apply_statement`: the text of 0433 with CARD-1's. `ledger_source_lines` and `_balances`: stated last in 0417, their setting last in 0446. None is stated by batch 295 as well.

## Checked in the lane (no run on GitHub)
- **On f720bf30f1,** after which only the note, three test files of batch 295, two hand-kept lists of the architecture tests and this record came in: both type checks, `check-expected-red.sh` (9,393 entries). **On its last changes of code:** the declarations of the build, eslint and prettier on what the join changed, `regen-shared --check`, shards packed (909), document names, language coverage, records, shipped release, demo, lineage; of the architecture files hygiene, reachability, tenant inventory, the surface rules, three on the CI, the live targets of the controls, savepoints, undo tables, record names, general blocks and one copy.
- **PostgreSQL, green with batch 295 in, each on the tree of its time:** cards (3), the bank (4), rules for rows (4), what is not here yet (2), the proof and jobs of the assistant (2), companies together (2), `odd-entries-books`, `report-explain`, `collect-says`, `button-lists`, `closed-parts-in-sets`, `outside-rows`, `field-changed`, `workflow-proposals`, `books-parts-wall`, `ready-before-clicks`, `own-pages-speed` and the two of this join. More than the 25 of the rules, for batch 295 came in last.
- **Red before and cured:** `row-rule-lists` and `card-asked` (above), and two files of ACCRUE between midnight in UTC and in the company's zone; their days are one zone's now.
- **`source-rights-everywhere`:** green on the last tree but for the last three test files of batch 295 (633 s).
- **TOGETHER-1's report, once, as the brief asks:** seven companies, 42 pairs, 2,000 links: 0.85 s, and 0.10 s for which kinds are linked, the machine busy (0.72 s and 0.07 s in its record).
- **Unit:** the files both sides changed that the join touched, and those of the new kinds. `step-buttons` and `design-writes` take minutes here (6 and 4), the first with batch 295 alone as well.
- **What goes together** (`part-pairs.json`) answered anew by its script: 747 sets, no order open, the 503 refusals as they were.
- **Controls of this join:** eight of eleven run red and restored by the runner. The other three were seen red, but not once more after their manifest was corrected, for the note said to finish: `b296-asked-paper-is-no-rule`, `b296-refusal-keeps-its-counts`, `b296-collect-of-this-company`. So were four of COLLECT-SAYS-1. **Moved and not run:** `a5-chosen-lines-closed`, `card-asked-other-currency`, `xp1-every-pair`, `t1-hidden-company-said-by-rights`.
- **Not run here; GitHub answers them:** the whole suites, the page budget, preflight as one run (its steps ran one by one, but for `lock-observability`), and the pieces' own controls whose lines did not move.

## Open, none a must of its read
BANK-RULES-1 shoulds 1 to 3, CARD-1 shoulds 2 to 4, TOGETHER-1 should 1, OUTSIDE-1-A5 should 1. The undo of a made record says a warning by the same code as the booking; no test of its own has a design for it. From the read: `everyReadOf` should name the gateway as well as the version, `fulfillmentTable` wants a general name, and `agent-trail.ts` says migration 0413 for 0441.

## Test it yourself
The walks stand under this heading in the records of the pieces. For the join, in the demo as owner: make a type with an action, say on that action that a line is needed and only warn; make a rule for rows that makes such a record and does the action; put "Book" on the row and "Book what the rules know" on the list. The second leaves the row and says why; the first shows the words before the yes.

## Next
What batches 298 to 302 have to state again when they meet this one stands in the read, "For the next merge"; the most important is `bank_match_undo`. It lands only after the owner's own yes.
