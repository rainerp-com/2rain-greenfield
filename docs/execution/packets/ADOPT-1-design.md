# ADOPT-1: older papers enter the books as themselves. The design

**For the owner.**
- **The fault.** You bill for a year without books. Then your books begin. From that day an old invoice cannot take new money and cannot be made void.
- **The cure.** When the books begin, or on any day after, you read one list: "40 invoices and 6 payments, customers owe you 5,730.00". You say yes once. Each paper goes into the books on the day before they begin. After that it is a paper like any other.
- **Nothing is counted twice.** What the papers say and what the account says are held against each other, to the cent. If they differ, you read by how much and why.
- **One bad paper does not stop the rest.** It is named with its reason, and stays out until it is right.
- **What we found.** The way that lay ready in the database would have made the books wrong by 40.00, in silence, after an old payment was taken off and its invoice made void. This design books the whole paper instead, and there the books stayed right.
- **We need from you:** the answer to question 2 below. **From an accountant:** four answers; the first decides for every shop that charges sales tax. Until then those cases are refused, by name.

Status: DESIGN, CORRECTED after its read (`reviews/ADOPT-1-design.md`, REVISE, idea kept). What was changed stands in section 11, must by must.
RAN = pressed on PostgreSQL, script and answers in `ADOPT-1-trial.md`. READ = read in the code. Base: b058cad449.

## 1. What is true today
**RAN,** in a company that issued without books and whose books then began on 1 November. A paper "in the books" has an entry; an older one has the note `booksNotStarted` (`open_item_post_dispositions`).

| An older paper | New money or a new credit on it | Older money on it | Taking an older use off | Void |
|---|---|---|---|---|
| open | refused, `carryInRequired` | goes, no entry | - | refused, `voidBeforeBooks` |
| part paid | refused, `carryInRequired` | not pressed | not pressed; as for a paid one | not pressed; refused as ever while money is on it |
| paid | nothing is open | nothing is open | goes; both ends are open again | refused, also once it is open again |
| payment with money left | cannot be used on a new invoice: refused, `carryInRequired` | goes on an older invoice | goes | refused |
| credit | on a new invoice: not pressed, the same rule | goes on an older invoice | not pressed | not pressed unused; used, it is refused as ever |
| supplier's bill, supplier's payment | not pressed; the rule is the same (READ `open_item_verify_post`) | not pressed | not pressed | refused |
| in USD | not pressed; the same rule | not pressed | goes | refused |
| made void before the books | - | - | - | it is void, and enters nothing |

- A draft dated before the first day cannot be issued any more: `ledger.beforeBooksStart`. RAN.
- **No door leads in:** the act answers `adopt` with `invalidOperation`, `create` with `notDraft` (`open-item-capability-executor.ts:1004`). RAN.
- **A closed month:** with October closed the kernel lets nothing in on 31 October, and a paper that is in cannot be made void: `ledger.closedBooks`. RAN.
- **The first day still to come** (1 February): nothing enters before 31 January is over; and an invoice of today is refused too. RAN with one of 10 December. The second is a fault of its own, for the owner's list: who sets a day to come stops billing until then.
- **Dated inside the books** (issued without books on 20 November, books then set to begin on 1 November): the kernel refuses, `dateNotBeforeStart`. RAN.

**What BOOKS-START-1 has done of this** (READ, its record and code). *Done, not built again:* bills of **another** program come in as lists, each a new paper with one entry (`create`); such lists and the balances under one yes; the balances are held against what the papers put on the account; the list "Papers issued before the books began" (`ledger_start_stands`); the first day stays while a paper that was carried in stands. *Not done:* a paper issued **here** has no way in, so the set holds itself back wherever there is one (`start-the-books.ts:68`).

## 2. The rule: a paper is in the books whole, or not at all
**What lay ready is wrong.** The kernel's `adopt` books what is **left** on a paper. RAN, invoice 100.00 with 40.00 paid before the books:

