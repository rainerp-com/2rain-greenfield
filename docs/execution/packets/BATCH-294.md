# BATCH-294 — the bank: lines that find their entries, what was chosen before, files for other programs, rows from a service

Status: BUILT
CI tier: pull request
**Batch 293 lands inside this batch: one pull request and one full run for both, from this branch.** What is new for the owner in batch 293 and in batch 292, which it holds, stands in `BATCH-293.md` and `BATCH-292.md`.
Branch `packet/BATCH-294` from `packet/BATCH-293` at 06f115299b. Integrator lane: no new feature. Critical: money, outside connections, rights. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Lists over a source, the button block, saved views, "What a field starts as", an action that waits; each piece widened one that was there (its record says how). The join adds no page, block, button or right.

## For the owner: everything new. YES of 30 December 2026 to landing it CLOSED
**One new login:** `north_star_rows_worker`: asks a service for the movements of an account. It reads no table and may run four functions. No service is registered and nothing starts it, so it does nothing today. **No new tick and no new clock.** "The pages" are what answers a person's browser; "the lists" are the same pages when they read.
| New | What it is, in plain words |
|---|---|
| Tables of the bank | `bank_statement_accounts`: which accounts have statements. `bank_imports`: what came in, when and by whom. `bank_lines`: each line of a statement, once. `bank_match_sets`: one row for each match. `bank_line_totals`, `bank_entry_totals`: how much of a line and of an entry is matched. `bank_match_proofs`: why a match was sure. |
| Tables of a connection | `outside_services`: which services there are (none). `outside_takers`: what their rows may fill. `outside_feeds`: which account of which service fills which of ours. `outside_fetches`: each time it was asked. `outside_rows`, `outside_row_versions`: what it sent, in every form it had. |
| Other tables | `list_files`, `list_file_rows`: which records stood in which file for another program, never what it said. `choice_memory_forgotten`: that a choice is not to be proposed any more, as a fingerprint. **The only right on a table:** the pages read and add there. |
| The pages, bank | `bank_lines_review`: what a statement would bring. `bank_match_lookup`: a line and what fits it, also on own accounts, and of another own company only for who has both rights there. `bank_match_hold`, `bank_match_undo_plan`: hold what a match or its undo touches; they tell nothing. |
| The pages, files | `list_file_make`: notes a file, a record in one alone. `list_file_take_back`: it counts no more, with a reason. `list_files_read`: the list of them. |
| The pages, connections, for the owner alone | `outside_put`: fills one in. `outside_key`: a new key. `outside_end`: ends it. `outside_key_gone`: the key is taken away there. `outside_ask_now`: ask now. `outside_review`: what is read before the yes. |
| The lists | `bank_source_lines`, `bank_source_statements`, `bank_source_matches`: lines, statements and matches. `bank_record_matched`: one word on one record: matched, waits, void or none. `outside_source_feeds`, `outside_source_rows`: connections and their rows. |
| The new login alone | `outside_due`: which connections are due, IDs only. `outside_begin`: one ticket for one page. `outside_answer`: hands in what came. **An older one is narrower and also its own:** `connection_secret_read` opens a sealed key, for each login only of its own kind. |
| Older functions, said anew, same callers | `bank_apply_statement`, `bank_apply_match`, `bank_apply_discard`, `bank_apply_line_post`, `bank_apply_deposit_void`, `bank_match_review`, `bank_completion_review`, `bank_reconciliation_review`, `bank_source_not_matched`, `ledger_own_money`. |
| 77 inner functions nobody can call, 37 guards | They hold: no line and no entry is matched twice; a matched one is not changed or undone behind the match; a made file stays as it was; history is never removed; a key is touched only by its own kind of login. |
**What a yes can do now:** one yes to a match makes the payment, issues it, uses it and books a small difference, each by the person's own right, and one undo takes all of it back. A matched payment, journal or step between own companies is not undone from its own page while its statement is open.
**What stays closed in the real sign-in.** Whole: `declareMatching`, `declareStartingValue`, and buttons that start an engine. As a part, alone and inside a set: booking a match by itself (`byItself`; nothing calls it either), an action that waits for the bank (`bankMatched`) or for a field that was changed lately (`unchangedFor`), a file in a layout or kept (`fileLayout`, `fileOnce`), an amount in words (`words`). No connection can be made: no service, and nothing binds a transport.
Compared with batch 293 by the picture of the database, this is all: 16 tables, 22 functions a login can call, 1 login.

