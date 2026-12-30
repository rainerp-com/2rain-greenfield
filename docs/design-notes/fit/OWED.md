# OWED: money owed and paid, for one cleaner and for five companies

**For the owner.** A person who cleans houses wants three things here: send an invoice, see who has not paid, and say "she paid". Today they can do all three, also without any bookkeeping in the program. But they meet much more than that.

**What a small business meets today that it should not**
- **Being paid takes twelve clicks and three kinds of paper.** They make a "Customer payment", issue it, open it again, choose the invoice, and confirm. The menu then also has a page "Payment use", where nobody can do anything.
- **The books speak to somebody who has none.** Before every invoice goes out it says: "Account map 0. Books have not started. No journal entry." The page "Who owes us" says it is not compared with the ledger.
- **One amount stands there four times** (subtotal, total, applied, balance), over a ladder of five steps with "Partially settled" on it.
- **Money that came in says "Not sent yet."** Nobody sends that.
- **The date is empty, and the program only says so when the invoice is to go out.**

**What goes wrong later, and matters most.** A company sends invoices for a year and then begins its books. From that day its older open invoices can no longer be paid by new money, nor made void, nor brought into the books. The message says "bring it in first", and that step refuses it. I ran it. Whoever starts small and grows walks into this.

**What the biggest one lacks.** An invoice due in parts. A customer's statement as a file or an email. "Who owes us" stops working after about 10,000 papers, paid ones included. One press can pay many suppliers, but no press can take in money from many customers. A deposit cannot be held at all without books.

**What I propose.** The heart is one paper with one amount and the word *Unpaid* or *Paid*. Everything else is a part a company adds: due dates, reminders, bills, credit notes, deposits, payments as papers of their own, the books. The checks stay the same for everybody; a small company only stops seeing them.

**One example.** Ana cleans houses. She makes an invoice for Mrs Birch: who, what, 120.00. Today's date and dollars are filled in. She presses "Issue" and reads "Mrs Birch owes you 120.00 from today". On Friday she presses "Paid", reads "120.00, today", and says yes. The invoice says *Paid*. In March a customer pays late, and Ana asks the assistant what to do. It offers once: "Do you want your invoices to say when they are due, and to see who is late?" She says 14 days. Two years later she begins her books: every old invoice is there with what is still open, and all her payments are too.

---

