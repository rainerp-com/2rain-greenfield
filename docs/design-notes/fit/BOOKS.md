# FIT-1 BOOKS: the books, for a cleaner and for a group of five companies

**Can a company run without any books here? Yes.** We tried it by clicking: a shop with no books bought 20 pieces, received them, sold 6, sent an invoice for 60.00, was paid, and paid its supplier. Nothing asked for an account, and nothing was booked. That part of the program is sound.

**What a small business meets today that it should not**
- A place "Books" in the menu, 19 bookkeeping buttons on the page of its own company (24 for an owner with every right), and four reports; the three we opened only say "Report unavailable".
- On every invoice, bill and payment the sentence "Account map 0. Books have not started. No journal entry." A cleaner should never read that.
- After taking the ready-made app: "Set up the books on the company page before you post", which is not true for them.
- Paying a customer back is refused without books, with a sentence that does not name the reason.

**Two doors that close behind a company, and nobody says so in time**
1. **Pressing "Set books start" too early stops all invoices** until the accounts are there too. And an unpaid invoice from before can then not be marked as paid; if it is dated on or after that first day, it has to be made void and sent again.
2. **Whoever counts its stock once can never put stock in its books later.** The only warning comes at the first count, when a small shop does not know the word yet.

**What the biggest one lacks:** three currencies only, a starting list of accounts for Canada only, one closing day for a whole company, one rule per kind of record, three ways to split a result, one budget. A group that keeps books for four companies and not for the fifth has no way to say so.

**What we propose.** Without books, the word does not exist: no menu, button, report or sentence. "Books" is added in one go (first day and accounts together, so it is never half done). Everything else is a small part that is offered once, when it is needed: bank, closing, entries by hand, money waiting for the bank, costs over months, equipment, repeating entries, result by shop, budget.

**Example.** Mia's shop sells and is paid for a year and never sees "Books". In January she writes: "My accountant wants me to keep the books here." The program answers once: "I can add Books. You have 3 unpaid invoices, together 410.00. If the books begin on 1 February, I bring these 3 in with it, and your old papers stay as they are. Shall I show you?" She reads one page, says yes once, and has one new page, "Books", with what she earned and what she owes. Bank and closing are not there yet. On 3 March she brings in a bank file, and "Bank" is offered, once.

**On its way already:** other lanes have built the books in parts that a company adds, so most buttons go away once that is joined. What it leaves open stands in section 8.

**First three steps:** take the bookkeeping sentence off every invoice; join the parts; make the first day, the accounts and the unpaid papers one step.

**Your decisions:** five, in section 12, each with what we recommend.