## The pieces
| Piece, taken at | Migration | Reader |
|---|---|---|
| BANK-MATCH-1 `56c0e1d31f` (with BANK-LINES-1) | 0426 to 0429 | operations 313, 314 |
| CHOICE-MEMORY-1 `b885c221c5`, as the note corrected | 0430, 0431 | operations 315 |
| PAY-FILE-1 `4a05268136` | 0432 | operations 316, pages 312, 313 |
| BANK-LINK-1 `c78ff2e59d` | 0433 | none |
| LOGIC-MUST-1 `3916567b43`, by the note of the orchestrator | none | none |
| NIGHT-CONTROLS-4 `2e002262ee`, by the last note | none | none |
| Batch 293 at `89f8447c15`, last: after the read of its join, with batch 292 and main; its final record came after the read | none | none |

## The join, by meaning
- **Closed parts.** The bank's and PAY-FILE-1's texts of `staff_member_closed_part` lacked the fourteen rows of FORMULAS-1; all are in every text again. Inside a set the database asks `staff_part_waits` alone, and there none of the new parts stood. `words` was open that way: a set of the ready forms' kinds with it was admitted with nothing opened. The rows are in 0429 and 0432, and in `onNoForm`.
- **A record cancelled for good** (the should of the last read of BANK-MATCH-1). It counts for "wait for the bank" only while an action leads from its stage back to the one that posts. The design says which stages those are, the ledger that nothing of it is in the books. A payment or a journal is asked of the ledger alone, as before.
- **A link filled in from what was chosen before** (CHOICE-MEMORY-1 beside TOTALS-RULE-1) is held for the write at once, like one from a place. It is a precaution: presses that make records already wait for each other, so no control can turn it red; six at once are tested.
- **Excel** (EXCEL-OUT-1 beside PAY-FILE-1). Every list gives an Excel file since batch 291. A view that keeps its files gives none beside them, or a record would leave twice; a view with a layout gives its one text.
- **The form of a button** (BUTTON-FORMS-1 beside the bank): a file and boxes to tick are asked in the newer form, what is wrong stands under them. A link fills in no file, no tick and no key, and a key goes to no small form beside it.
- **What an engine tells of its rows** (BANK-LINK-1 beside START-1) is asked after the views; one that is too much or too slow is named and keeps no other from being told.
- **One helper for IDs of ready buttons** (`without-fresh-ids`): the bank's own way in `company-rule` went.
- **Two lists of refusals had `outside` twice**, of the visitors' door and of the rows; one hid the other's words. One line now.
- **The log.** The new login writes no words of a line to the server's log (three lines, as 0047 and 0116).
- **The first question to the assistant**: 16,373 bytes on batch 293, 16,418 with the new kind, 16,369 now (limit 16,384). Two purposes are said shorter (`declareFollower`, `declareLinkLater`).
- **Where MAIL-1 meets this:** `connection_key_logins`, `connection_key_login`, `connection_kind_guard` with `kind_guard`, `connection_secret_read`, the two `connection_staff_..._general` and the ask `secret` stand in 0433 and `step-engines.ts`. MAIL-1 puts its row into that one list and keeps the one guard; a second statement stops at the first name.

### Functions that two pieces state in full: the last text, compared with each piece's own
| Function, its last text | Stated before in | What differs |
|---|---|---|
| `staff_member_closed_part`, 0432 | 0415, 0428, 0429 | every row of each; compared as sets, none is missing |
| `staff_part_waits` | 0416, 0419 | 0429 and 0432 put their rows into the last text and stop where it is another |
| `bank_apply_statement`, `bank_lines_plan`, `bank_lines_review`, `bank_take_back`, `bank_source_lines`, `bank_source_statements`, `bank_import_name`, `bank_counted_since`, all 0433 | 0426, 0427 | what a connection needs; BANK-MATCH-1 did not change them after the commit BANK-LINK-1 began from |
| `bank_match_lookup`, 0429 | 0427, 0428 | the wrapper; nobody states it after |
| `bank_line_bound`, `bank_lines_matched_stay`, `ledger_entry_planned` | | BANK-MATCH-1's own |