| | Enters with what is left (0155 as it is) | Enters whole (this design) |
|---|---|---|
| on entering; new money of 10.00; older money of 5.00; each taken off | equal | equal |
| the older 40.00 taken off, then the invoice made void | **papers -75.00, account -35.00: 40.00 wrong, nobody is told** | equal, -75.00 |
| then the older payment made void | refused | equal, -35.00 |
| the figures for income by money received, invoice paid in full | the paper is owed 60.00 and 100.00 is used on it: the check of 0404 then refuses the report (READ) | owed 100.00, used 100.00 |

**So:** (a) an older paper enters with its **total**, never with what is left. (b) **Papers that hold each other's money enter together**, as a group: the invoice, the payment on it, what else that payment is on, and so on. A use has two ends of one amount on opposite sides of one account, so the sum of the totals of a group is the sum of what is open in it. (c) The kernel holds (b) at commit: no live use stands between a paper that is in and one that is out. That is its own rule for new uses today (`carryInRequired`), now also asked when a paper enters. RAN with a trial trigger: half a group is refused, either half; the whole group goes, 60.00 and 60.00.
- **Which groups:** those with something open. A group in which all is paid stays out: it comes to nothing. If somebody takes a use in it off later, it is on the list again and can enter then.
- **This changes WHOLE.md in three places.** A payment with money left needs no kernel of its own: `adopt` books it rightly (RAN: 25.00, credit on what customers owe, debit on Opening balances). A paid paper does enter where its money or its debt is shared with an open one. And not all of it is one transaction (section 4).

## 3. When, on which day, with which entry
- **Day:** the day before the books begin, always. **Entry:** one for each paper, `ledger_write_entry`, kind `opening`, reason `openItem.carryIn`. An invoice of 100.00: debit what customers owe, credit Opening balances. A payment or credit: the other way round. Suppliers: mirrored. No income, no cost, no tax line.
- **When:** as a step of "Start the books", after the accounts and before the balances; or later, by a button on the list "Papers issued before the books began". The set then no longer holds itself back.
- **Beside balances somebody typed.** RAN with the real plan of the opening journal. *Papers first:* a journal that says 120.00 where the papers hold 100.00 is refused with the difference; one that says 100.00 books it once. *Journal first:* with 100.00 owed and no papers in, refused; without it, the papers enter after and the account is right. **One double stays possible:** the same debt typed on an ordinary account ("Still to come from customers", 1300) stands beside the papers, 100.00 and 100.00, and the program cannot know. So where balances stand, the review shows every other account they hold as a thing owed or owing, with its amount, and asks "Is one of these the same debt?". Yes: nothing enters, and it says to take the balances back first.
- **The check.** Before the yes, after each group and at the end, for each account of customers and of suppliers and each currency: what is open on papers that are in = what the account holds. What is not in yet is a line of its own, never part of a difference. A difference stops the run and is told with both figures.
- **Made void afterwards:** as today for a paper that was carried in: the exact opposite on the same day. RAN. It is whole, so nothing stays over. The bank is not touched by it: a cheque from before the books that bounces also takes money out of the bank, and that line is booked by hand against Opening balances; the review of the void says so.
- **A paper that is in no books, made void:** allowed, with no entry, if nothing is used on it and it holds no sales tax. This program has nothing of it in the books, so there is nothing to take back. Today it is refused; a wrong old paper then stands for good.
- **Credited afterwards:** a credit that stands by itself goes on it like money. RAN, 20.00. A credit that takes back **lines** of it stays refused (`0375:405` looks for the entry of an issue): which account goes down is question 3 to the accountant. Its sentence says "with a journal entry", which cannot be done, because no journal reaches these accounts; it will name the credit that stands by itself.
- **Another currency:** at the rate of that day; without a rate, refused by name. RAN. **With an older use on it:** entered whole, it could not take new money or lose the old use (RAN, a dead end), because the use has no home amounts. So it is refused, with a way that works today: take the use off, enter both, put it on again. RAN: 111.11 USD, 150.29 against 150.30, one cent of exchange loss, booked.