## 1. How this was found
Main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN` = I started the shipped application on an empty PostgreSQL, with the company it seeds for the demo sign-in, and pressed its own pages or called the operations behind them (section 6: the operations). `READ` = in the code. The design under test was made with the functions behind the Builder's own forms (`openDocument`, `draftSettlement`): "Cleaning invoice", "Customer payment", "Payment use". It ran once without books and once with them. Every `file:line` of the leaks stands in `OWED.json`, looked up by a script.

Lane: engines `open-item` and `settlement`; kinds `declareOpenItem`, `declareOpenItemApplication`, `declareOpenItemCarryIn`, `declareHeldMoney`, `declareDueTerms`.

**The engine is good and general.** It knows no trade. Without books it issues and settles and writes no ledger entry (RAN: 0 rows in `platform.ledger_entries`). The trouble is what the forms make, what the pages say, and how the parts hang on the books.

**`settlement` is an old writer.** The shipped design holds none of its receivable or payable acts (READ: `northstar.sales:capability.receivables` stands 0 times in `apps/web/release/app.authored.json`). It lives on as shared reading code of the credit limit (`own-credit-read.ts:62`, `credit-limit-fact.ts:48`). No company meets it. It needs no part, and nothing new should be built on it.

## 2. The core: what is asked before the first real use

| Asked today | Needed? | Proposed | Code |
|---|---|---|---|
| A record type with five stages, eight fields, a prefix | No person should choose it | one step: "Invoices", with a name and a prefix filled in | `linked-document-draft.ts:1445` |
| Customer | yes | asked | `:1445` ff. |
| Name of the invoice | no: the number names it once issued | filled from the customer and the first line, can be changed | `:1496` |
| Currency | needed for a right result, not a question | the company's one; asked only when the company has a second | `:1497` |
| Document date | needed | today, filled in; the save says it when it was cleared | `:1499` |
| Line: what and how much | yes | asked | `:1523` |
| A rule for the books | not without books | stays in the design, unseen (section 5) | `:1625` |

RAN: a draft without a date saves without a word. Issue then answers "Issue unavailable. The document date is empty."

**The walk of A (RAN, choosing from a list counted as a click):**

| | Clicks | Typed | Kinds of paper |
|---|---|---|---|
| Invoice made and issued | 7 | 5 | 1 |
| Payment made and issued | 8 | 3 | 1 more |
| Payment used on the invoice | 4 | 1 | 1 more |
| **As proposed: invoice / paid** | 5 / 2 | 2 / 0 | 1 |

The last row is a design figure, not a measurement.

**There is no form for a plain customer invoice** (READ). "New record with lines" brings an invoice only when the lines take stock (`linked-document-draft.ts:653`). "Add to a record type" brings one to a type that has lines with money and a required customer link (`record-additions.ts:452`). A supplier's bill does have a form of its own (`draftSupplierSettlement`, `:2351`). So a cleaner must first invent "Jobs". The assistant can draft it from the bare kinds.

## 3. The parts

| Part | Needs first | Moment of need | Checked on a business not in the list |
|---|---|---|---|
| **Core**: a paper somebody owes, its number, paid or not, also paid in part | - | the first invoice | a choir and its yearly fee |
| Payments as papers of their own | core | "one transfer paid three invoices", "they paid before I billed" | a kennel paid monthly by a vet |
| Bills from suppliers | core | the first bill that is not paid at once | a caterer |
| When it is due | core | the first late customer | a piano teacher |
| Reminders | due, email (PAPER) | the third late customer | a language school |
| Which papers you sent | core | "did we send that one?" | a lawyer |
| Credit notes | core | the first mistake after sending | a print shop |
| Money paid back | payments | a customer wants money, not credit | a ticket office |
| Deposits held | payments | the first deposit | a hall for weddings |
| Paid to a supplier in advance | bills | a supplier wants money first | a boat builder |
| What will never be paid | credits, books | the first lost customer | a harbour |
| Account statement | core | "what do I still owe you?" | a feed merchant |
| Pay several at once | payments | ten bills on one evening | a school kitchen |
| Open on the day you begin | core | moving in from another program | a dental office |
| What is owed, in the books | core, books | the books begin | any |
| Customers pay online | core | "can I pay by card?" | a sailing club |
| Due in several parts | due | "half now, half after" | a kitchen fitter |

Nothing excludes another part. Two pairs must not be confused: a deposit *held* is owed back, while a payment *not used yet* is credit.

**Paid in part stays in the core.** A customer may always send less. The words show only when it happened.

### Who needs what

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Invoices, and whether they are paid | needs | needs | needs | needs | needs | needs | needs | needs |
| Payments kept as papers of their own | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Bills from suppliers | later | only some people | only some people | only some people | only some people | only some people | only some people | later |
| When it is due, and who is late | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Reminders | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Which papers you sent | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Credit notes | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Money paid back | later | later | later | only some people | only some people | only some people | only some people | later |
| Deposits held for a record | later | never | later | missing | later | only some people | only some people | later |
| Money paid to a supplier in advance | never | never | later | later | only some people | only some people | only some people | later |
| What will never be paid | later | later | only some people | only some people | only some people | only some people | only some people | later |
| Account statement of a customer | later | later | only some people | only some people | only some people | only some people | missing | later |
| Pay several at once | never | never | later | later | only some people | only some people | only some people | later |
| What was open on the day you begin | later | later | later | later | only some people | only some people | only some people | needs |
| What is owed, in the books | never | never | later | later | only some people | only some people | only some people | later |
| Customers pay online | later | later | later | later | missing | missing | missing | later |
| Due in several parts | never | never | later | later | later | missing | missing | later |

"Later" means: not on the first day; offered at its moment of need. "Missing" means: needed, and it does not exist, or not in the way that business needs it. For D, a deposit works only once books have begun.

## 4. The leaks: 18, by how often A or B meets them
Counted by the script that writes `OWED.json` (`leaks`).

**Met at every invoice**
1. Being paid is a second paper, and its use a third (leaks 9 and 10). `RAN` + `READ`. The page "Payment use" has a list and no "New".
2. The step before Issue speaks of an account map and a journal entry (16). `RAN` + `READ` `open-item-capability-executor.ts:3238`. It is said without asking whether the company has books.
3. The ladder of five steps, on the invoice and on the payment (5), and four figures for one amount (4). `RAN` + `READ`.
4. "Not sent yet" on every invoice (14), and on money received (15). `RAN` + `READ` `issued-paper.ts:36`: every paper of the customer side counts as "sent by us", except held money. A payment and a refund are on that side too.
5. Currency empty (2), date empty (3), a name to make up (1). `RAN` + `READ`.

**Met at every customer or every look**

6. "Payment terms" on each customer. The program's own words are that it "is not read" (`postgres-provider/src/due-terms.ts:349`). The part makes another field beside it (13). `RAN` + `READ`.
7. "Who owes us": late by 30, 60, 90 days, while the made invoice has no due date, so all stands under "No due date" (11, 12). `RAN`
8. The same page: "Compared with the ledger" (17). `RAN`
9. The page is ours, not a list a company can change, and its link asks the design, not the person's rights (7). `READ` `surface-runtime.ts:23108`.

**Met once or seldom**

10. Void offered on a draft (6). `RAN`
11. No plain invoice form (8). `READ`
12. Every invoice is made with a rule for the books, and a payment is refused for a paper without one (18). `READ` `linked-document-draft.ts:1735`.

**Places I looked at that hold to the rule** (READ unless said): "What we owe" is not in the menu without a payable paper (RAN). Reminders, due terms, credit notes, held money, write-off and open bills bring nothing until they are added. The sources "Not paid to us yet" and "Reminders that are due" exist only when a type counts there. The drafter's sentences on refunds, supplier money and receipts are given only when there is a target for them (`ai-draft.ts:2079`). Its list of kinds is not (handed to ASSIST).

## 5. What must stay guarded when it is not seen
Nobody in A sees these, and each would cost money if it went away:
- An invoice is numbered once, without a gap, and never changes after Issue.
- What is paid never passes what is owed (`openItem.exceedsBalance`); customer, currency and company must be the same.
- The paid amount equals the sum of its uses, read again under locks.
- A paper with something used on it cannot be made void.

**How a person is told of a part that is not there:**

| What happens | What it says |
|---|---|
| More came in than the invoice asks | "20.00 is more than is owed. Keep it for Mrs Birch?" Yes keeps it, and offers the part "Payments" once |
| A paper has a due date from an import, and the part is not added | the date shows on that paper alone |
| Somebody takes a part off while money stands in it | refused, with the papers named |
| A paper is not in the books | nobody is told while there are no books; once there are, the list "not in the books yet" names it |

**Where hiding would do harm:** a payment not used on anything must never be silent, because the customer would be reminded of money they already paid. The balance per customer must count it from the first day, whether or not the part is there. The same holds for a deposit.

## 6. Adding it later

### The dead end (RAN, all in one run)
Three invoices issued without books, one paid in part. Then the books begin.

| Tried | Answer |
|---|---|
| New payment on an old open invoice | `openItemPost.carryInRequired`: "Bring it in with the open bills first." |
| Bring that invoice in | `openItem.invalidOperation` |
| Bring in the one paid in part | the same |
| Make the old invoice void | `openItemPost.voidBeforeBooks`: "Ask your bookkeeper" |
| An old payment with money left, on an old invoice | works |
| Type it again as an opening bill with its own number | `legacyNumberTaken` |
| Type it again as `OLD-1` | works, and now the customer owes it twice |

Second proof, in the code: `open-item-capability-executor.ts:940`: "The mode that takes over an item issued before the books started is the kernel's (0155) and has no door yet", and `:946` refuses any mode but `create`. The database half exists and is tested, also for a paper paid in part (`open-item-carry-in.test.ts:923`, READ).

BOOKS-START-1 knows it (its "must 1"). It does not offer its set to such a company until this is built. That keeps people out of the trap, but it also means a company that began small is never offered its books.

### Each part

| Part added later | Papers from before | One-way? |
|---|---|---|
| Payments as papers | today: none exist to show. Proposed: all are there, the engine always kept them | no |
| Due dates | keep none, for good. Proposed: offer once to work them out for *open* papers, shown first | no |
| Sent | today all read "Not sent yet". Proposed: "not recorded" | no |
| Credit notes | work for older invoices, but not for one from before the books | no |
| Deposits, refunds, in advance | refused without books | needs books |
| Bills | none | no |
| Books | the dead end above | **yes** |
| Another side, or another number series | refused: "fixed once declared" (`open-item-role.ts`) | **yes** |

### A part no longer used
Only due terms (`remove`), the page for open bills, and the rule "part of the price" can be taken off today. The kinds `declareOpenItem` and `declareOpenItemApplication` have no way back but to retire the record type or go back to an older version. When H sells its rental side, "Deposits" should go once none is held; the old ones stay in the statement of each customer.

## 7. The top end (READ, the number in the code)

| Limit | Where | What G feels |
|---|---|---|
| 10,000 facts for one company and side; paid and void papers and their uses count too | `postgres-provider/src/open-accounts.ts:540`, `runtime/src/declared-report.ts:91`; the read leaves out only drafts (`:189`) | "Who owes us" ends with "too many documents to add up". This comes with time alone, for E as well |
| 500 groups, 2 seconds a statement, 5 seconds in all | `runtime/src/declared-report.ts:92` | the same |
| 100 papers in one use of a payment | `open-item-capability-executor.ts:240` | a chain store that pays 300 invoices at once |
| 50 ticked rows, 10 groups in one press | `canonical-model/src/tick-actions.ts:46` | paying 60 suppliers takes several presses |
| 5,000 reminders in the list | `reminder-source.ts:20` | enough |
| 64 kinds of paper, 64 kinds of use | `open-item-schema.ts:341` | enough |
| One due date for a paper | `open-item-schema.ts` | no instalments, no amount held back |
| "Pay" over ticked rows: suppliers only | `settling-document.ts:55` | receipts one by one |
| Statement as a file: "revise a listed one instead of creating one", and none is listed | `document-template-draft.ts:856`; `statementSource` stands 0 times in the shipped design | no company can have it |
| A payment stays in one company | `openItem.companyMismatch` | one customer pays for two of the five companies: two payments |

## 8. People: a company of 40

| Who | Needs | Spared today? |
|---|---|---|
| Driver, mechanic | nothing; perhaps "paid at the door" | mostly. The menu link "Who owes us" asks the design alone (READ) |
| Clerk who bills | invoice, Issue, Sent, credit | each act has its own right. But they read accounts and roles before every Issue, once there are books |
| Bookkeeper | all, with accounts | yes |
| Salesperson | does this customer owe much | gets the whole page or nothing |
| Owner | who owes, who is late, what to pay | yes |

Proposed: the accounts in the review of Issue show to who may read the books; the others read "Mrs Birch owes 120.00 from today". The review still checks and seals the same plan, whoever reads it.

## 9. What I propose, exactly

### The engine
1. **A door for older papers** (`mode: 'adopt'`). The kernel has it. Open papers issued before the books enter as themselves, for what is still open, on the day before the start. A payment with money left has to enter too, and for that there is no way at all today: only what is owed can be carried in (`opening-bills.ts`, `isBill`). It is asked as one list with sums, and one yes.
2. **`settle` widened** (`step-catalog.ts:1434`, `settle-rows.ts`): it works for money received as well as money paid, on one record as well as on ticked rows, for a part as well as the whole. It makes the payment, issues it and uses it, in one transaction, by the acts that exist. This is the button "Paid". No second way of paying is made.
3. **Its opposite**: "Not paid after all" takes the use back and makes the payment void.
4. **A deposit, a refund or money in advance without books.** Today `:3237` refuses whenever the plan books nothing. "No books at all" is not "the booking went wrong": the first may pass, the second never. (Owner question 2.)
5. **"Who owes us" reads what is open, not all that ever was.** The history is only needed for an earlier day.

### The screens
1. No word of the books where there are none: the review of Issue, "Compared with the ledger". One question for all pages: has this company begun its books?
2. The stage of an owed paper is shown as one word: *Draft, Unpaid, Paid in part, Paid, Void*, with the date it was paid. The ladder can be added.
3. One figure, "Total", until something is paid; then "Paid" and "Left". Subtotal only with tax.
4. "Sent" becomes a part. Never on a payment, a credit used inside, or a refund. Companies that have it now keep it.
5. "Late by" and its columns only with the part "When it is due".
6. "Who owes us" becomes a list over the source that exists (`open-document-source.ts`), so a company can change it, move it and take it off.

### What is declared, and the first five minutes

| Part | Declared in | Appears | First five minutes |
|---|---|---|---|
| Core | the one step "Invoices" (a saved design from `declareOpenItem`) | one menu place, one form, "Issue", "Paid" | say yes to the name and prefix; make the first invoice |
| Payments | `declareOpenItemApplication`; its pages placed only by the part | list "Payments", "Use on an invoice" | the list opens with every payment so far |
| Bills | the same step on the other side | "Bills", "What we owe", "Paid" | type the first bill |
| Due | `declareDueTerms` | "Due" on the invoice, "late" in the list | one question: how many days? Then: "7 open invoices would be due on these days. Fill them in?" |
| Sent | `sending`, turned round: absent = not there | "Mark as sent" | nothing to fill in |
| Credits, refunds, held, ahead, never paid | the forms that exist | one button on the paper it is for | the name and prefix are filled in |
| Books | the rule stays in each paper's design; the words come with the books | accounts in the review, "Compared" | the list of older papers, one yes |
| Opening | `declareOpenItemCarryIn` | one page, gone when the start is closed | paste the list, read the sum |

**Why the rule for the books stays in the design unseen:** it does nothing without books (RAN), it marks each paper as `booksNotStarted`, and this is what the door in point 1 reads. Leaving it out would save a line of design and make the later step harder.

**What I would widen:** `settle`, `openDocument` (starting values), `carryIn`, the sources. **Nothing new** but the step "Invoices" in the ready-made sets, and that is saved design made of blocks.

### What one shared mechanism must be able to do
`engine-parts.ts` of BOOKS-PARTS-1 already has a name, acts, lists, pages, needs and what is said when a part is taken off. For this lane it must also:
1. **Show what an engine kept while nobody looked.** Adding "Payments" shows payments from two years ago.
2. **Bring fields, columns, stages' words and sentences of a review**, not only buttons and lists.
3. **Ask a question at its moment of need, once**, from a fact ("a customer is late", "more came in than is owed"), and remember "not for me".
4. **Run a step when it is added**, over older records, with a yes on the figures.
5. **Refuse to be taken off** while something stands in it, and name it.
6. **Let another part's need be softer**: a deposit wants books when there are books.
7. **Differ by person**: the clerk and the bookkeeper read the same Issue in other words.

**My hardest case.** H has 300 open invoices, 40 paid in part, 6 payments with money left and 4 deposits, all from before its books. On one day it adds Books and Payments. Afterwards the open amounts must equal the account "what customers owe" to the cent, no customer may owe twice, each paper must take new money, and the lists must show two years of payments. If one row refuses, nothing at all may have changed.

## 10. The order
**First, a fault rather than a wish: the door for older papers.** Until it exists, "start small, add books later" must not be promised. *What could go wrong:* an amount booked twice, or on a closed day; the kernel already refuses both and one run over older papers must prove it.

Then the three that take most away from A and B:

| | Change | Takes away | Work | Risk |
|---|---|---|---|---|
| 1 | No word of books, lateness or sending where the part is not there | leaks 11, 12, 14 to 17 | small, screens only | low. The posting review must still be sealed and compared; a company *with* books must lose no line. Turning "sent" round touches live designs: those that have it keep it by name |
| 2 | "Paid": `settle` for one record and for money received | leaks 9, 10; 12 clicks to 2 | middle | **money**: a double press must pay once (the step's key exists); who may press needs all three rights; the wrong invoice needs "Not paid after all" |
| 3 | The step "Invoices" with date, currency and name filled in, one word for its stage | leaks 1 to 6, 8 | middle | low. Existing companies' pages must not change |

## 11. One test for each part ("not added, not there")
Made-up company: a kennel, with a type "Stay bill" that no code names. Each test reads the HTML of every page, the menu, the roles page, the import columns, the assistant's prompt and the paper.
- **Core:** a new kennel with "Stay bill" shows Total and one word of stage, and no "applied", "settled", "ledger" or "sent" anywhere.
- **Payments:** pressing "Paid" leaves no new menu place; after adding the part that payment is in the list.
- **Bills:** no page, right or question says "supplier bill" or "we owe".
- **Due:** no "due", "late" or "days to pay" on the customer, the bill or "Who owes us".
- **Reminders:** no list, notice or button says "reminder", also for an old unpaid bill.
- **Sent:** an issued bill says nothing of sending; after adding it reads "not recorded".
- **Credits, refunds, never paid:** the page of an issued bill offers none of the three.
- **Deposits, in advance:** "held" and "advance" stand nowhere; more money than owed is still told.
- **Statement:** a customer's page has no "statement" until it is added, then holds every paper of before.
- **Several at once:** ticking rows offers no payment.
- **Opening:** no page says "start day".
- **Books:** Issue shows no account, role or entry, and `ledger_entries` stays empty; after the books begin an older bill takes a new payment.
- **Online:** no paper or page says "pay online".
- **In several parts:** a bill has one date and no word of a second.

## 12. On their way (pushed since 28 December, not on main)
1. PAY-ONLINE-1: pay a paper by a link. A part the company adds; takes out the old card pages.
2. BANK-MATCH-1, CARD-1, BANK-RULES-1: a bank line makes the payment and uses it. Parts, added; "Paid" must use their one place `#apply`.
3. CURRENCY-1: papers in other currencies, gain and loss at each use. A part; without it nothing speaks of currencies.
4. BOOKS-PARTS-1 and BOOKS-START-1: the books in parts, and their first day. Parts; the start is held back from companies with older papers.
5. BILL-IN-1 and PAY-FILE-1: a bill read from an email or photo; a payment file in any layout. Added by a workflow or a view.

