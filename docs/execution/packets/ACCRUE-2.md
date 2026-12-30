# ACCRUE-2: the last ways one cost could be offered twice

Status: CODE FINAL
CI tier: pull request

Base: `packet/ACCRUE-1` at f99393592c (accepted). Read at 9bc28ba5a2 (one must, five shoulds) and accepted at 2986901b20 (`claude/review-ACCRUE-2-code-2`: three shoulds); all are taken. No database function, table, login or right of a person is new; those of ACCRUE-1 have other names (below).

**FOR THE OWNER, in plain words.** When something is taken back or archived and entered again, "Expected and not here" no longer offers its cost a second time. Finished work that surely is the same is taken off, and "Everything" says so. For hours it is never decided: a pay that was taken back and booked again looks the same as a wrong day set right. Where nobody can know it, the row says "Look first", names each old one with its amount, and nothing can be drafted. To read the list of finished work a person now also needs the right to see whose bill a bill is; whoever may not see that is shown no such list. Everything stays closed: no company can add these rules yet.

**RULE ZERO.** Which blocks make this, and can a company build the same? The same list, rules and buttons as ACCRUE-1; no new block. One answer more on "Say what it is". Tested on made-up types (a glaze job, a fee note, a pay day).

| Part | What it does now | Test (PostgreSQL), control |
|---|---|---|
| 1 Finished work entered again | An old record that was archived or called off, of the same supplier and currency, whose bill stood at the month-end: with the same day and name its 1,140.00 is taken off, and December holds 1,140.00, not 2,280.00. Only the day, the name or the amount the same, two old ones or two new ones: "Look first" | `no-bill-yet-done`, `ac2-work-again`, `ac2-never-guess` |
| 1 The first bill never named the work | Taken back, of just as much, and a later bill names the work: taken off. Any other that was taken back, or one of just as much that still stands: "Look first" | `no-bill-yet-done`, the same two |
| 2 Hours (the must) | A pay record that was in the books at the month-end and was archived or called off later: "Look first" names it and the new one, each with its day in the books. December is neither offered 1,200.00 again nor taken away. "Was not in the books on 31 December": 1,200.00 is offered. "Paid up to" 31 December: no row. The first answer counts for that month-end and those before it, never for a later one | `no-bill-yet-hours`, `ac2-pay-again` |
| 3 Our own entry for the old bill | While it stands the new bill says "Look first" and names the entry; after its opposite 650.00 is offered. The same for finished work | `no-bill-yet-taken-back`, `no-bill-yet-done`, `ac2-entry-stands` |
| 4 An old bill without days | Named on the new row with its day and amount. Nothing is taken off, and the row can still be drafted | `no-bill-yet-taken-back`, `ac2-no-days` |
| 5 "It is expected again" | Before the press it says for which month "does not come any more" was said, and that this is taken back as well | `no-bill-yet-corrected`, `ac2-takes-back-more` |
| Should 1 | An entry that is posted stands where only something unsure speaks against it. It has a state of its own now, "Posted, and something is asked", under "To look at" until a person has answered; then "Posted for now" or "Twice in this month". The row says what is asked, and the way out both ways: said that it is the same, its opposite is offered. "Is for no work of this supplier" is said once for a bill and counts for all of it; "is something else" is for one work | `no-bill-yet-done`, `-hours`, unit, `ac2-asked-is-shown` |
| Should 3 | Work that was taken off whole stands under "Everything" as "Not expected 0.00", with its reason and the answer "is something else: both are owed" | `no-bill-yet-done`, `ac2-says-so` |
| Second read, 3 | No answer takes back "is something else" or "is for no work". Before the yes a person reads what to do instead: say that it does not come. For hours: "Paid up to" | `no-bill-yet-done`, `-hours`, `-corrected` |
| Should 4 | A bill on two cost accounts, booked and taken back on one day: our entry for each account is found | `no-bill-yet-taken-back`, `ac2-two-accounts` |