## 4. Many papers, two people, a stop, a bad one
- **In pieces, not in one go.** RAN: 1,000 papers are equal to the cent, 12,340.00, but the last 900 of them took **63 s** in one transaction (the first 100: 2 s; the writer adds the month up again at every entry). For so long everybody else who books may have to wait. So each **group** is a transaction of its own, one press works for 8 s and goes on by itself, as a set does (`ready-set-run.ts:110`). A stop between two groups leaves the books right: every group is complete.
- **One yes** covers the exact list: every paper with its revision, total and what is left, the day, the accounts and the sums. It is kept with its groups; what changed since is not entered and is named. How it becomes a yes for each paper: section 4a.
- **A stop in the middle of a group:** nothing of it stands. RAN, cut after two of three.
- **Two presses at once:** the second is told that it is in. RAN. Taken in different orders they lock each other out (RAN, `deadlock detected`), so a group takes the turn of its customer or supplier first, as every use and every void does, and then its papers by their ID. It reads the group again behind those locks: a use put on, taken off, or a paper made void since the yes keeps the group out, by name.
- **One bad among a thousand:** RAN, nothing entered while one was wrong. So all are asked before the yes, and a group that cannot enter is listed with its reason and its way, and left out. The reasons: dated inside the books (move the first day while nothing is booked; "or make it void" is said only once N4 is there, from slice 4 on); a name that is archived; sales tax inside, also tax the company owes itself; a use in another currency; a kind of paper that is never booked, or that you may not issue; more than 250 papers in one group (take one older use off).
- **Rights:** none is new. To see and to do it: who may set up the books, and who may issue **each** kind in the group. The database asks both, at the yes and again at every press. Others learn how many are left out, and no more.
- **Companies apart:** the company is that of the yes, and each stored paper has to be of it, under its lock; a use cannot join two companies; plan, list and check take one company. A test of slice 1.
- **How long:** the time grows with the papers already in (the writer adds up the month at every entry): 2 s for the first 100, 63 s for the next 900, so 10,000 would take more than an hour (an estimate of the read). Slice 2 measures 5,000. Each group is checked by itself at its commit, the whole against the account at the end, not after each group.
- **Undoing the whole entry** is not in it. A paper goes out by a void; the first day then stays, and the review says so before the yes. A real way back needs "is in the books" to be able to end, and some twenty readers ask that today.

## 4a. One yes, many papers (must 1)
What was missing: `open_item_post_dispositions` and `open_item_carry_ins` each let one grant stand for one paper, a grant ends after 15 minutes, and a payment has no declaration of old bills. RAN by the read. **Both keys stay as they are.**
1. **The yes is stored.** The person's press is confirmed like every act on the books: attested by the login that attests, bound to the exact words sent, used up once (`ledger_consume_grant`). What it says is the list itself: company, first day, the two accounts of each side and currency, and the groups, each paper with type, ID, revision and total. `open_item_adopt_agree` holds that against the books and keeps it in one new table, `open_item_adopt_yeses`, which nobody can change and no login can read or write.
2. **It lives over many presses** and is bound to that person, that company, that day, that list, those revisions, those accounts and the design (release) it was read under. **It ends** 24 hours after it was given; and at once when the first day moves, an account is exchanged, another design goes live, or the person loses one of the rights. Then the groups still out need a new yes; those that are in stay in.
3. **Each group makes its own grants.** `open_item_adopt_group` (N1) takes the yes and the number of a group. In that one transaction it makes one grant for each paper out of the yes, uses it up, and writes the paper's entry, its row and its note under it. A grant made so names the yes and the group; the check at commit asks for the receipt of this very press, as for every other grant. So one grant still is one paper, and a grant outside a yes cannot be made.
4. **What a paper is, is read from its issue.** Side, direction, fields and rule come from the binding of the type's **issue**. No "Open bills at the start day" is asked of any type: a payment, or a credit that names an invoice, enters like the invoice. Which account stands on the other side is said in **one place**, `open_item_adopt_against` (Opening balances), so that an answer "no" to question 2 exchanges that.
5. **The rule of the group (N2) stands on the row of the note** (`open_item_post_dispositions`), not on the grant: it runs at commit for every way in, also for `create`, whatever kind of yes it came by.
6. **At commit (N3)** the plan names its papers; each has to have exactly one entry of this transaction on the day before the books begin, and per side and currency the entries come to what is open on the papers. If not, nothing of the group stands.