## 13. Questions for the owner
1. **Older open invoices when the books begin.** May they enter for what is still open, on the day before the start, against "opening balances"? I recommend yes. Your accountant should confirm how the sales tax inside them is treated: an old paper brings only its open sum.
2. **A deposit without books.** Your ruling put held money on the account "other current liability" (DEPOSIT-HOLD-1). May a company with no books here hold one, shown on the customer as "held, yours to give back"? I recommend yes.
3. **"Paid" is one yes for three acts** (make, issue, use). Today each has its own. May one person with all three rights do it in one press, after reading the sum, the day and the invoice? I recommend yes; it is how "Pay the ticked bills" already works.
4. **"Which papers you sent" would no longer be there from the start** for new companies. Today every customer's paper has it. I recommend making it a part and keeping it where it is in use.

Decided here: the words of the stages, the starting values, the order, and that no part can be taken off while money stands in it.

## 14. Handed over
- **TRADE:** credit limit, hold, salesperson and ship-to on every customer (RAN: seven buttons on a cleaner's customer).
- **COMPANIES:** the currency question on every paper; the default tax code on every customer.
- **BOOKS:** the first day of the books, together with the door of section 6.
- **FLOW:** a button is offered from a stage it cannot start from (Void on a draft).
- **ASSIST:** the drafter reads every kind of this lane, whatever the company has.
- **SCREENS:** "Who owes us" as a page of ours; after each save "its trust evidence is linked"; after "Save" of a payment the page stays in editing, without "Issue".

## 15. Not checked
Import from a file without books; pages on a phone; a real answer of the assistant; refunds and money in advance without books (the same check refuses all three, the deposit was run); speed with many papers; the real sign-in, where most of these kinds still wait for a review (`staff-review-kinds.ts:120`).
