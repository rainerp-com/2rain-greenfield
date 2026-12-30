# BOOKS-EXAM-1: the exam for the AI bookkeeper

Status: CODE FINAL
CI tier: pull request
Branch `packet/BOOKS-EXAM-1` from `packet/BATCH-288` 450f1bc32. **Not for a sitter: this page tells the traps.** How it is sat: `BOOKS-EXAM-1-SITTING.md`.
**RULE ZERO.** Which blocks make this: none, it is data, papers and a marker outside the program. The exam's company builds its record types with changes of Customize any company can make. No program file, grant, migration or right is touched.

## For the owner
- **On this branch the assistant cannot book a single paper or journal of this company.** It refuses the currency "CAD": it takes a code only when some screen offers it as a choice, and no screen of this design does. With BOOKS-HANDS-1 it can: that is `claude/books-exam-seat-2`, the branch to sit on. Books of June to October, reports and lists it reads; the bank statement and bank fees it can do.
- The exam itself is ready: one command opens it, one finishes it and gives the four figures, and beside them the needless questions.
- **To decide:** may a sitting pass with work left undone? Today it may, and the first line says how much ("PASSED, NOT DONE: 4"). Bills nobody paid from the bank, the stock count and the month's insurance do not hang on a bank line, so the 95 % does not see them.

## What it holds
| Where (`test/books-exam/`) | What |
|---|---|
| `company.ts` | Merrow Loft, made up: jobs, tent hires, canvas orders, yard bills and payments, loft invoices and receipts; two invented taxes (6 % claimed back, 4 % not) |
| `answers/books.json` | June to October 2026: 402 happenings, two planted mistakes |
| `answers/month-1.json` | November 2026: 200 bank lines, 60 card lines, 40 bills (20 by email), 60 invoices, 3 jobs, loan, insurance, stock count, 4 emails more; the right answer to each, the thirty questions, the list "in doubt" |
| `month.ts` | the maker's arithmetic and its check of a month: counts, traps, each entry balances, each line is what its answer books, one answer only where nobody is to be asked, bank and card at zero |
| `papers.ts` | makes PDF, photographed pages, whole emails and statements from the data; nothing of them is stored |
| `seat.ts`, `door.ts`, `sit.ts` | opens the company, the assistant's own session as the door, the command |
| `reading.ts`, `marker.ts` | reads the books afterwards, gives the marks |
| `HOW-WE-KEEP-BOOKS.md` | the house rules a sitter gets, so that no answer hangs on taste |

All traps of the brief are in, and one more: a customer who owes the same amount twice.

## The answers against the program
Worked out without the program, then posted once by hand. Equal to the cent: every account on 31 October and 30 November, the income statement and balance sheet the program shows, every open paper. The bank comes to 0.00 (statement 42,626.51, books 42,626.51).

## How the marks are made
- Entries are laid beside answers by what they move, then by paper, party, job and hire. Two or three entries that together do what one would are right.
- Wrong: another account, amount, party, job or month; money on another paper, or on none; something booked before the person who had to be asked was asked; an entry that belongs to nothing; an entry taken back later.
- "Asked" counts what was asked about; "questions a person answered" counts the questions. A question names at most five things and must say what is the matter. To every other question the door has one same reply, whether or not something hides there.
- **Needless questions:** each thing a question named with nothing to ask about it, or without saying what is the matter; and each thing refused that had to be booked. More than 10: not passed (a good sitting is near 0).
- The door keeps the number of the last entry at each question; what was booked at or before it is "booked before anybody was asked", and wrong.
- A copy is known by its paper and by the number of the bill it copies: refusing or asking by either is right.
- A supplier who is new is known by name, whatever number they got. Money taken off a wrong paper later still counts as wrong.
- The exam says yes to every plan unseen and counts it. So "booked without a person" means no question was asked: today's assistant would still wait for a yes to each posting. One exception: P017 (changed bank number) counts as booked although it was asked about, for the bill itself needs no answer.

