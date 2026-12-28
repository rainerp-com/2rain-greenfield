# FORTY-AGAIN-1 — the forty everyday tasks once more, on the code of batch 283

Status: CODE FINAL (tests and records only; one independent review follows)
CI tier: pull request
Branch `packet/FORTY-AGAIN-1` from `packet/BATCH-283` d11d42a25. Tests and records only: no product file, migration, right or tax rule.
**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Nothing is built. Every set-up is the draft of a form of Customize; what no form makes is a finding with its general block.

## Where this stands
Done. **39 of 40 pass; on 26 December it was 30.** 32 as the text says, 7 with another set-up, 35 waits for the accountant. No figure is wrong. Open: `packet/BATCH-283` is not BUILT yet, so it is not merged again; its cures were not run here.
K = clicked here in the real sign-in by the person named; S = the operations its pages send (`tasks-*`).
| # | Result | | In a word |
|---|---|---|---|
| 1 | PASS | K | 60,000.00 even; undone by the opposite journal |
| 2 | PASS | K | six steps, one approval each (`starter-install`, a company of its own) |
| 3 | PASS | K | four people with roles at once |
| 4 | OTHER SET-UP | K | ten made, row 7 refused, row 11 named; Nora brings the file, Priya cannot (A) |
| 5 | PASS | K | one bill, two machines of 14,400.00, bank 31,200.00 |
| 6 | PASS | K | 120 / 480 / 1,200 and 30.00 once |
| 7 | PASS | K | Draft, Open, Closed |
| 8 | OTHER SET-UP | K | 850.00; 120.00 and 1,320.00; Nora adds the suppliers (A) |
| 9 | OTHER SET-UP | K | 270.00; L-1 refused to the second; Nora lets a first-time customer in (B) |
| 10 | PASS | K | 400.00 held (account 2500, owner's ruling); L-1 out |
| 11 | PASS | S | 1,240.00 by one press, once |
| 12 | PASS | K | 20 and 5; 16 and 4; cancelled: nothing |
| 13 | PASS | S | 468.00; Omar is offered no yes |
| 14 | PASS | S | 270.00, 130.00 back, all 0.00 |
| 15 | PASS | K | two photos by Ilse, one taken off with a reason and put back |
| 16 | PASS | K | 356.00 and 8 to come; 468.00; Omar types it himself |
| 17 | PASS | K | 2 / 104.00, bank -104.00; Priya does all of it |
| 18 | PASS | S | one yes: delivered, out, 09:00 |
| 19 | PASS | S | 3.00 hours |
| 20 | PASS | S | 104.00, then 52.00 |
| 21 | OTHER SET-UP | S | the limit is typed as 999.99, "above" |
| 22 | PASS | S | 14.70 and 23.10, 491.40 paid |
| 23 | PASS | S | 270.00; without the pause 390.00 |
| 24 | PASS | S | 373.00 paid |
| 25 | PASS | S | 409.50; 58.80 and 23.10 left |
| 26 | OTHER SET-UP | S | 190.00, 142.50; the office enters the hours |
| 27 | PASS | S | 12 over, 24 left, next at 1,512 |
| 28 | PASS | S | 1,230.00 on day 17, once |
| 29 | PASS | S | 328.00, bank -45.00 |
| 30 | OTHER SET-UP | S | the 3.00 go to the goods (83.00), not to a price difference |
| 31 | PASS | S | one draft of 160.00, issued and emailed once by Theo |
| 32 | OTHER SET-UP | S | 1,500.00, 30 %, 3,500.00 to go; the project stands in two phases |
| 33 | PASS | K | 5 at 96.90 by one press, by Omar |
| 34 | PASS | K | 1 owed, then 0; 1,240.00, 387.60; one back 310.00; by Omar |
| 35 | WAITS FOR THE ACCOUNTANT | S | by hand: 96.90, then 4.04 |
| 36 | PASS | S | a kit, 23.10 |
| 37 | PASS | K S | 540.00, 1,230.00, 1,770.00 with bars; by the machine that was booked, nobody types it (S) |
| 38 | PASS | K S | a line for each group; the month's figures in S, smaller ones in K |
| 39 | PASS | S | 30,398.10 on both sides |
| 40 | PASS | K S | closed, a late bill refused by name, reopened, 300.00 again, closed |

## Findings, each with the smallest general cure (nothing built)
- **A. A role of one company adds no customer and no supplier** (4, 8): the right can be ticked, the list then shows neither "New" nor "Import from a file". Cure: ROLE-SHARED-2, under way.
- **B. A role cannot let a customer in for the first time** (9): sending works by the tick, "Enroll contact" stays the owner's. The owner's open question in ROLE-SEND-1.
- **C. Undoing a finish offers five frames as "EA, EA, EA, EA, EA"** (33). Cure: a choice of a line shows its item and number, on every link to a line. Two orders for one job read alike too (17).
- **D. A line with its account and no "Posting role" is refused** (5, 8) with "The application is not set up for this step yet ... openItemPost.lineRoleInvalid". Cure: the account says its kind.
- **E. Offered and then refused:** "Stock by item" in Omar's menu (16); "Void" on a payment to a role without it (10). Cure: menu and buttons ask the right first.
- **F. Wrong words:** closing again with "Books closed through now" left empty says "somebody else was faster" (40; the page knows the day); archiving a Ready arrival says "changed meanwhile" (16).
- **G. Codes instead of words:** the yes to a journal shows no account and no amount but a capability's name (1); the fill of a work order shows record IDs (12); a posted line shows `northstar.ledger:role.fixed_asset` (5).

## The start of the proof month: tasks 1 to 10 in a row, one database
609 clicks and 326 typed fields, undo and second round included; at the end bank 28,910.00, undeposited 400.00, prepaid 1,440.00, equipment 28,800.00, rent 850.00, held 400.00, owner 60,000.00: even. The design was there when the company opened: parts of it (rows from a file, spread costs, role boxes) are still closed to a signed-in owner, and the test deployment drafts nothing on such a company.
Slow or clumsy for the person: the six ready-made steps take 76 to 104 s each; four invitations use up the 30 sign-in requests of a quarter of an hour, then the first customer reads "Wait 12 minutes"; a machine goes in service by an entry and a line number looked up in the ledger; the first price is typed on a hire, not in a price list; "Record approvals" names a request by its ID, and the hire's page has two buttons "Approve"; neither the hire nor the machine shows the booking.
The clicked books hold small months; the full month's figures (3,140.80, 63,298.80) stand in `tasks-books`. The other shops' part of them is typed there.

## Gates (Node 22.22.2, PostgreSQL 16 of the sandbox), 0 failed unless said
- All ten `tasks-*` files; new `forty-again-ten` 485 s, `-making` 424, `-repair` 279, `-month` 259 (at most 168 MB); `starter-install` 705. Changed: the rental month places the list "Ready to check" itself, since batch 283 made that page a list.
- eslint, prettier, `regen-shared --check`, shards (840 to 843, provisional). Four architecture files 59 of 60, red only the known `matrix lock ...` (Docker).
- Types: 0 errors with 7,000 MB; with 5,120 MB out of memory, point 74 (a), not cured here. No control: no protection was added. **Not verified:** hosted CI, rows marked S by clicking.

## Test it yourself
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/forty-again-ten.test.ts` (8 minutes; prints clicks, fields and seconds of each task).
