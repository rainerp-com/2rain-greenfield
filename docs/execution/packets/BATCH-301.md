# BATCH-301 — bills that arrive by mail or as a photo, and paying a paper online; with batches 296, 299 and 300 in one landing

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-301`, on main with batches 293 to 295 (pull request 398). **It holds batches 296 (pull request 399, first), 299 and 300 whole; by the note of 31 December batch 298 merges this branch and the pull request is for 298.** Integrator lane: no new feature. Critical: money, keys, tax, outside content, rights, company separation, what acts with nobody watching. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Fill from file", workflows, buttons, lists over a source, rules, reports, paper layouts, the role form; each piece widened them (its record). The join adds no page, block, button or right.

## For the owner: everything new, checked by a script against the picture of the database and main
**Three new logins, each for one program of its own that is not started. No login gets a right on any table. No clock of a company's own.** 39 new tables that no login reaches, 129 new functions a login may call, 226 inner ones nobody can call.
| New login | What it may do, in plain words |
|---|---|
| `north_star_mail_worker` (7 functions) | Hands the emails somebody said yes to over to the company's own mail server, opens and renews the keys of such mailboxes alone, and finishes a sign-in at Microsoft that an owner began. |
| `north_star_mail_reader` (6) | Fetches mail from the mailboxes a company connected for reading, and opens the keys of those alone. |
| `north_star_pay_listener` (3) | Hears the messages of a payment service at one address, and opens the key that checks them. |

**Gone:** the two logins of the old card connection, one of which could book by itself, with its seven tables.
| New functions a login may call | What they do |
|---|---|
| The pages, 88 | **Batch 296, 17:** `row_make_keep`, `_undo`, `row_makes_of`, `row_rule_accounts`, `_looked`, `bank_row_hold`, `bank_rows_open`: a rule makes something of a row, and what stands of it. `bank_paper_lookup`, `_apply`: which line a paper belongs to. `no_bill_yet_read`, `_say`, `_take`, `_draft`: a bill that is not here yet. `agent_trail_write`, `_rows`, `_contents_of`: the proof of what the assistant read. `ledger_together_goods`: papers two own companies made for each other. |
| | **Batch 299, 23:** six acts of currencies (`currency_apply_…`), five that read them (`currency_…_read`), `posting_rule_worth_read`: what an amount is worth, before a yes; `open_item_settle`, `_preview`: a gain or loss; `ledger_entry_doubts`, `_moving_in`, `_opening_review`, `_account_rests`, `_account_used` read, `ledger_apply_opening` posts old balances and months or takes them back; `ready_set_read`, `_keep`, `_go`: a ready-made start. |
| | **Batch 300, 8:** `tax_return_review`, `_undo_review`, `_apply`, `_did`, `_companies`: file a tax return, take the last one back. `report_papers_make`, `_list`, `_read`: papers for the rows of a report. |
| | **Batch 301, 40.** Mail, 18: connect, test, word, take over and end a mailbox; sign in at Microsoft; who reads it; take the words of an email away; let mail start a workflow; settle or withdraw an email; stop an address. Papers, 4: may a paper be read now, the answer, what came of it; files start a workflow. Paying online, 18: connect and end a service; ask for a payment, end the link; book what came, take back what went back, look at a payout. |
| Lists, read only, 20 | What was made from rows; lines and their papers; rates, papers and month-ends in other currencies; accounts we propose; the first day of the books; tax line by line; the returns; papers of a report; and ten of mail, papers read and payments. |
| The program of workflows, 7; of connections, 2 | The next email or file that starts one, what failed, may a run still have it, the words of papers taken away after a year. One question to a payment service, and its answer. |

(One counts twice: the pages and the lists both have the papers of a report.)
**New tables:** rules 2, cards 2, missing bills 2, the assistant's proof 3; currencies 4, ready-made start 4; tax returns 2, papers of a report 2; mail 11, papers and files 2, payments 5.
**New rights:** six acts of currencies (`bookkeeping_currency_…`), which "all rights" holds and no page has a button for; `currency_rates_write`, "type exchange rates", and "ask for payment online", in no role and by name alone. **New boxes on a role (3),** off for everybody until a company ticks them: "Reads the bank lists, and matches nothing", "Opens the page of its own company", "May close the books of its own company". Two ready roles, as data.

### LIVE from the day this lands
1. **You said yes on 30 December: the first day of the books can be moved or taken off,** by who may set up the books, while nothing stands but openings that were wholly undone. **2. And an account can be switched off while there is no first day.** Each is closed in one place.
3. **A booking in another currency than the company's own is refused,** with its tax, machines and goods. A company with no entry yet counts as CAD: one that is to begin in USD stands still from its first bill until we set its currency. Nothing is booked wrong.
4. The first day of a company with nothing booked stays once a month is closed, a bank statement is begun, or stock in the books has moved. Two new kinds of account to choose: exchange gains and losses.
5. **A save that would leave a text empty that must be filled is refused** and names the field; some saves that went through before will not.
6. Collect says when work can be billed but no press finds it. Amounts below zero keep their minus in seven places. An agreed deposit nobody can read stops the press. Who has no right hears "denied" for a record of another company, there or not. Fifteen older parts that were open inside a set of changes are closed there too.
7. "What was chosen before" may go by a date of the company's own, and no longer by a field above that this person is not shown. The two ready roles are offered in the real sign-in wherever the boxes of a role were opened, without the closed ones. "Save draft" on the approval form says so when a change went live meanwhile (all three: batch 300).

### Stays closed in the real sign-in
Buttons of engines (so rules, matching, currencies, filing tax, paying online), `declareMatching`, `declareRowRule`, `declareNoBillYet`, `declareOddRule`, `declareReadySet`, `declareEnginePart`, `declareReadyBefore`, records from a file, papers for the rows of a report, "say what changed", a first guess, the three boxes. No mail service, app at Microsoft, payment service, reader of papers, key or address exists; nothing reaches outside. The assistant's proof is not kept in the real sign-in's chat, which is off until batch 298.
**To hear before each opens** stands in the records of 296, 299 and 300 and of MAIL-1 and PAY-ONLINE-1. Above all: papers that strangers send go to the AI service without a further press, once a company turns it on; whoever reads posted books and posts journals can file a tax return; "Looks at the books" sees the customers of all your companies; a payment paid before its account was connected here may be booked twice (the page has to say "look first"; not built).

## The pieces, each a merge commit of its own
| Batch | Commit | Migrations |
|---|---|---|
| 296 | `43ee183123` (first at `a9c5e3fc58`, then `2a3b66cb2a`, `c110f6b0b`) | 0438 to 0446 |
| 299 | `f81921ecdc` (first at `8872b4db9`) | 0447 to 0454 |
| 300 | `932ebd369d` (first at `68660f2fb`) | 0455 to 0458 |
| 301: BILL-IN-1 `3c8f392a2a` with MAIL-1 and 2, PAY-ONLINE-1 `6f31194160`, WAIT-DAY-1 `8b937ea829` | | 0459 to 0465 |

## What git joined and was not right
- **A rule for rows booked a line in dollars at a rate nobody read** (296 with 299). At the row the rate and the worth stand before the yes and the yes is to them; many rows at once, and a run of the AI, leave the row to a person. `batch-301-rules-abroad`.
- **A payment that came online went past a warning of the company** (296 with 301). It stands before the yes; one that comes after the reading is read first. `online-payment-warned`.
- **An act refused inside a press of several steps said "Your app is not available"** (300 with 301): it asked about rights in a transaction that was over. It gives its reason again.
- **The ready roles would have read records of every type,** by whose card something was paid with (296 with 300). That list is left out of them.
- **Paying online in another currency** (299 with 301): each act says before the yes what it is worth and what is gained or lost, also taken back; behind the locks it is compared. All of it back, several in one press, the fee in dollars, back after the payout: `online-payment-abroad`, `-more`.
- **The closing of the books goes by what it does, not by its name,** in the program and in 0457, also for "not for these roles". `closing-by-name` runs a design where closing and opening again have swapped names.
- **Every word that batches 293 to 301 closed** is asked by hand-written lists, alone and in a set, in the program and in the database: `closed-words-301` (19 parts, 7 kinds, 3 boxes).
- **No robot stands where a person started a set, signed in at Microsoft or looked after a mailbox:** seven columns refuse it now (0454, 0459, 0460), and `standing-authority` asks 17 new questions for a person. Found by running it, as the board advises.
- **One list of keys** for services and mailboxes: each login opens its own kind alone (`one-key-list`).
### Functions that several batches state, compared by a script with each side: none lost a line
| Function | Last text | It holds |
|---|---|---|
| `staff_member_closed_part`; `staff_part_waits`, `staff_choice_grants` | 0458; 0457 | the rows of 296 and 300, and all before |
| `bank_match_undo` | 0447 | `bank.lineBooked` (296) and `currency_takes_back` (299) |
| `ledger_source_lines`, `_balances` | 0449 | 299's columns and 296's `enable_nestloop = off` |
| `bank_paper_part`, `bank_counts_twice` | 0449 | 296's text, currencies apart |
| `ledger_entry_planned`, `bank_receipt_void_guard` | 0465 | 299's text and the lines of paying online |
| `connection_key_logins`, `connection_staff_terms`; `connection_secret_read`, `_put` | 0461; 0465 | the bank's kind and the mailboxes; never the signing key of a payment service |
| `workflow_may_go_on` | 0463 | one reason more |

## Pages and the assistant
The assistant's first call: 16,307 of 16,384 bytes on main, 16,351 now, 33 left. Each batch fitted by itself; together they were 81 bytes over, so four purposes were shortened and the limit was not raised. **The next new kind has no room.** `record-parts-budget` and `own-pages-speed` are green.

## Checked in the lane (no run on GitHub was started)
- **On the last code:** both type checks, `check-expected-red.sh` (9,620), `regen-shared --check`, shards, boundaries, language coverage, document names, shipped release, demo, lineage; the build with its declarations, eslint and prettier. Both pictures of the database were made anew.
- **As the owner now asks (`agreement-early-check`):** the compiler, integration, agent and contract suites, all architecture tests, preflight; and all 749 unit files, for they still found something. Cured: two counts of the shipped application (six acts of currencies), engine words in the gateway, a unit test that reached a database, the size of the first call, the pins of two ready reports (red on 299 and 300 as well).
- **Red in the early check on GitHub (52924765619, 52924760784), named on the board since 04:04 and not here, cured on 31 December:** `books-parts-older` found a fault of the program: a company on an older version was refused every change, for the list of rights was the one of the new version; `candidate.ts` cuts it to what its design and the change declare (control `b301-an-older-company-keeps-its-list-of-rights`). The rest was the tests' own arrangement: the acts of currencies were never Tasks; dollars are set up before a line in dollars is booked (`books-ease-written`); `books-ease-jobs` and `ai-five-together` take "Other currencies" off a company page that every part together fills with 32 buttons.
- **The first full run (52928456936, on 6e01a3eae1): 947 jobs green, 26 red by the batch, one by a refused download.** What it found in the program: every report over the books took 2.5 times as long as in batch 296 (a page of `together-goods` 2.9 s for 1.1 s; `source-rights-everywhere` over its 20 minutes, 703 s now, its shop with lots in a file of its own), for PostgreSQL compiled `ledger_source_balances` anew for each call, 0.7 s where the sum takes 0.02 s: both readers of 0449 say `SET jit = off`, and `books-readers` keeps it so. A run without a person heard of another company's record that the right is missing, and not that a person has to say yes: it hears that first, before a record is looked at (`semantic-operation-gateway.ts`). All else was in older tests: what LOOK-ONLY-1 says to who lacks the right, dollars that have to be set up first and are told at home by several companies as one (`together-papers`), sums planted without their worth at home, a full page of buttons, three new columns, a form for who may not save it, a phone's camera, a parameter that moved, and one date: `tax-boxes` read through 30 December what is made today.
- **PostgreSQL, green:** the files named above and nearest to them, among them `standing-authority`, `look-only-walk`, `bank-match-papers`, `row-make`, `card-asked`, `currency-bank`, `role-choices-role`, `tax-boxes`, `row-papers`, `workflow-papers`, the five of mail, `ready-set-clicks`, `online-payment-door`. More than the 25 of the rules in all, for batch 296 came in four times.
- **Controls red and restored:** the 15 of the join and seven older ones whose lines moved.
- **To know:** the runner of the controls reads `$$` in a replacement as one `$` (`String.replace`), so such a control may turn red for a broken text and not for what it claims. 28 older ones hold such a sign; not touched here.
- **Red here for want of a real Docker, another user than root or the whole history:** one case of `repository-hygiene`, three of `dependency-boundaries`, two of `test-lock-observability`, one of `ci-checkout`.
- **Not here:** the whole PostgreSQL and browser suites.

## For the next merge
**Batch 298 merges this branch.** `connection_kind_of_another_login`, or what follows it, asks `takes_payments_in IS NULL` too, or an owner can make a key for a program out of a connection that takes payments; one way to send mail; the lists of guarded tables and the terms of the passkey hold both. **Batch 302:** files that were carried over (`carried_from`) start no workflow: `file_by_person` asks it.
**For the short look:** `row-make.ts` (the worth beside the warnings), `insideSteps` in `semantic-operation-gateway.ts`, `ledger_boundary_access` in 0457, `online-payment-book.ts`.
