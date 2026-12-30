# ACCRUE-2: the last ways one cost could be offered twice

Status: BUILT
CI tier: pull request

Base: `packet/ACCRUE-1` at f99393592c (accepted). No migration, database function, table, login or right of a person is new or changed.

**FOR THE OWNER, in plain words.** When something is taken back or archived and entered again, "Expected and not here" no longer offers its cost a second time. What surely is the same is taken off. Where nobody can know it, the row says "Look first", names each old one with its amount, and nothing can be drafted. To read the list of finished work a person now also needs the right to see whose bill a bill is; whoever may not see that is shown no such list. Everything stays closed: no company can add these rules yet.

**RULE ZERO.** Which blocks make this, and can a company build the same? The same list, rules and buttons as ACCRUE-1; no new block. One answer more on "Say what it is". Tested on made-up types (a glaze job, a fee note, a pay day).

| Part | What it does now | Test (PostgreSQL), control |
|---|---|---|
| 1 Finished work entered again | An old record that was archived or called off, of the same supplier and currency, whose bill stood at the month-end: with the same day and name its 1,140.00 is taken off, and December holds 1,140.00, not 2,280.00. Only the day, the name or the amount the same, two old ones or two new ones: "Look first" | `expected-done`, `ac2-work-again`, `ac2-never-guess` |
| 1 The first bill never named the work | Taken back, of just as much, and a later bill names the work: taken off. Any other that was taken back, or one of just as much that still stands: "Look first" | `expected-done`, the same two |
| 2 Hours | A pay record archived after the month-end and entered again up to the same day counts there: no second 1,200.00. Not entered again, up to another day, two, or called off (the day of that is not kept): "Look first" with the amount | `expected-hours`, `ac2-pay-again` |
| 3 Our own entry for the old bill | While it stands the new bill says "Look first" and names the entry; after its opposite 650.00 is offered. The same for finished work | `expected-taken-back`, `expected-done`, `ac2-entry-stands` |
| 4 An old bill without days | Named on the new row with its day and amount. Nothing is taken off, and the row can still be drafted | `expected-taken-back`, `ac2-no-days` |
| 5 "It is expected again" | Before the press it says for which month "does not come any more" was said, and that this is taken back as well | `expected-corrected`, `ac2-takes-back-more` |

## Decisions
- **Whose a bill is** was not asked for by the rule of finished work. It stands on the bill, whose list that rule already asks for whole. The rule now asks for that link too, so it reads nothing a person may not see (control `ac2-whose-bill`). I took this for no new right and no wider look; if the reader sees it otherwise, only the row "never named the work" hangs on it.
- "Look first" for work and hours has a way out on "Say what it is": "… is something else: both are owed", "… was never paid". It is kept as the word `apart` of 0414.
- A finished job cannot be archived through its page while a bill names it, so in the tests that archiving is a storage step; calling it off goes through the page.
- A bill that was booked and taken back on one day leaves no line in the books; our entry for it is found by what was drafted.
- One control of ACCRUE-1 (`ac1-two-lists`) quotes the same line at its new indent. One unit test lists the new link.

## Known limits
- Work entered again with another day, name and amount all at once, another supplier or currency, or an old record archived before the new one was finished, counts as other work. So does a bill without the work's name that comes to another amount and still stands, and one that is dated before the month the work was finished in.
- Two different jobs of one supplier on one day with one name cannot be told apart once one of them is archived.

## Checks
- **PostgreSQL, on this code, all green:** `expected` 5, `-carry` 6, `-twice` 8, `-done` 12, `-hours` 6, `-lists` 3, `-merged` 4, `-taken-back` 16, `-corrected` 14 (each with its frame), `-customize`, `books-gaps-journals`, `source-rights-everywhere`.
- **Controls:** all 26 of ACCRUE-1 and the 7 here, red as declared and restored. Two old ones redden a new test as well and now say so (`ac1-paid-hours-again`, `ac1-any-stage`).
- **No database:** both type projects, exit 0; lint and format of the files touched; language coverage; `regen-shared --check`; `check-expected-red.sh`. The unit files beside it are green but `link-set-later` "only the listed doors", red in ACCRUE-1 already.
- **Architecture:** 548 tests. `record-names` was red by this piece and is cured: its list admits one read more, the name of a bill. Eight are red here for the machine: four want real Docker, two "cannot record its lease" (both named by ACCRUE-1), two look for older commits this shallow copy does not have.
- **Not tested:** clicks in a browser; the speed with 10,000 records was not measured again, and finished work reads one statement more. `main` is not merged in.

## Test it yourself
Customize, "What is expected": add the finished work of a supplier. Finish a job of last month, post its bill of last month, call the job off and enter it again: the list "Expected and not here" asks for nothing. Enter it with another day: "Look first" names the bill.
