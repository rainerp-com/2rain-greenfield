# BATCH-301 — bills that arrive by mail or as a photo, and paying a paper online

Status: BUILDING (second part: 299 and 300 are in, 296 comes)
CI tier: pull request
Branch `packet/BATCH-301` from `packet/BATCH-299` at 53d3851dea. Integrator lane: no new feature. Critical: money, keys, outside content, rights, what acts with nobody watching. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Fill from file", workflows, the button block, lists over a source; each piece widened them (its record). The join adds no page, block, button or right.

## For the owner: NOT approved yet, everything new, checked against the picture of the database
**Everything stays closed: no mail service, app at Microsoft, payment service, reader of papers, key, address or program exists or is started, and nothing reaches outside.**
**New logins (3), each for one program of its own, none with a right on a table:**
| Login | What it may do, in plain words |
|---|---|
| `north_star_mail_worker` (7 functions) | Hands the emails somebody said yes to over to the company's own mail server, opens and renews the keys of such mailboxes alone, and finishes a sign-in at Microsoft that an owner began. |
| `north_star_mail_reader` (6) | Fetches mail from the mailboxes a company connected for reading, and opens the keys of those alone. |
| `north_star_pay_listener` (3) | Hears the messages of a payment service at one address, and opens the key that checks them. |

**Gone:** the two logins of the old card connection, one of which could book by itself, with its seven tables and 42 functions.
| New functions a login may call | In plain words |
|---|---|
| The pages (40): mail, 18 | Connect, test, word, take over and end a mailbox; sign in at Microsoft; who reads it; take the words of an email away; let mail start a workflow; settle or withdraw an email; stop an address; which mailbox sends, and one file of an email. For the owner of the company, or whoever connected it. |
| papers, 4 | Ask whether a paper may be read now, keep the answer and what came of it; let handed-in files start a workflow. |
| paying online, 18 | Make and end a connection; ask for a payment and end the link; book what came, take back what went back, look at a payout. |
| Reading lists (10) | Mailboxes, mail sent, mail received, stopped addresses, papers that were read, payments, payouts, and the link beside a paper. |
| The program of workflows (7) | The next email or file that starts one, what failed, whether a run may still have it, and taking the words of papers away after a year. |
| The program of connections (2) | One question to a payment service, and its answer. |

**New tables (18), reached by no login:** ten of mail, two of papers and files, five of payments, one of which mailbox an email left from. **One column** more for the sign-in: whether a kind of decision is retired. **New rights:** "ask for payment online", off for everybody and in no role. **New clocks:** none of a company's own; three programs ask when something is due, and none is started. **Ticks:** none.
**To hear.** (1) Once a company turns it on, papers that strangers send, and photos that anybody with the right to add a file hands in, go to the AI service without a further press. (2) It makes drafts only. (3) A payment online is booked, taken back and brought to the bank only by a person's yes. (4) An installation with rows of the old card connection is not upgraded; it stops and nothing is lost. The thirteen points of PAY-ONLINE-1 and the questions of MAIL-1 stand in their records and wait for you.
**Before anybody opens paying online** (the last read, should 1): a payment paid before the account was connected here has to say "Look first whether it is in your books already", or it may be booked twice. Not built.

## The pieces, each a merge commit of its own: PIECES IN BATCH-301
| Piece | Migration | Reader |
|---|---|---|
| BILL-IN-1 `3c8f392a2a`, with MAIL-1 and MAIL-2 | 0450 to 0455; its own 0408 is dropped, 0418 is the same bytes | 390 to 392 |
| PAY-ONLINE-1 `6f31194160` | 0456 | none |
| WAIT-DAY-1 `8b937ea829`, by a note | none | none |
| BATCH-295 `e91e67b544`, by a note: its end, with 294's | none | none |

## What git joined and was not right
- **One list of keys.** MAIL-1 and BANK-LINK-1 each made the list of logins, the guard and the reader of keys. There is one of each: the list names both kinds, the guard is the same text, the login of the bank's program still finds nothing where no service is registered. What the passkey signs is asked of this one connection: the movements of an account, or the mailbox. `one-key-list`, new: each login opens its own kind alone, another owner signs neither.
- **Paying online in another currency** met CURRENCY-1 for the first time. Booking, taking back a part and bringing a payout now say before the yes what it is worth at home and what the paper gains or loses; behind the locks it is worked out again, and a rate nobody read books nothing. `online-payment-abroad`, new: 500.00 USD of a paper at 1.30, booked at 1.45 (725.00, gain 75.00); 200.00 goes back, 300.00 stays at 1.60; the payout goes to an account in dollars, and 0.00 USD waits.
- **One way to make a payment on a paper** (`paper-payment.ts`), for a line of the bank and for money that came online; the words of CURRENCY-1 moved into it.
- **Buttons of a ready list** got fixed numbers in both batches; the way of BANK-MATCH-1 stays.
- **The rights test of the mail's lists**, owed since BILL-IN-1: six lists, each right taken away in turn. For the reader: who reads a mailbox and may not open the record an email answers sees an empty field, and nothing says why. "Papers that were read" does say it.
- **A run that stopped for want of a reader of papers** offered "Go on", and the database refused the press: its list did not know the reason (0454 has it). The test that came with WAIT-DAY-1 found it.
- **Rulings that were missing:** `file_readings` names a record of a company; ten tables of mail name none; a file refused on a draft undoes itself alone. No change kind or part of one is new, so the closed lists of the ready forms need no row; workflows and buttons of an engine stay closed as they are.