---
All of this is about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN` = clicked or run and seen; `READ` = read in the code. Rows with every place: `BOOKS.json` (17 parts, 68 places, 56 leaks; counted by the script that wrote it).

## 1. How it was tried
The local application with a new, empty company in a browser (`test/helpers/starter-world.ts`), and the same with the whole ready-made set (`starter-rounds.ts`, `takeAll`). Six walks, none kept in the repository. The person was the local demo's manager, who does not have rights that are given by name only; so 5 of 24 buttons were not seen by that person and are marked READ. The real sign-in was NOT CHECKED.

| Walk | What happened | |
|---|---|---|
| Empty company: menu, company page, reports, new journal, Customize | menu "Books"; 19 buttons; 4 report links; the three opened say "Report unavailable" | RAN |
| No books: buy 20, receive, sell 6, ship, invoice 60.00, paid, bill 50.00 and pay | all done; `SELECT count(*) FROM platform.ledger_entries` = 0 | RAN |
| Only "Set books start" pressed, then an invoice | "Account setup needed. No account is set up for this posting. Ask your bookkeeper ..." | RAN |
| No books: goods back, credit note, refund 10.00 | credit fine; refund "Issue unavailable. This has to be posted in the books in the same step, and it was not. Open it again and use its own button." | RAN |
| Invoice today, then books start 2020-01-01 and accounts, then the payment | the payment is issued and booked; using it on the invoice: "That document is from before the books started and was never brought in. Bring it in with the open bills first." | RAN |
| `test/postgres/first-stock-moved.test.ts` | 5 of 5 green: stock that has moved stays out of the books | RAN |

## 2. The core: what must be set up before the first real use
**Without books: nothing.** An issue plans its entry, finds no first day and keeps "booksNotStarted" (`db/migrations/0375_line_accounts.sql:204`). Every invoice type made in Customize has a posting rule with ready roles (`linked-document-draft.ts:1625`), so nobody names an account while making it. Three forms do ask: clocked time (`customize-screen.ts:9475`, required), price rules (`:10386`), and "Issue posting" (`:4229`).

**With books**, before the first invoice can be issued:
| Asked | Where | Needed? |
|---|---|---|
| First day, typed as text | `workspace.ts:63` | Yes: a real choice. Propose the first of the next month |
| Current first day | `workspace.ts:78` | No, the program knows it |
| "canada", "3", "CA" typed | `workspace.ts:206-213` | The newest version: no. Country: from the company's address, shown |
| Which of two money accounts | the starter adds 1000 and 1010, both `cash` (`0074:202`) | Only when there are two. Start with one, "Bank" |
| 29 accounts for Canada, 32 rows with the provinces (`grep -c`) | `0074:201` | About 8 are enough for the core: bank, owed to us, owed by us, tax paid, tax to pay, owner, income, costs. A part brings the accounts it needs |

With the full ready-made set and stock in the books, five stock actions (`starter-trade.ts:195`) are each set up by hand with 4 or 5 typed answers, the same two account codes every time (`owner-clicks-journey.ts:165`).

**The truth that has to stay in the core:** one writer of entries, debit equals credit, one closed-through day, papers that remember they got no entry, companies apart, the history.

## 3. The parts
| Part | Needs first | Cannot stand beside | One-way today |
|---|---|---|---|
| **Books** (first day, accounts, entries from papers, four statements) | an issued paper or a yes | | yes: day locked with the first entry (`0074:162`), never emptied |
| Entries by hand (journal, turn back, move money) | Books | | no |
| Closing months and years | Books | | no |
| Money waiting for the bank (deposits) | Books | | no, but money can be left waiting |
| The bank beside its statement | Books | | no |
| Income and costs over several months | Books | a bill with stock lines (`apply/open-item-posting.ts:376-389`) | yes: only while posting is first declared (`:256`) |
| Things kept and worn out | Books, Entries by hand | | no |
| Entries that repeat | Entries by hand | | no |
| Own records that write to the books | Books | a type that is an invoice (`posting-rule.ts:423`) | its two steps are fixed for ever (`apply/posting-rule.ts:84-107`) |
| Result by shop, department, place | Books | | yes: nothing takes a kind off |
| Budget | Books, a type of rows | a second budget | no |
| Each line says its account | Books | credits that follow their invoice | yes |
| Income and costs when paid; lines and balances as lists | Books | | no |
| The whole ledger as a file | Books | | no |
| **A month of papers as a file, for an outside accountant** (does not exist) | nothing | Books, in one company | |
| Stock in the books: setting up only (figures: COST) | Books, stock | | **yes, and the door closes by itself** |
| Between own companies: buttons only (COMPANIES) | Books in both | | no |

Smaller makes no sense: accounts without entries, or entries without statements, help nobody. BOOKS-PARTS-1 keeps closing inside "Books" and deposits inside "Bank". We would take both apart: a shop whose accountant closes the year needs no closing button, and a shop paid by transfer has nothing waiting for the bank.

## 4. The leaks, worst first
By how often a person of A or B meets them. 56 in the `.json`; the ones that matter:
1. **Every issue** of an invoice, bill or payment: "Account map 0. Books have not started. No journal entry." (`open-item-capability-executor.ts:3238`). RAN, twice in one sale.
2. **Every page**: "Books" in the menu (`builder.ts:120`), an empty list of journal drafts behind it. RAN.
3. **The company page**: 24 Tasks with 90 text questions (counted from the composed definition), four reports without content (`builder.ts:218`, `record-inquiries.ts:66`), and two texts about "Deferred revenue" standing open in the page. RAN.
4. **Paying back, holding a deposit, paying a supplier ahead**: refused without books (`open-item-capability-executor.ts:3237`, `:4094`), in words that send the person round in a circle (`refusal-words.ts:520`). RAN for the refund; the other two READ: all are the same "target" issue. A yard (D) that keeps its books elsewhere cannot hold a deposit at all.
5. **The half state**: first day without accounts stops every invoice (`0375:204` then `ledger.unmappedRole`). RAN.
6. After the ready-made set: "Set up the books on the company page before you post" (`customize-starter.ts:72`, `component-registry.ts:4237`). READ.
7. Before the first count: "Do you want this company's stock in the books? Choose the two accounts first ..." (`stock-difference.ts:166`), asked of everybody who counts first. RAN by the test above.
8. Customize: "Journal draft" stands on 33 lines of choices (`grep -c`), with Monthly books, Tax on journal lines, Cost object for Journal draft, and three lists of the books. RAN.
9. Roles: 30 of 124 rights are of the books (counted); a tick "May book the month's due costs and prepare the bank" for every company (`role-choice-words.ts:60` only leaves out one other tick). READ.
10. The assistant drafts a payment type in the words "credits the receivable and debits undeposited funds" (`ai-draft-kinds.ts:1432`). READ.
11. Money received waits in "Undeposited funds" unless its type was made otherwise (`linked-document-draft.ts:1485`): with books, every company is pushed into the part "deposits". READ.
12. Once books stand, whoever issues an invoice, a mechanic too, reads a table of accounts, roles, debit and credit (`open-item-capability-executor.ts:3262-3290`); no right to the books is asked there. READ.

## 5. What stays guarded when it is not seen
- **Good today:** closing asks for papers that never got an entry, due months, unfinished wear and reversals that are due, whether or not the part is placed (`0152`, `refusal-words.ts:297-310`). A denied report is left out, not shown empty (`record-inquiries.ts:68`).
- **Never hide:** a closed month (say the day and who can open it); money still waiting for the bank; months still to be spread; an open reconciliation; a paper without an entry once books stand.
- **Where hiding does harm:** the warning of leak 7 is given only while the act "Set up stock accounting" is in the company's design (`stock-difference.ts:176-187`). As soon as that act comes as a part, a company without it hears nothing and walks through the one-way door. READ, follows from the two together, not run.
- **One company of five without books:** an invoice passes there without an entry, but a record with its own posting rule is refused (`posting-rule-step.ts:151`). The same question has two answers. READ.
- **Rights:** taking a button away is no protection. The operation must be gone from the release, as BOOKS-PARTS-1 does it, and the right is asked as before.

## 6. Adding it later, taking it off
| Part | Records from before | What would make it safe |
|---|---|---|
| Books | Stay without an entry. Open ones must be brought in one at a time, only if dated before the first day (`0155`, `dateNotBeforeStart`), and only on a type with "bring in open bills"; the ready-made set has none (`grep -c` = 0) | One step: day, accounts and open papers together. The program proposes a day after the last paper without an entry and shows the open ones with their sum |
| Stock in the books | **Refused for good once anything moved** (`0414:119`, `stock-setup-review.ts:216`) | A cutover: what is there, at what cost, on one day (COST builds it; the account is the owner's question) |
| Costs over months | A type that posts already is refused (`apply/open-item-posting.ts:245-256`) | Allow it to be added like "each line says its account", for new papers |
| Result by shop | Old entries stay "not marked" | Say so in the report; a way to mark a paper later belongs to its own correction, never to the posted line |
| Equipment | Bought before the books: no purchase line, so an opening entry first | Take an opening amount and the wear so far as one entry |
| Bank, closing, repeat, budget, by hand | Nothing to do | |

**Taking off:** Budget, repeating entries and posting rules can go and say what stays. Books cannot, and should not: it can stop, "no entries after 31 December", with statements to read. Deposits should ask first while money waits. A result kind and "each line says its account" cannot be taken off today.

## 7. The top end (what stands in the code)
| Limit | Number | Where |
|---|---|---|
| Currencies | 3 (CAD, EUR, USD) | `0071:28` |
| Starting accounts | 1 country | `0074:201` |
| Closing | 1 day for a whole company, for everybody | `0071:81` |
| Posting rules | 1 per type, 64 in all, 32 legs, but the form has 4 lines | `posting-rule.ts:411`, `posting-rule-schema.ts:106,109`, `customize-posting-rule.ts:26` |
| Ways to split a result | 3, for all companies together | `declare-result-mark.ts:22` |
| Budgets | 1 for all companies together | `apply/declare-budget.ts:45` |
| Statement | over 500 rows: "Narrow the filter" | `0187:105` |
| General ledger page | 50 rows, stops at 10,001 lines | `0106:80,104` |
| Ledger as a file | 50,000 lines | `ledger-file-read.ts:38` |
| Closing check | 50,000 lines; over 50 missing papers it cannot be agreed to | `0152:161,176` |
| Bank statement | 2,000 lines | `bank-statement.ts:29` |
| Spreading | 120 months | `recognition.ts:53` |
| Ways of wear | straight line only | `fixed-assets.ts:118` (WEAR-1 widens it) |

## 8. What is on its way (branches since 28 December, not on main; not judged)
1. BOOKS-PARTS-1: the 24 acts and four statements in six parts a company places, gone from the release when not placed. **As parts.**
2. BOOKS-START-1, BOOKS-EASE-1: first day and accounts in one yes; accounts picked, not typed. The first is **a part**, the second changes forms **for everybody who has them**.
3. BANK-LINES-1, BANK-MATCH-1, BANK-RULES-1, BANK-LINK-1, CARD-1: bank lines, matching, rules, connections, cards. **Each as a part.**
4. CLOSE-LIST-1, ACCRUE-1, WEAR-1, YEAR-SLIPS-1, TAX-BOXES-1, TOGETHER-1, BOOKS-IN-1: **each placed by the company.**
5. BOOKS-HANDS-1, SAY-ENTRY-1, BOOKS-ASK-1, BOOKS-READ-1, EXPLAIN-1: the assistant and reports; asking the books only **where a list or report of them stands**, writing entries **for everybody whose design has a journal**.

**Still open after them** (looked up in BOOKS-PARTS-1 at 47254d6ee0): leaks 1, 4, 7, 11 and 12, the trap of the first day where the start is done by hand, the sentence of leak 6 (new words, same push), and one company without books among five.

## 9. The table
| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Books | never | never | later | later | needs | needs | needs | later |
| Entries by hand | never | never | never | only some people | only some people | only some people | only some people | later |
| Closing | never | never | never | only some people | only some people | only some people | only some people | later |
| Money waiting for the bank | never | never | later | only some people | only some people | later | only some people | later |
| Bank and statement | never | never | never | only some people | only some people | only some people | only some people | later |
| Over several months | never | never | never | later | later | never | only some people | later |
| Kept and worn out | never | never | later | only some people | only some people | only some people | only some people | later |
| Entries that repeat | never | never | never | never | only some people | only some people | only some people | later |
| Own records that post | never | never | never | only some people | only some people | only some people | only some people | later |
| Result by shop | never | never | never | only some people | only some people | only some people | needs | later |
| Budget | never | never | never | never | only some people | only some people | only some people | later |
| Each line says its account | never | never | never | later | only some people | only some people | only some people | later |
| When paid; lists | never | never | later | only some people | only some people | only some people | only some people | later |
| Ledger as a file | never | never | never | only some people | only some people | only some people | only some people | later |
| Papers for an outside accountant | missing | missing | missing | missing | never | never | never | missing |
| Stock in the books | never | never | later | only some people | needs | needs | needs | missing |
| Between own companies | never | never | never | never | never | never | only some people | later |

**A made-up business that is none of these**, a choir with 60 members and yearly fees: papers and payments, no books for years; then a treasurer who wants "what came in and went out" (when paid), one bank account, no closing. It gets by with Books, When paid and Bank, and shows why closing and deposits must not come along. A dentist whose fees are paid by an insurer needs "money waiting" and no equipment part.

**People in a company of 40.** The bookkeeper needs all parts; the owner the statements, the result and the budget; a shop manager the result of their own shop (there today, "My result"); a purchaser perhaps the account of a line. Drivers, mechanics, sellers and store staff need none. Rights spare them the buttons already; they are not spared the debit and credit table and the sentence of leak 1.

## 10. What we would build
**One rule for all parts:** declared once by the engine with `registerEnginePart` (BOOKS-PARTS-1), placed by the company, gone from the release when not placed. We widen that; nothing beside it is new.

| Part | What appears | Without it the engine | Added later by | First five minutes | Test "not added, not there" |
|---|---|---|---|---|---|
| Books | one page "Books" with statements | keeps "no entry" on the paper, silently | the one step of section 6 | day, about 8 accounts, open papers, one yes | A tour boat company without it issues, is paid and pays back, and no page, message, right or answer of the assistant holds "books", "account" or "journal" |
| Entries by hand | list, New, "Turn back" | | placing | one entry of two lines | Its design names no journal type in any choice of Customize |
| Closing | three buttons, the closed-through day | nothing is ever closed | placing | last month, one yes | No button or right; an entry of last year is accepted |
| Money waiting | two buttons, a list of what waits | payment goes straight to the one bank account | placing; new payments from then on | tick payments, one yes | A cash payment lands in the bank account and nothing waits |
| Bank | lines, match, finish | | placing; opening balance typed | bring in a file | No role offers "prepare the bank" |
| Over months | two fields on lines, one button | books at once | for new papers of the type | one bill over 12 months | The lines of a bill have no "Cost from" |
| Kept and worn out | four buttons, a list | the purchase stays on its account | placing; opening amount | one thing, its months | No button, and closing speaks of no wear |
| Repeat | one button, one list | | placing | rent, each month | A journal has no "Repeat" |
| Own records that post | nothing on screen but the entry | the step moves the record only | from then on | one record, two lines | The step works in a company without books |
| Result by | a choice on lines, one report | | from then on; old ones "not marked" | name it, choose the link | No line has the choice |
| Budget | two columns | | any month | paste 12 rows | The statement has no such column |
| Line account | one field | the type's account | new lines | one bill on two accounts | Lines have no account field |
| When paid; lists; file | a report, a list, a button | | reads all | this year | Not offered under Reports |
| Papers for an accountant | a saved list of a month's papers and a file | | reads all | last month | Not offered in a company that has Books |

**The engine**
1. A paper without books says nothing about books. The disposition stays as it is; only the words go (`:3238`).
2. First day and accounts are one step or none: `ledger_apply_books_start` takes the accounts in the same transaction, and refuses a day on or before which a paper without an entry would be left out, naming them.
3. A posting rule in a company without books behaves as an invoice does: the step works, and "no entry" is kept.
4. A refund, a held deposit and money paid ahead work without books as open items alone, with "no entry" kept (question 1).
5. "Goes to the bank" is what a payment type does; "waits for a deposit" comes with its part.
6. Costs over months may be added to a type that posts already.

**The screens:** Customize offers "Issue posting", "posts to", posting rules, result, budget and line accounts only where Books is placed; the type then takes its ready role, as today. Lists of types there leave out what no placed part needs. The table of accounts in a review is for whoever may read the books; others read the total.

**What the shared mechanism must be able to do**
- hold everything of a part: also questions inside other blocks' forms, ticks of roles, sentences, what the assistant is told, and the accounts it needs;
- say at a moment of need, from what happened and never from a trade: a bank file came in, a day was asked for that lies in last year, a second shop, a refund; once, and never again after "not for me";
- know that the design is one for all companies of a customer while the books are each company's own;
- carry one step for "added later" that shows what is there from before, with sums, tries it whole, and does all or nothing;
- know doors that close.

**Our hardest case: stock in the books.** Its last moment passes through ordinary work (the first count), in a company that has never heard of the part. Either the part is told although it is not there, or the door must not close. We recommend the second: COST builds the cutover, and then nothing has to be said to B at all.

## 11. Order: the three that take most away
| | Change | Takes away | Work | What could go wrong |
|---|---|---|---|---|
| 1 | The sentence at issue; the words of the ready-made app and of the refund's refusal | leaks 1, 4 (words), 6 | small, no migration | Someone who does have books and forgot the first day must still be told: say it on the list "Papers that are not in the books yet", not on each paper |
| 2 | Join BOOKS-PARTS-1; then Customize asks for no role without Books, deposits and closing apart | leaks 2, 3, 5 in part, 8, 9 | joining, then medium | A right that stays on an act that is gone; an older company losing a button: its upgrade guard must stay |
| 3 | First day, accounts and open papers in one step | leak 5, trap 1 | medium, money, migration | Wrong opening sums, or a paper counted twice: one entry for each paper, compared with the open list to the cent, tried whole before the yes |

Then: refunds and deposits without books (question 1), the cutover of stock (COST).

## 12. Questions only the owner can answer
1. **May a company without books pay a customer back and hold a deposit?** Today it is refused, because money held should never stand without its entry. *We recommend yes:* the paper itself then holds the money, as invoices do, and it is brought in when books begin.
2. **When books begin in the middle of a year with papers there already, on which day?** *We recommend* the first day of a month after the last paper without an entry, with open papers brought in against opening balances. An accountant should confirm the account.
3. **May money received go straight to the bank account, unless a company says that it takes cash or cheques there itself?** *We recommend yes*, for new payment types only.
4. **Accounts for other countries:** shipped by us, or taken from the list the customer's accountant has? *We recommend the accountant's list*, by file, and shipped ones only where somebody has read the official source.
5. **Should an owner be able to stop keeping books here from a day on?** *We recommend yes:* no new entries after it, everything readable, nothing deleted.

## Handed over
- **COST:** stock in the books later; "Inventory value" in the menu; cost objects on journals. **COMPANIES:** the three buttons between companies, Tax on journal lines, currencies, tax accounts of other countries. **OWED:** refund, deposit, paid ahead without books; write-off. **TRADE:** the closing sentence of the ready-made app. **BILLING:** account roles asked by time and price forms. **PEOPLE:** 30 rights and the long lists in Customize. **ASSIST:** its bookkeeping words.

## Not checked
The real sign-in; AI employees and automations on acts of the books; notices; five companies of which one has no books (read only); what happens to the warning of the first count once BOOKS-PARTS-1 and FIRST-STOCK-1 stand together (read only).
