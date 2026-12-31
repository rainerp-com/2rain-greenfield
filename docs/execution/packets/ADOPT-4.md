# ADOPT-4: papers of a company without books, or before their first day

**For the owner.** You keep no books and still have 12 unpaid bills from your old program. You can now bring them in, with their old numbers, and be paid on them.
You set 1 February as the first day of your books. Until now that stopped you from billing in December. Now you go on as before, and nothing is booked until that day.
A wrong old invoice of 80.00 that is in no books can be made void. Before, it stood for good.
When the books begin, all of these are older papers: they go in by your one yes (ADOPT-1), and customers owe the same in the books as on the papers, to the cent.
A paper with sales tax in it still waits for your accountant: it does not go in, and once the books began it cannot be made void.

Status: STATUS
CI tier: pull request
Slice 4 of `ADOPT-1-design.md` (N4, N5). Branch `packet/ADOPT-4` from bdef2f2612 with `packet/BOOKS-WORDS-1` b54c3ed8ad merged. Critical: money, a migration. No stop taken.
**RULE ZERO. Which blocks make this?** The ones that are there: the list "Records from a file" with its act, Issue, Void. No page, block or act is new, and no kind of paper is named. The tests use made-up types.

## What a person notices from the landing on
- **Without books:** the page of old open bills works. It says "Comes onto what customers owe" and no word of books. The old number stands once in a company; a void frees it. None of them waits to be sent.
- **A first day still to come:** issue, payment, use, credit and void go on, also asking to be paid online. Who sets up the books reads "The first day of this company's books is still to come" where a step has to wait for it; the others read what a company without books reads.
- **Void** of a paper that is in no books: goes, with no entry, if nothing is used on it. With sales tax inside, once the books began: refused, with the reason.
- "Issued, but not in the books" no longer names what is void and was never in them.

## One question, one place
`books_begun`: a first day is set, and it has come on the company's own calendar. The plan of an issue, the void, the plan of a payment in another currency, `pay_stand` and `books_first_day` ask it. The writer, a closed month, the first day itself, stock at cost, rules, months of income and journals are not touched.
`books_first_day` told a first day still to come as one that has begun. Now `begun` is the answer above, and `day_set`, told only to who sets up the books, says that there is a day. The sentences stand in `first-day-words.ts` alone.

| New or changed | Who may call it | What it does |
|---|---|---|
| `books_begun`, `open_item_old_number_free` | no login | the question; an old number once, in both tables |
| `platform.books_first_day`, `_of` | login `north_star_runtime`, as before | one answer more, `day_set` |
| table `platform.open_item_old_numbers` | no login reads or writes it | the old number of a bill without an entry; a row changes once, by its void |

Changed at one place each, from the text that stands: `open_item_post_account_plan`, `open_item_post_v1`, `open_item_carry_in`, `currency_paper_plan`, `pay_stand`, `open_items_not_waiting`, `open_item_sends_read`, `opening_bills_read`, `opening_bills_taken_back`, `ledger_posting_coverage`. Slice 2 changes three of them too, at other words. No right is new. Migration `0500_papers_without_books.sql`; 0498 of BOOKS-WORDS-1 became 0499 here. Numbers are given at the join.

## Decisions
- **What has an entry always goes back by its opposite**, also when the clock of the company is put back before the first day.
- **On the last day before the first day** an old bill is booked on that day, as today; other papers of that day are older ones.
- **A paper void outside the books stood on no day of theirs.** Without this, "owed on 14 January" listed it for ever beside an account that never held it. A page test found it.
- An online payment asked for before the first day finds an older paper after it: it has to be brought in first.

## Controls (`test/evidence/ADOPT-4.expected-red.json`)
CONTROLS

## Gates
GATES

## Test it yourself
Take the first day of the books away (or use a new company). Open "Open bills at the start day", paste two rows, say yes. Use a payment on one, make the other void. Set a first day in two months and issue an invoice. No page says books, and the journal is empty.

## Filed
- The act is called "Bring in as open when the books start" in `step-catalog.ts`, a file of slice 2: the one place where the page still says books.
- Slice 3: in "Start the books" a list of old bills under a first day that is weeks away now comes in without entries; it was refused before. The step of the balances still waits for the day.
