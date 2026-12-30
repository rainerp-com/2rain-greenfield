# ACCRUE-2: the last ways one cost could be offered twice

Status: CODE FINAL
CI tier: pull request

Base: `packet/ACCRUE-1` at f99393592c (accepted). Read at 9bc28ba5a2 (`claude/review-ACCRUE-2-code-1`: one must, five shoulds); all are taken. No database function, table, login or right of a person is new; those of ACCRUE-1 have other names (below).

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
| Should 1 | An entry that is posted stays "Posted for now" where only something unsure speaks against it; the row says what, and the way out both ways: said that it is the same, its opposite is offered. "Is for no work of this supplier" is said once for a bill and counts for all of it; "is something else" is for one work | `no-bill-yet-done`, `-hours`, unit |
| Should 2 | Work that was called off is compared by its name or amount alone only with work of its month or of one beside it | unit |
| Should 3 | Work that was taken off whole stands under "Everything" as "Not expected 0.00", with its reason and the answer "is something else: both are owed" | `no-bill-yet-done`, `ac2-says-so` |
| Should 4 | A bill on two cost accounts, booked and taken back on one day: our entry for each account is found | `no-bill-yet-taken-back`, `ac2-two-accounts` |

**Names (two commits of their own, only renaming).** `main` has another engine called "expected": what is likely to come. This piece is `northstar.no_bill_yet` now: its provider, constants, files (`no-bill-yet.ts`, `-source`, `-work`, `-read`, `-action`, `-post`), helpers, tests, controls, change kind (`declareNoBillYet`), buttons (`draftNoBillYet`, `answerNoBillYet`, `sayNoBillYet`), refusals and lock key. The words on the pages stay.
- **One name is not as ordered:** the IDs of the source, its columns, parts and states begin with `northstar.nobillyet:`. The grammar of an ID allows no "_" before the colon, and with it Customize offered the list no more, without a word (the PostgreSQL tests found it).
- **In the database** `main` has no table or function of these names, so none would be hit. The lock key `northstar.expected:` is main's too and had to go. All of 0414 follows, for `expected_…` would be read as part of main's engine: tables `no_bill_yet_words`, `no_bill_yet_takes`; functions `no_bill_yet_read`, `_say`, `_take`, `_draft`, `_lock`, `_journal`, `_entry`, `_gone`, `_immutable`. No company has them. The file is `0414_no_bill_yet.sql`.
- **Proof** against `origin/main` f8fca1f721: no file of this piece is there; no name, key, ID or file in this piece holds "expected" any more but the revision `expectedRevision` of every write; and `main` holds "no_bill_yet" in no spelling.

## Decisions
- Should 2 says "the same month or the next". I took the month before as well: a job entered again with its right, earlier day would else be offered twice without a word.
- A row that was taken off whole is shown once for a work, at the first open month-end, and not at each: many would fill the 2,000 rows a list may have.
- A draft that is not posted yet still cannot be posted while something is unsure. A paper that says its days keeps "Twice in this month": it has no answer "something else", only the opposite.
- **Whose a bill is** was not asked for by the rule of finished work. It stands on the bill, whose list that rule already asks for whole. The rule now asks for that link too, so it reads nothing a person may not see (control `ac2-whose-bill`). I took this for no new right and no wider look; if the reader sees it otherwise, only the row "never named the work" hangs on it.
- "Look first" for work and hours has a way out on "Say what it is": "… is something else: both are owed", "… was not in the books on …". It is kept as the word `apart` of 0414.
- A finished job cannot be archived through its page while a bill names it, so in the tests that archiving is a storage step; calling it off goes through the page.
- A bill that was booked and taken back on one day leaves no line in the books; our entry for it is found by what was drafted.

## Known limits
- A day in the books that is changed on the pay record itself, not entered again, changes December too: it goes by what the record says today. That is right, and nothing on the row says that it was another day before.
- A paper that says its days and is taken off whole gives no row, as in ACCRUE-1. Work that was called off and says no day is asked about by its name or amount for ever.
- Work entered again with another day, name and amount all at once, another supplier or currency, or an old record archived before the new one was finished, counts as other work. So does a bill without the work's name that comes to another amount and still stands, and one that is dated before the month the work was finished in.
- Two different jobs of one supplier on one day with one name cannot be told apart once one of them is archived.

## Checks
- **PostgreSQL, on this code, all green (with each file's frame):** `no-bill-yet` 5, `-carry` 6, `-twice` 8, `-done` 15, `-hours` 8, `-lists` 3, `-merged` 4, `-taken-back` 17, `-corrected` 14, `-customize`, `books-gaps-journals`, `source-rights-everywhere`. The snapshot of the schema was made again on PostgreSQL 16: only names moved.
- **Controls:** all 26 of ACCRUE-1 and the 9 here, red as declared and restored. `ac2-pay-again` breaks "Look first" now and shows 1,200.00; new are `ac2-two-accounts` and `ac2-says-so`. Seven redden a new test as well and say so.
- **No database:** both type projects, exit 0; lint and format of the files touched; `regen-shared --check`; `check-expected-red.sh`; language coverage (its obligations; the receipts of a whole run are not here). The unit files that read this piece or the catalogues it stands in, all green. `part-pairs` asked since ACCRUE-1 for the answers of this new part beside every other one (366 orders): they are made now by its own script, and every pair works, none is refused. Its ten shares were not run whole: only the answers of this part are new, and the script tried those.
- **Architecture:** all 56 files, 547 tests. Five are red for the machine and known from ACCRUE-1: three "matrix pre-lock" and one "matrix lock" want real Docker, one "cannot record its lease".
- **Not tested:** clicks in a browser; the speed with 10,000 records was not measured again, and finished work reads one statement more. `main` is not merged in.

## Test it yourself
Customize, "What is expected": add the finished work of a supplier. Finish a job of last month, post its bill of last month, call the job off and enter it again: "To look at" asks for nothing, and "Everything" says why. Enter it with another day: "Look first" names the bill.
