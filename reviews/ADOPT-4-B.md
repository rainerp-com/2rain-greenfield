Verdict: ACCEPT
608b094260f6c4b4ce654939a5d7ae1904409b14
**For the owner.** I took the code apart and pressed it on my own cases. A company without books, or whose first day is still to come, bills, is paid and makes papers void, and nothing is booked. Once the books begin, papers and account were equal to the cent in every case I pressed.
No old bill came in twice, also with eight people at the same moment. Nobody in another company or at another customer learns that there is a first day.
**Needs doing by 5 January, and it is not this work's fault:** an older test has fixed dates and turns red by itself from 6 January on, on main too (should 1).

RAN = PostgreSQL 16 in the sandbox, Node 22.24.0 (the project names 22.22.2), tests beside this file. READ = in the code. **No must.** RULE ZERO (READ): no type, trade or page is named. I saw the verdict and the first lines of the other reader's file by accident, before my presses; I did not read the rest.

**1. One question.** READ, every function of the database that names the first day (62), and the TypeScript. `books_begun` is asked by the issue, the void, the payment in another currency, online payment and the words. The writer, journals, months of income, closing, stock at cost, the tax return and the reports keep the stored day, and refuse before it. Closing a day to come is refused, so no closing can stop billing before the first day.
- The one pair at odds is the last day before (RAN): an old bill is booked that day, a payment of that day is not, and the payment cannot be used on it. After midnight the payment enters, the use goes, and it is equal.
- First day moved back over papers (RAN): all are named as not in the books, none enters, each can be made void. One with sales tax can do neither, until the day is moved again, which goes while nothing is booked.
- "What is owed" on the last day before, the first day and today, after an old use was taken off and its bill made void outside (RAN, also with the use months ago): equal each time.

**2. Each function against its last definition. RAN.** Ten changed, each only at the named places. The same change, line for line, on BATCH-306 (97e68af1e8). With ADOPT-2 (f74737314c) in both orders, on its own base, on 306 and on 307 (b8caa12979): the same functions, no difference. Both change `pay_stand`, `ledger_posting_coverage`, `opening_bills_read`; the lines of both stand.

**3. The check at commit.** By pressing I found no way to a paper that belongs in the books and is not there. Planted by the owner of the tables (RAN): an issued paper of 30.00 turned into one outside. Nothing at commit asks whether that note is true (READ); "Issued, but not in the books" names it, and papers and account differ by 30.00. With a void planted beside it, that list no longer names it (should 3).

**4. Rights and companies. RAN.** A person of another own company, a stranger, another customer and an unknown company get no answer, by the company and by a paper. A clerk learns "not begun" and not that a day is set. The inner question and the table are closed to the program's login. No right is new (READ).

**5. Locks and time. RAN.** Eight at once, 32 different numbers, with and without books: all in, no deadlock. One number eight times: one in, seven refused. 300 bills by three people while the first day was set: 106 outside, 195 booked, equal; setting the day waited 5 ms; 158 ms a bill at the start, 190 ms at the end. A list commits each row by itself, fifty at a press (READ), so 2,000 is the same thing forty times; 2,000 themselves were not pressed.

**6. Controls. RAN.** All five are red for the harm they name, and green again. No harm to money was found without a control; "never with a use on it" in the kernel has none, and is a second lock behind the page's own refusal (READ).
- **`carried-in-counts-as-not-sent`: the cause is the calendar, not slice 1.** The list "Issued, not sent" reaches back 400 days; the test's bill of 2025-11-20 fell out of it on 26 December 2026. With that date at 2025-12-10 the control is red for its declared reason (3 where 2 are expected).

**Shoulds**
1. **Before 6 January, on main:** `document-sends-carried.test.ts`. Its paper of 2025-12-01 is 400 days old on 5 January 2027. RAN with a paper past that age and no other change: two cases red. Cure: work the dates out from today, all before the first day the test sets. The one of 2026-01-05 falls out on 10 February.
2. `open_item_post_v1` asks `books_begun` first and the day after it, each by its own clock. Exactly at midnight a paper of the first day could get the note and no entry (READ, not pressed; the coverage would name it). Cure: work out `today` first.
3. The coverage leaves out a paper by its two notes. Ask its state too, so that only a void paper is left out.
4. Say on the last day before that a payment of today goes on a booked old bill from tomorrow on, once it is brought in. After the join an online payment for such a bill is refused for that one day too (READ).
5. Where the first day is set or moved back: say how many papers would lie inside the books without an entry, and that those with sales tax wait for the accountant.

**NOT CHECKED:** a browser, the real sign-in, a full run on GitHub; an online payment pressed (READ alone); the TypeScript of the join on 307, which is ADOPT-JOIN-1's.