## 5. A company without books
It issues, is paid, credits and voids as today, and nothing asks it anything. New: it can type or bring in the **open bills of its old program**. The act that does this in a company with books (`create`) then leaves the note `booksNotStarted` and no entry; the old number is kept once per company. When its books begin, such a bill is an older paper like any other. It never waits to be sent: `open_items_not_waiting` (0243) knows a bill of another program by `mode='create'`, so it also reads the table of old numbers (must 3; a test before and after the books begin).

**A first day that is still to come stops nobody (slice 4).** Today a company that sets 1 February on 10 December cannot issue until February (RAN). Then: as long as that day has not come, on the company's own calendar, a paper is issued, paid, used, credited and voided as in a company without books, with the note `booksNotStarted`; when the day comes it is an older paper.
- *What it takes:* one inside function that says whether the books have **begun** (a first day is set, and today is not before it). It is asked where the plan of an issue decides between note and entry (`open_item_post_account_plan`: today `books_start` alone), by the void (N4), and by the two readers that hold "is it booked" against "are there books" (`pay_stand`, the hosted card), or online payment would refuse such a paper.
- *What it must not touch:* the writer and its refusals (`ledger.beforeBooksStart` stays for books that have begun, so nobody issues into last year afterwards); a closed month; the first day itself and what holds it; stock at cost, posting rules, months of income and journals, which still wait for the day; the wall between a paper that is in and one that is not. No paper may carry a later date than today, so none of them can lie inside the books, unless the first day is then moved back: such a paper is named, as today.
- *At midnight:* a review read on the last day and pressed on the first says something else, so it is refused and read again.

## 6. BOOKS-WORDS-1
**Rule:** while a company has no first day, no page, review, refusal or answer of the assistant says books, account or journal. The note stays with the paper. A booking that **failed** is always told, in the words of today.

| Where | Today | Then |
|---|---|---|
| Issue of an invoice, bill, payment, credit (`open-item-capability-executor.ts:3449`; the assistant says the same). RAN | "Total CAD 100.00. Account map 0. Books have not started. No journal entry." | "Total CAD 100.00." Also in a company with books "Account map 7." goes: it tells nobody anything |
| A step that books by a rule of the company (`posting-rule-step.ts:157`) | "The company's books have not started: set the books start ..." | Still refused, or it would be missing later: "This step cannot be done in this company yet. Ask who set it up." Who may set up the books reads today's sentence |
| What is owed, "Compared with the ledger" (`component-registry.ts:11984`) | "... this company has not started its books" | The section is not there |
| The page of old open bills (`open-item-step-engines.ts:380`) | "The books of this company have not started yet" | It works (section 5) |
| Goods taken or received (`component-registry.ts:5202, 5213-5224`), also in the preview of Customize, which belongs to no one company | "No journal entry is created." | That one sentence is not there. What is told of a booking that is **held or blocked** stays, word for word ("Closed books or inactive accounts hold the journal", "Missing costs block posting") |
| The tax report (`tax-report.ts:212`: issued, but not in the books) and the choice of a tax account (`tax-settings.ts:1161`), both open to a company without books that charges tax | They speak of the books and of accounts | Only to who may set up the books. To the others the report leaves that part out, and the choice is not there |
| The table of accounts at Issue, once books stand | to whoever issues | only to who may read the journal; the others read the total |

RAN: the list and the page of an invoice and of a payment say none of these words. Everything in the table but its first row is READ.

## 7. Questions
**Question 2 of WHOLE.md, to the owner.** *When your books begin, shall old unpaid bills stand against "Opening balances"? The other way is to count them as new income in the first month.* Example: 410.00 of old bills on 1 February. **Yes:** customers owe you 410.00, and February's income is 0.00. **No:** customers owe you 410.00, and February shows 410.00 of income that you earned before. We recommend yes. **Built the same for either:** the list, the groups, whole papers, the checks, the pieces, the void, the words. Only the second line of the entry differs; the writer allows Opening balances alone (`ledger.carryInCounterRefused`), so "no" needs a posting of its own, and an accountant's word on the tax in it.