## Checked in the lane (no run on GitHub)
- **On the last tree:** both type checks; the build with its declarations (it found one fault that the type check does not see, in `match-steps.ts`, cured); prettier; `regen-shared --check`; `check-expected-red.sh` (9,150 entries); shipped release, demo, lineage, document names; the database picture made anew: no change.
- **Before the last merge:** eslint on what the join changed (afterwards on what changed since); preflight. It ended red here for this machine only: the types for memory (green alone, above) and `records`, which asks for an old commit this copy lacks. Its architecture step was stopped, one test does not end here.
- **PostgreSQL, green on the tree each ran on, not all on the last:** 39 files, more than the 25 of the rules, for the cures asked their own: the bank (8), rows from a service (3), files for other programs, a field changed lately, the memory (5), closed parts (2), rights (3), and those of batch 293 that the join touched, with the page budget and `own-pages-speed`; after the last merge the two of the menu's numbers. "200 open entries in under a second" took 1,006 ms once beside other work and passes alone.
- **Unit and architecture:** the 47 files of what was joined; after the last merge seven, and the pages' pictures.
- **Controls seen red here and restored:** `b294-given-up-for-good`, `b294-kept-view-no-excel`, `b294-by-itself-in-a-set`, `b294-words-in-a-set`, `happened-older-runtime-refuses`.
- **Not run here; GitHub answers them:** the whole suites, the pieces' own controls whose lines did not move, the tests batch 293 changed beside the menu's. One test of `repository-hygiene` needs Docker.

## Test it yourself
In the demo, as owner; the whole walks stand under this heading in the records of the pieces. BANK-MATCH-1: add the ready lists and buttons, bring in a statement, press "Match with the books", say yes, undo it: the books are as before. PAY-FILE-1: a view of payments with "Each record stands in one file at a time" gives a file once, and refuses the second. CHOICE-MEMORY-1: two records with the same choice, and the third proposes it. BANK-LINK-1: "Connect a service" says that none can be connected yet.

## To know
- **js-yaml 4.3.2 to 4.3.3** (GHSA-2xrw-5p2q-h55j, published 30 December, high): a helper of the code checker only, not in what we ship. The audit is red on every branch until this is in.
- **From the read of the join, a condition before either opens:** where a company puts "a field was changed lately" on the Issue of a payment as a warning, the assistant and a change of many records go past it without a person reading it; "refuse" holds. Both are closed in the real sign-in. The cure is packet AI-WARNS-1.
- **Found on batch 293 at the commit this began from, cured here:** a module of the menu that a live part may not reach (the reading of a door stands in `menu-count.ts` now), and three tests that did not know its new function, its new part of a form and its larger page.
- **A field that was changed lately, with "warn", is not said in the review of a match** that makes the payment: that review does not prepare the Issue. "Refuse" holds there too. **A payment that stands in a kept file** and is undone with its match is made void without the word the void on its own page says; the file is refused at its next download and names it.
- **The type check of the tests needs 5.10 GB** (5.08 on batch 293) and has 5.24 on GitHub. One more batch may not fit. Raising the number is the orchestrator's.
- `match-steps.ts` is the piece's own text: a paper's own entry is ticked first. The pinned texts of `company-rule` differ from batch 293 by new offers and by three sentences of "Move money", which works for every account with statements now; both releases there are the same bytes.
- The records of the pieces name the numbers of their own time.

## Next
One read of the join. For it: the end of 0429 and of 0432; `neverBooks` in `bank-matched.ts` with `bankMatchedFact`; `stillChosen` in `module-runtime-interpreter.ts`; `exportDeclaredList`; `control` in `step-button.ts`; the end of `prepare` in `notice-read.ts`; the table for the owner. The owner said yes on 30 December to landing closed batches once tested and read; opening anything needs its own yes.
