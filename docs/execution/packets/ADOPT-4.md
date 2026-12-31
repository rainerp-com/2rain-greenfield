# ADOPT-4: papers of a company without books, or before their first day

**For the owner.** You keep no books and still have 12 unpaid bills from your old program. You can now bring them in, with their old numbers, and be paid on them.
You set 1 February as the first day of your books. That stopped you from billing in December. Now you go on as before, and nothing is booked until that day.
A wrong old invoice of 80.00 that is in no books can be made void. Before, it stood for good.
When the books begin, all of these go in by your one yes (ADOPT-1), and customers owe the same in the books as on the papers, to the cent.
Two things wait. A paper with sales tax stays out, and once the books began it cannot be made void, until your accountant answers. And where an invoice needs somebody's approval, old bills do not come in without books: nothing would tell an old one from one of today.

Status: CODE FINAL (one full run and two reads follow)
CI tier: pull request
Slice 4 of `ADOPT-1-design.md` (N4, N5), from bdef2f2612 with `packet/BOOKS-WORDS-1` b54c3ed8ad merged. Critical: money, a migration. No stop taken.
**RULE ZERO. Which blocks make this?** The ones that are there: the list "Records from a file" with its act, Issue, Void. No page, block or act is new, and no kind of paper is named. The tests use made-up types.

## What a person notices from the landing on
- **Without books:** the page of old open bills works. It says "Comes onto what customers owe" and no word of books. The old number stands once in a company; a void frees it. None of them waits to be sent. Where Issue of the type asks for an approval, the page says that they cannot come in this way.
- **A first day still to come:** issue, payment, use, credit and void go on, also asking to be paid online. Who sets up the books reads "The first day of this company's books is still to come" where a step has to wait for it; the others read what a company without books reads.
- **Void** of a paper that is in no books: goes, with no entry, if nothing is used on it. With sales tax inside, once the books began: refused, with the reason.
- "Issued, but not in the books" no longer names what is void and was never in them.

## One question, one place
`books_begun`: a first day is set, and it has come on the company's own calendar. The plan of an issue, the void, the plan of a payment in another currency, `pay_stand` and `books_first_day` ask it. The writer, a closed month, the first day itself, stock at cost, rules, months of income and journals are not touched.
`books_first_day` told a first day still to come as one that has come. Now `begun` is the answer above, and `day_set`, told only to who sets up the books, says that there is a day. The sentences stand in `first-day-words.ts` alone.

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
- **No way past an approval.** With books the first day tells an old bill from a new one, and so it needs no approval. Without one nothing does, so none comes in where Issue asks for an approval. An owner who wants it otherwise has to say who answers for them.
- An online payment asked for before the first day finds an older paper after it: it has to be brought in first.

## Controls (`test/evidence/ADOPT-4.expected-red.json`)
Each was RUN here: red for the reason it declares, then green again.
`old-number-twice` (one old debt twice), `old-bill-past-an-approval` (a bill of today past its approval), `void-outside-with-tax` (tax taken back although nobody has said how), `issued-into-books-that-began` (a paper outside books that have begun), `void-of-an-entry-before-the-day` (a paper is void and its entry stands).
Of the older ones that name what I changed: `oo-1-source-key`, `oo-1-already-carried`, `oo-1-pre-seal-release` RUN, red. `carried-in-counts-as-not-sent` turns red for another reason than it declares, and does so on bdef2f2612 too (RUN there): not of this branch.

## Gates
PostgreSQL 16 in the sandbox, Node 22.22.2. **RUN and green:**
- Both type checks; eslint and prettier on every file touched; `regen-shared --check`; `check-expected-red.sh`.
- New: `old-bills-without-books` 9 cases (12 bills, two orders; one number at the same moment; a void against an entry at five lags), `first-day-to-come` 6 (the day comes by the clock of the company). Both call slice 1's kernel as an act will.
- Changed to what is true now: `opening-bills` 22, `words-without-books` 11, `bill-control-old-bills` 6, `online-payments` 26, `open-item-carry-in` 12, `open-item-posting` 9, `adopt-at-once`, `adopt-yes`, `ready-set-lists` 8. As they were: `adopt-papers`, `migrations`, and 41 more that name what I touch or list every table and login. 16 unit files. Eight of the 41 ran before the line on approvals was put into the migration, and not again.
- Migration 0499 of `packet/ADOPT-2` (6c5c500f3) and this one, put in in either order: the same 3,056 functions.
- `test/architecture` whole: 11 cases stay red, none of this branch, and ADOPT-1 names the same: 2 need the older history, 8 a real Docker or its lock, and **shard `postgres-976` is at 510 s of 480 by three files of other packets, which stops a full run**.

**NOT RUN:** a browser, the real sign-in, a full run on GitHub; the act of slice 2 on these papers; the set "Start the books" with a first day still to come and a list of old bills.
**Shards:** the merge put 490 s on `postgres-978` (limit 480), so `words-without-books` and the two new files share the new `postgres-979`.

## Test it yourself
Take the first day of the books away (or use a new company). Open "Open bills at the start day", paste two rows, say yes. Use a payment on one, make the other void. Set a first day in two months and issue an invoice. No page says books, and the journal is empty.

## Filed
- The act is called "Bring in as open when the books start" in `step-catalog.ts`, a file of slice 2: the one place where the page still says books.
- Slice 3: in "Start the books" a list of old bills under a first day that is weeks away would now come in without entries; it was refused before (READ). The step of the balances still waits for the day.