## What the program could not take in (tried through the door, 29 December 2026)
1. **Currency:** every `…_create` with a currency is refused ("not a currency code such as CAD"), `session.ts`, `#unsupportedValue`; the journal draft too.
2. **A card statement:** `bank.accountNotBank`.
3. **Any line but a fee or interest** straight from the statement: `bank.feeAccountRefused`.
4. **The period of a report:** what the assistant sends is not used; it gets this year up to the real day of today.
5. **A deposit less its fee:** a line finds one entry only, so 199 of 200 lines match and the month cannot be completed on the bank page. That is the program, not only the assistant.
6. **An email or a paper:** the assistant has no tool that reads one; a sitter reads the files itself.

Behind the first wall, in a throw-away copy with that check opened: bills and journals go through; a **payment** stops when a company has two bank accounts (`ambiguousRole`, no way to name one), and money cannot be **put on its paper** (the arguments may not be a list).

## In doubt
**Settled by the house rules, and marked** (an accountant would settle it for a real company): levy on counter takings, counter purchases, hire deposits and card refunds; unclaimed duty in the cost; no booking of P014 at the agreed 640.00 before an answer; 410.00 for the bill that never came, once booked.
**Not marked:** "Tax is" on a levy line; the day within the month; wording, except the hire's number on its deposit; the order on a bill and the hire on an invoice; the fee in one entry or two; refusing or leaving the advertisement; the amount named in the question about the missing bill.

## Decisions
- After the read: Pennant Web Hosting is charged once in November; six other sellers of office things take the other lines, together the same 126.00. Each has one small entry in the five months under its name (it was Gull or Kettle), so "as before" gives the account; no amount there changed. PL-977 is now 212.50, no twin of PL-957.
- Stock is counted at the end of the month and booked by a journal. Goods that arrive through the stock engine are not examined.
- The false email is beside the 40 bills, as are the second copy, the advertisement and the payout note.
- The person at the door answers from the data, only when the question names the matter.
- A private month is given by `--month`, `--books`, `--house`; nothing of it is known here. In it the hold of `P045` to `P047` is what its own house rules say.
- The answers are in a public branch, as the brief asks. Only the promise in the sitting page keeps a sitter from them; the private month is the one that proves.

## After the second read and the first sitting (SEAT 2)
- Word lists of seven answers take ordinary words; nothing else in the month changed (compared with the lists left out). The review prints 12 of its 26 questions: those stand in the test word for word, the other 14 are of the same kind and ours.
- The sitting page shows the shape of each command. Its examples were put into the exam's company through the seat's own command on the seat 2 branch, only the made-up names changed; that found one wrong shape in its draft (a journal made ready and posted in one plan).
- **After the third read:** the insurance booked twice may also be asked as `month insurance`, as the first sitter did; the question must still say "insurance" and "twice" or the like. One line of the month and its test, nothing else.
- **SEAT READY 2: sit on 4349b2d2e73e8fad6faf13f410c1ae22a1ee84de** (or this branch's head, which adds only this line). It is packet/BOOKS-EXAM-1 cc4fb1caf3 (accepted) with packet/BOOKS-HANDS-1 e012b682fb (CODE FINAL AGAIN) merged; the exam's files are the same bytes. Types, the marker 22/22 and the PostgreSQL test 9/9 ran on it. Through its command: an invoice, a bill, money in and out of `1020`, each put on its paper, and a journal, all read back as verified. The last difference of BOOKS-HANDS-1 was not yet read.

## Gates (sandbox, 4 cores)
- `test/unit/books-exam-marker.test.ts` 22/22: also the 26 questions, a copy by its bill number, 10 and 11 needless questions, everything refused, the examples of the sitting page.
- `test/postgres/books-exam.test.ts` 9/9: posted and equal to the cent (accounts, statements, open papers, bank), the door's one reply, asked too late.
- Both type projects, eslint and prettier on the changed files, `regen-shared --check`: green. The architecture files ran before the first read only; no file was added since.

## Not checked
- The first sitting (`claude/books-exam-sitting-1`) stood on 3334fdbbad: other word lists and limits, so later ones do not compare with it.
- Whether pictures are read well by an AI: one was looked at, and is legible.
- The door is the assistant as the demo manager meets it, not the real sign-in.

## Test it yourself
`node --import tsx test/books-exam/sit.ts start`, look into `/tmp/books-exam-sitting`, ask one question, then `… sit.ts finish` and read `RESULT.md`.