**To an accountant.** Until each is answered the program refuses, by name.
1. *Sales tax inside an old unpaid invoice.* It would go in with the whole amount, and the tax still owed stands in the balances you type. Is that right, also for who pays tax only when paid? **Until then:** a group with sales tax in it stays out: "INV-12 holds 5.00 of sales tax. Your accountant has to say how it comes in." Most shops charge tax, so **for them this answer opens the whole feature.**
2. *An old invoice with sales tax is made void or credited after the books began.* In which return does the tax come back? **Until then:** refused.
3. *A credit for lines of an old invoice.* Does it lower this year's income or Opening balances? **Until then:** refused; a credit that stands by itself goes.
4. *A paper that was brought in is made void when its month is closed.* May the opposite stand on today, against Opening balances? **Until then:** refused, and it says to open the month again. The kernel has this already, for a start that was sealed (READ).

## 8. Existing posting, and new posting (read twice)
**Used as it is:** the entry of a carried paper and its mirror in `ledger_write_entry`; the comparison in `ledger_opening_plan`; `create` in a company with books; the grants and what is asked of them at commit.
**New, each named for two reads:**
- **N1** `open_item_adopt_agree` and `open_item_adopt_group`: the stored yes; whole papers, one group. They take the place of the mode `adopt` of 0155, which never had a door and is taken out. The word stays on the new rows and in the table: 0243 and 0399 tell the two apart by it.
- **N2** The rule of the group at commit, on the row of the note, for every way in.
- **N3** The plan names its papers (`ledger_entry_plans.adopts`, `ledger_entry_planned`), and `ledger_adopts_complete` holds it to them at commit. (The trial cleared the mark instead, which no product code may.)
- **N4** `open_item_post_v1`: the void, with no entry, of a paper that is in no books, or whose books have not begun.
- **N5** `create` without a first day: a note and no entry. And the issue before a first day still to come: the same note.

Two new tables: the yes with its groups (slice 1), the old numbers of N5 (slice 4). No login reads either.

**Readers that know the issue alone (must 2, slice 2).** Each then asks for the issue **or** the carry-in:
| Reader | Today, for a paper that entered | Then |
|---|---|---|
| `ledger_posting_coverage` (0147), and with it "Issued, but not in the books" of the tax report | goes on saying `booksNotStarted`, also after its void (RAN by the read) | "posted"; after its void nothing. A test |
| `pay_stand` (0465:526), the hosted card (0117:218, 715) | counts as not booked: asking for an online payment is refused (READ) | it can be asked for. A test |
| `opening_bills_read` | would list it among the bills of another program, with its total | only `create` |
| `ledger_start_stands` | counts papers of 0.00 and groups paid in full, which never enter, so the set would hold itself back for good (RAN by the read) | only what stands in a group with something open |
| Papers between own companies (0443) | takes the income out of the seller's books that the issue put there. An entered paper put none there | stays (READ) |
| Undoing an invoice and its slip together (0273) | names the slip alone, so the second entry of the press is refused, in words, and nothing stands (READ) | stays: void and put-back go one after the other |

## 9. The slices
**Which blocks make this?** The list and the set exist, and a company makes both in Customize. The act is one entry of the step catalogue, `bringOlderPapersIn`, for a button on that list and for a step of any set. It names no kind of paper. The proof is on made-up types. No page is made.
Hours are an estimate for one lane, tests included; it rests on no measurement but the trial.