**Names.** `main` has another engine called "expected", so this piece is `northstar.no_bill_yet`: files, tests, change kind, buttons, refusals, lock key, and all of `0414_no_bill_yet.sql`. The IDs of the source, its columns, parts and states begin with `northstar.nobillyet:`, for an ID allows no "_" before the colon. At f8fca1f721 `main` held these names nowhere.

## Decisions
- Work that was called off is compared by its name or amount alone only with work of its month or of one beside it (unit test). Should 2 says "the same month or the next". I took the month before as well: a job entered again with its right, earlier day would else be offered twice without a word. A row that was taken off whole is shown once for a work, at the first open month-end: many would fill the 2,000 rows of a list.
- A draft that is not posted yet still cannot be posted while something is unsure. A paper that says its days keeps "Twice in this month": it has no answer "something else", only the opposite. "Look first" for work and hours has a way out on "Say what it is": "… is something else: both are owed", "… was not in the books on …". It is kept as the word `apart` of 0414.
- **Whose a bill is** was not asked for by the rule of finished work. It stands on the bill, whose list that rule already asks for whole. The rule now asks for that link too, so it reads nothing a person may not see (control `ac2-whose-bill`). I took this for no new right and no wider look; if the reader sees it otherwise, only the row "never named the work" hangs on it. A finished job cannot be archived through its page while a bill names it, so in the tests that archiving is a storage step; calling it off goes through the page.

## Known limits
- Work that was called off and is entered again with a day two or more months away is offered beside its old bill without a word, also with the same name and amount: 1,140.00 twice.
- A day in the books that is changed on the pay record itself, not entered again, changes December too: it goes by what the record says today. That is right, and nothing on the row says that it was another day before.
- A paper that says its days and is taken off whole gives no row, as in ACCRUE-1. Work that was called off and says no day is asked about by its name or amount for ever.
- Work entered again with another day, name and amount all at once, another supplier or currency, or an old record archived before the new one was finished, counts as other work. So does a bill without the work's name that comes to another amount and still stands, and one that is dated before the month the work was finished in. Two different jobs of one supplier on one day with one name cannot be told apart once one of them is archived.

## Checks
- **PostgreSQL, on this code, all green (with each file's frame):** `no-bill-yet` 5, `-carry` 6, `-twice` 8, `-done` 15, `-hours` 8, `-lists` 3, `-merged` 4, `-taken-back` 17, `-corrected` 14, `-customize`.
- **Controls:** of the 26 of ACCRUE-1 and the 10 here, the five whose tests changed in this push ran again, red as declared and restored: `ac2-asked-is-shown` (new), `ac2-pay-again`, `ac2-never-guess`, `ac1-paid-hours-again`, `ac1-paid-later`. The other 31 were red at 2986901b20.
- **No database:** both type projects, eslint, prettier, `check-expected-red.sh`; the unit files of this piece and `step-buttons`. **Preflight** ran in parts (this machine is slow for it whole) and has two reds that are the same, word for word, at 2986901b20, so I left them and the joiner has to look: `declarations` (TS2742, `namedRecords` in `apps/api/src/assistant-endpoint.ts`, no file of this piece) and `general-block`: against `main` it counts `party_name` 17 times and `fulfillment` 4 times in `no-bill-yet-read`, `-action` and `-post`. Against 2986901b20 it is green. `test-lock-observability` fails on this machine ("cannot record its lease") and did not come to its end.
- **At 2986901b20, not run again:** `books-gaps-journals`, `source-rights-everywhere`, language coverage, `part-pairs`, the 56 architecture files (five red for the machine: four want real Docker, one "cannot record its lease"). **Not tested:** clicks in a browser; the speed with 10,000 records. `main` is not merged in and nothing is renumbered: the joiner does it.

## Test it yourself
Customize, "What is expected": add the finished work of a supplier. Finish a job of last month, post its bill of last month, call the job off and enter it again: "To look at" asks for nothing, and "Everything" says why. Enter it with another day: "Look first" names the bill.
