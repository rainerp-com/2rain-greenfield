Verdict: ACCEPT
608b094260f6c4b4ce654939a5d7ae1904409b14
**For the owner.** I made up two businesses, one without books and one whose books begin in two months, and wrote down every figure first. After bringing old bills in, paying, crediting, using and making void, customers owed 226.83 on the papers and, once all was in, 226.83 in the books. It stayed equal after every later act.
No old bill came in twice, none slipped past an approval, and nobody has a right they had not. Hours on a wrong old bill can be billed again, once.
**Know this before you set a first day:** from that day an unpaid older invoice takes no new money until it is brought in. That button is still closed in the real sign-in, and an invoice with sales tax cannot come in, be paid with new money or be made void until your accountant answers.

RAN = PostgreSQL 16 in the sandbox, Node 22.22.2, tests beside this file. READ = in the code. **No must.** RULE ZERO (READ): no type, page or trade is named; no new page or act.

**1. To the cent. RAN** (`money-and-days`, figures pushed first in `expected.md`). No first day, and one in two months, in two orders: old bills, part paid, a credit that stands alone, a credit that names its invoice, a supplier, two made void, one typed again. Papers 226.83 / -110.00 and no entry; each group as expected; then 226.83, 106.73, 56.73, 61.73 after the later acts. "What is owed" equals the account on the last day before, the first day and today.
- **With slice 2 joined in** (f74737314c, its migration as 0501; `joined-with-ADOPT-2`): RAN. Its button brings these papers in, 53.43 and -210.05 as expected; before the day it says that the day has not come. This was not run in the lane. Git conflicts only in the schema picture, the kernel note and one list of a test.

**2. The day. RAN.**
- A business day that begins at another hour: a note before it, an entry after it. Dated before and issued after: refused. 40.00 paid before, for a bill of 100.00 of after: refused until the payment is in, then 60.00 = 60.00.
- First day later, or away: as without books. Earlier, over a paper: it cannot enter and says so; made void and issued again it has its entry. Moved under an entry: refused.
- Two issues, a use and a void while the day turned, six times: every issued paper has one note or one entry, drafts have none, papers = account. All issues of those rounds fell after the turn; the lane's own case has the review read before and pressed after. No other zone pressed by me; the lane's cases have three.

**3. Void outside.**
- RAN: money or a credit on it, also a credit that names it: refused. **Hours:** 128.00 on an older bill, void after the books began: free, billed again once, with an entry (`hours`).
- RAN, **online payment under way** (`online`): the day comes, or the paper is made void, or both, and then the customer pays: the 500.00 is kept and confirmed each time. Booking it afterwards: NOT CHECKED.
- READ: goods at cost are refused before the first day, so none hangs on such a bill. A plan over months is made only beside an entry, so none is left.
- A mail that was sent: NOT CHECKED. With tax inside, once books began: refused (control RAN).

**4. Old numbers. RAN.** Another customer, other letters, blanks around, a tab or a hard blank: refused. Another own company: free. Free after a void. Two customers at the same moment: one. One pressed while the books begin and one just after: one. "Ab /12", with a blank inside, is another number, as before (READ).

**5. Approval and rights.**
- READ: bringing in asks the right to issue that type, as before. What is new is that it works without books and before the day. Who may make void is unchanged; that it goes on an older paper is new. The record says both.
- RAN: the two inside functions are refused to the program's login; the two it may call answer nothing to somebody outside the company, and `day_set` only to who sets up the books. READ: no login reads the new table; the ten older functions are changed from the text that stands.
- Issued into books that have begun without an entry: not seen in any press. **Controls RAN, all five,** each red for its reason and green again.

**6. Words. RAN** (`pages`). The page of old bills says no word of books without a first day, nor before it, also to who may not set them up; only the act's own name does, which the record files. "What is owed", read by somebody who may not set them up, neither.

**Shoulds**
1. **Land it with slice 2, or after it.** Alone, old bills come in and, once the books begin, have no act that brings them in. The sentence then says "Bring it in with the open bills first", and that page answers "This number is there already". A way out stands: take uses off, void, type again (not with sales tax). Cure: that sentence names the button of slice 2.
2. **Say it where the first day is set, and at Issue before it,** to who sets up the books: unpaid papers with sales tax take no new money from that day until an accountant has answered. Until now such a company could not issue at all, so it met this at once; now it meets it on the first day. The record says half of it.
3. **The last day before the first day** (RAN): an old bill is booked, and the page tells a manager who has the right "It was not compared with the receivable account: that needs the right to read the books." Wrong, for one day. `readControl` in `open-accounts.ts` asks `begun`, the page asks the day before. Cure: ask both the same; test: that page on that day.
4. Without a first day a bill of **today** can come in as an old one, with no lines and no sales tax (READ; the same people may issue). One line on the page: for bills of another program only.

**NOT CHECKED:** a browser, the real sign-in, a full run; a paper taxed by a real issue; months of income pressed; another currency (the lane's case only); merging two suppliers with one old number; the migration on a filled database.
Beside this: `credit-frees-work.test.ts` is red here and on bdef2f2612 alike: its helper presses a first-day act that design has retired. Not of this branch.