| Slice | Files | Tests on PostgreSQL | Controls | Hours |
|---|---|---|---|---|
| 1. The kernel: N1, N2, N3 | migration `adopt_older_papers`; `posting-kernel-guarantees.md`; the **three** older tests of `adopt` (60.00 now 100.00; the assessed one of 10.00 holds no tax and still enters, beside it one with 0.50 of tax is refused; `document-sends-carried`) | `adopt-papers`: each row of the tables above, a made-up payment and a credit that names an invoice, neither declared; `adopt-yes`: a person who may issue one of two kinds, how a yes ends, another company; `adopt-at-once`: a use on, a use off, a void, a second press, a cut, each in the same moment | `adopt-what-is-left`, `adopt-half-a-group`, `adopt-commit-check-not-asked`, `adopt-twice`, `adopt-other-company`, `adopt-tax-inside`, `adopt-tax-owed-by-us`, `adopt-one-kind-not-allowed`, `adopt-yes-that-ended` | 9 |
| 2. The act: plan, reasons, review, yes, pieces, check | a migration of its own (the plan, `ledger_start_stands`, `opening_bills_read`, the readers of must 2); new `older-papers-step.ts`; `step-catalog.ts`; `books-start-source.ts` and `-read.ts` (who, number, left, why not) | `adopt-many`: 1,000 with one bad, stopped and gone on, and 5,000 measured once; `adopt-beside`: before and after typed balances, a second debt on 1300; `adopt-currency`; coverage and online payment after entering | `adopt-changed-since-the-yes`, `adopt-difference-not-told`, `adopt-without-the-right` | 11 |
| 3. In "Start the books" | `start-the-books.ts`; `ready-set-run.ts` if a step works for more than one press | `books-start-clicks`: a company that billed first; a made-up set; one whose papers are all paid is not held back | `adopt-balances-before-papers` | 4 |
| 4. Without books, or before their first day: N4, N5 | a migration of its own; `open-item-capability-executor.ts`, `open-item-step-engines.ts`, `opening-bill-words.ts` | `old-bills-without-books`: 12 bills, paid, then books begin; an old number twice; none waits to be sent; `first-day-to-come`: issue, pay, use, void before it, all entered after it | `old-number-twice`, `void-outside-with-tax`, `issued-into-books-that-began` | 8 |
| 5. BOOKS-WORDS-1, by itself | the files of section 6 | a harp teacher issues, is paid, credits and voids: no page says a word of it; no account for sales: still told; a booking that is held: still told | none: words | 3 |

**Order:** 1, then 2, then 3 and 4 side by side: they share no file. 5 starts at once, but for its row on old open bills, which waits for 4; and 4 comes after 5, for both change `open-item-capability-executor.ts` and `open-item-step-engines.ts`. Slices 1 and 4 get one full run and two reads each, slice 2 one of each. The answer of question 1 to the accountant opens tax by one condition (`open_item_adopt_taxed`); its tests are written with the answer.

**In a set the yes comes before the day and the accounts are there (slice 3).** The plan is then worked out from the day that was typed in the same set: which papers are dated before it, and the accounts the set itself puts there, by their codes. Nothing is stored as a yes of 4a yet: the set keeps the list, its sums and its mark. When its turn comes, behind the day and the accounts, the list is worked out again from the books. Is it the same, the stored yes is made from it under the yes of the set; is one paper, one sum, the day or an account another, the step stops and says which.

## 10. NOT CHECKED
- The act at the gateway and in a browser: the trial calls the kernel as the owner of the tables. The real sign-in was not tried.
- Older papers with income spread over months (it enters whole; the months still to come are then part of the balances somebody types, and slice 2 says so), paid online, or for a deposit.
- Whether an older payment that is brought in shows rightly where bank lines are matched, or where money waits to go to the bank.
- The report of income by money received was not opened: its figures were read from its two inner functions, its refusal from its text.
- The size of the test database with 1,000 papers against 256 MB. `scripts/check-records.sh` ends with an error here: this clone lacks the older history.

## 11. What the read changed
| Point | Where |
|---|---|
| Must 1: one yes, many papers | 4a, 8 (N1, N2), 9 (tests, `adopt-commit-check-not-asked`) |
| Must 2: readers of the issue alone | the table in 8; slice 2 |
| Must 3: old bills look unsent | 5; slice 4 |
| Must 4: the rows on goods | 6 |
| Should 1: the plan names its papers; read again behind the locks | 4a (6), 4, N3 |
| Should 2: tax the company owes itself | 4; `adopt-tax-owed-by-us` |
| Should 3: papers of 0.00 and groups paid in full | the table in 8 (`ledger_start_stands`); slice 3 |
| Should 4: no "make it void" before it can be done | 4 |
| Should 5: the yes of a set, before the day and the accounts | the end of 9 |
| Should 6: 5,000 papers measured; each group checked, the whole at the end | 4; slice 2 |
| Should 7: three older tests of `adopt` | slice 1 |
| The orchestrator: a first day still to come | 5; slice 4 |