### Functions two pieces state, and which text won
| Function | Last text of the base | Now |
|---|---|---|
| `connection_key_logins` | 0433 | 0452: the mailboxes and the services of 0433 |
| `connection_key_login`, `connection_kind_guard`, `connection_staff_authority` | 0433 | unchanged; MAIL-1's were the same text |
| `connection_secret_read` | 0433, then 0450 | 0456: that text, and never the signing key of a payment service |
| `connection_secret_put` | 0451 | 0456: that text and the same line |
| `connection_staff_terms` | 0433 | 0452: both kinds. PAY-ONLINE-1's words stand in `..._general`, which it calls |
| `ledger_entry_planned` | 0439 (CURRENCY-1) | 0456: that text and one line, what stayed of a payment |
| `bank_receipt_void_guard` | 0439 | 0456: that text and the exception for money the service gave back |
| `workflow_may_go_on` | 0418 | 0454: one reason more |
| `bank_match_make`; `bank_apply_deposit`, `bank_deposit_candidates`; `staff_decision_registration` | 0427; 0211; 0092 | 0456, as the piece has them; nobody else changed them |

Compared in the picture of the database: of the texts before, only the lines each piece changes are gone. `card_home_money` of CURRENCY-1 goes with the table it stood on.

## Pages and the assistant
The assistant's first call: 49 bytes left of 16,384 before and after. `record-parts-budget` and `own-pages-speed` are green. The ten recorded pages differ by the script and the style sheet alone.

## Checked in the lane (no GitHub run was started)
- Both type checks, the build with its declarations (it found one type that could not be named, cured), eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, boundaries, the shipped release, the demo, the lineage, reachability, language coverage. Both pictures of the database were made anew. Of preflight its long architecture step was stopped; the files of it that the join touches ran alone.
- **PostgreSQL, 30 files, more than the 25 of the rules** for the two notes and the cures. Mail: `mailbox-outbox`, `mailbox-lists`, `mailbox-reading`, `mail-received-lists`. Papers and workflows: `workflow-papers`, `workflow-file-starts`, `workflow-mail`, `workflow-clock`, `workflow-wait-day`, `paper-form-clicks`. Keys: `one-key-list`, `connection-core`, `outside-rows`, `-pages`, `-walls`. Paying online: all eight `online-*`. Books: `bank-match-papers`, `money-to-bank`, `currency-settle`, `ledger-entry-plans`, `staff-decision-registry`. Pages: `record-parts-budget`, `own-pages-speed`. Not all on the last tree: the mail, papers and bank files ran before the end of batch 295 came in, which changed pages and tests.
- **Unit and architecture:** the files that both sides changed or that list what there is.
- **Controls run red and restored:** the five of the join (`b301-...`).
- **Not here, by JOIN-RULES-1230:** the whole suites and the controls whose lines did not move. The full run on GitHub answers them.
- **Red on the base too, left to BATCH-299:** `ready-before-doors` (0438, 0444), `staff-review-kinds` (three fields nobody ruled on), `source-report-rights`, `unit-parts`, the names `currency_*` in `new-document-names`, the spaces of three files. A control of REPORT-TWO-1 (`rt-marks-without-their-right`) points at the live text now.
- **Red here for want of a real Docker:** one case of `repository-hygiene`.

## Test it yourself
Nothing can be opened yet. On invented services: `test/postgres/online-payment-abroad.test.ts` and `one-key-list.test.ts`, with the recipe of FIELD-MEANING-1; about a minute each.

## Second part: 299 and 300 in one landing with this batch
| Piece | Commit | Migrations |
|---|---|---|
| BATCH-299 | `f81921ecdc` (first at `8872b4db9`) | 0438 to 0445 |
| BATCH-300 | `932ebd369d` (first at `68660f2fb`) | 0446 to 0449 |
| this batch | | 0450 to 0456, by the script |
- **An act that the database refused inside a press of several steps showed "Your app is not available"** (LOOK-ONLY-1 beside the presses of this batch): it asked about rights in a transaction that was over. It says its reason again; control `b301-refused-inside-a-press-says-nothing`.
- **What a payment service kept of a payout in dollars** is written with its currency. **Where dollars go back, the page says that the gain or loss booked with the payment is taken back too.**
- `online-payment-abroad-more`, new: all of it goes back, several in one press, the fee on a line in dollars, back after the payout; the last two by a person who posts no journals.
- Every function that two sides write was compared in the picture of the database by a script: none lost a line. The pins of the company rules and the picture were made anew.
**For the next merge (batch 298):** `connection_kind_of_another_login` is not in this tree. Where it or its follower is asked, ask `takes_payments_in IS NULL` too, or an owner can make a key for a program out of a connection that takes payments.

## Next
The read of the join. For the short look: `connection_staff_terms` in 0452, `ledger_entry_planned` in 0456, `pressed` and `saidAbroad` in `online-payment-book.ts`, `bookPaperPayments`. When BATCH-298 is on main, there has to be one way to send mail and not two. When the batches before land: merge main, number anew.
