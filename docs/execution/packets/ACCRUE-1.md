# ACCRUE-1: expected and not here

Status: BUILDING (slice 1 built; 2 and 3 are not)
CI tier: pull request
Base: `packet/BOOKS-ASK-1` at 157364665e, merged again at 3c77403a71 (accepted). Critical: money, rights, company separation, one migration. Design read: REVISE at d27c82fc0b (`claude/review-ACCRUE-1-design`), its five musts and its rulings are written in below.

**A company adds this by** placing the list "Expected and not here" and saying what counts as regular. **It sees then** what is missing, why it is expected and how much, with one press that drafts the entry. **Without it** nothing is expected and nothing is asked.

**RULE ZERO.** Which blocks make this, and can a company build the same? A list, report or part over one more source of the shared catalogue, and three acts of the step catalogue on its rows. A company places, changes and takes them off itself. A rule names record types and fields by the company's design; code names no trade, type, supplier or account. Nearest blocks: "Due again" expects work on ONE record, "Journals that repeat" writes a fixed amount. Neither can say that a paper is missing. Their patterns are reused.

## For the owner: new functions, tables and rights (none taken as given)
| What | In plain words |
|---|---|
| Table `platform.expected_words` | What a company said: months, regularity, smallest amount, account, and what it dismissed, why, by whom. Only added to, never changed. No login reads it directly. |
| Table `platform.expected_takes` | Which draft was made for which missing thing. Same protection. |
| `expected_read`, `expected_say`, `expected_take` | Read, say and take, for the pages' login only (as the three of journals that repeat, 0310). Each asks who it is, the company, and the right to read the books and journals; the last two also the right to create a journal draft. `expected_read` gives the words of the asked bases only. |
| `expected_draft` | Asked at every Post of a journal: was this draft made for something missing? Yes or no and the month, no party, no amount. Finds nothing where the part was not added. |
| Guards that act by themselves | Nobody changes or removes a word or a take, and a robot never stands in them as the person. |

Income that is missing is shown, not booked. No new login, role or right of a person. The new kind of change waits for a review of its own; all of it stays closed in the real sign-in.

## What is set up
- **A rule, in Customize** (`declareExpected`, by hand or by the assistant's draft): a name, a basis, and the starting numbers.
- **The company's numbers,** on the list itself, for all or for one account or party: look back 6 months, came in at least 5 of them, stop after 2 missing in a row, from 0.00 on. These are my starting values; each can be changed.

| Basis | It names | Expected |
|---|---|---|
| **Repeats** | the books: lines on income and expense accounts of papers that name a party (no journal by hand, nothing another engine writes, nothing taken back, no paper that clears goods received); or ANY record type by its day, with or without a party and an amount | came in enough of the months looked at, and not in this one |
| **Done** | any record type: when it counts as finished (a condition), its day, party, an amount or quantity times price, and the link by which a paper names it | finished in the month, less what live papers that name it say |
| **Paper's period** | a paper type with a first and last day | the paper is here but dated later: the days of the month over all its days, of its amount |

Clocked hours are a "done" of their own: hours times one rate that names no person, as MADE-COST-1 allows, and only from the day after "paid up to" (the last day of a record type the company names, or a day a person says). Without that day the row asks for it and has no Draft. A type that brings in goods is refused as a basis (0169 to 0182 count it). So are lines that are spread over months already.

## How it is worked out (fixed code, exact decimals, one place)
- **What is offered for a month-end** is all that is owed at its last day: what was done or expected up to then, less what stands in the books by that day. An earlier thing still open is a row of its own again, with a draft that turns back the day after. A take is kept by thing, its own month and the month-end. A carried thing ends by its paper or a person's word, never by itself.
- **What stands counts, not what was pressed:** settled follows from our entries as posted, less their opposites. A cancelled paper brings its row back.
- **Amount:** the sum over the months in which it came, divided by their number, rounded half up once; the row shows the lowest and highest month too. Costs without the tax that is claimed back, because the posted line is read. Entries taken back, and our own drafts with their way back, do not count. Two currencies are two rows.
- **Which month a paper answers,** one rule for "missing" and the average: its stated period; else, a month with more papers than usual after an empty one gives its first to the empty one; else the first paper after a month we drafted answers that month; else its day. The row names the paper of each month, and a person can say "this one is for ...". A credit lowers its month and is no "came".
- **Stopped:** after the months in a row that the company set, no NEW month is expected. What is carried stays.
- **When:** the row stands once the latest usual day has passed, the press only once the month has ended. Closed months are not offered.
- **Matching** is by the ID of party, account and record, never by a name. All rows of the time looked at are read; too many is a refusal, never a part.

## What a person reads and presses
Row: what, party, account, month, amount, why ("came in 6 of 6 months, on average 410.00, last on 28 November"), the entries behind it (each opens), state, box.
- **Draft the entry** (`draftExpected`, one row or ticked rows, one yes). An ordinary journal draft through its own create: cost against "costs owed, no bill yet"; for income there is a row and no Draft. Dated the last day of the month, "Reverse on" the first day after. Nothing is posted; Post stays a person's. The amount is worked out again under the lock; another figure than was read is asked again.
- **Not expected** (`dismissExpected`): this once or for good, with a reason. It can be taken back.
- **What is regular here** (`sayExpected`): the numbers and the account on the other side. If there is one active account of the kind "costs owed", it is proposed (never one of `ledger_origin_accounts`, which no journal may use); otherwise a person chooses once.
- A row of a type without money (a report) has no Draft. The assistant may read, explain and prepare the same presses; no act has a place for an amount.

## Twice is refused
| Case | What happens |
|---|---|
| Two people, or the same form twice | one lock for company and month, one row for each thing: the second gets the first one's draft |
| Two providers for one thing (same party and month, same account or one that is not known) | one row: paper's period before done before repeats; the others stand in "why". Asked again under the lock |
| The paper is here as a draft, dated in the month or before | the row says "here, not posted" and has no Draft: post the paper |
| The paper is dated later | the row stays and says so with its amount; our entry goes through, and the difference falls into the later month |
| The paper came after the draft was made, dated in its month or before | its Post is refused, in `LedgerAction.review`, inside the write transaction; not for a reversal. Paper and amount are named only to who may read every list behind the row; anybody else always reads the same neutral words |
| The draft was changed | another day or no "Reverse on": refused at the Post, in words. Another amount is the person's right |
| The paper is posted into the same open month after our entry | the row returns as "Both are in this month". One press drafts the opposite, which also turns back on the same later day: the month keeps 432.00, the next one 0.00. The ledger does not let the first entry turn back early (0402), and that stays |
| An entry by hand on the account in that month, no party known | "Look first", with the entry; no box. A person says "it is this one" (the row goes) or "it is something else" (it can be drafted); both are kept with the name |
| The draft was archived | the thing is free again under a new draft ID; only the newest take may be posted |

## Its paper comes, in figures
Six months of 380.00 to 440.00, average 410.00. December: 410.00. 1 January: -410.00. The bill of 432.00, dated in January because December is closed: January carries 22.00. A bill of 395.00 gives -15.00. Outside work: 12 hours finished at 95.00 on an order, no bill: 1,140.00. A bill for 5 of the hours: 665.00 are left.

## Rights, companies, change of design
- Each basis rests on ALL lists it is worked out from, whole. Who is kept from one, or to their own records, gets no row of that basis, and the list says that not everything is shown. Nothing is called missing because a person may not see it. The press asks every basis: who may not read them all cannot draft, for it could be there twice.
- One company at a time, its own day and closed months. Another company's rows, words and takes never show, also by a known ID. A rule taken off: rows and acts go, words and takes stay. A changed basis is a new rule; other names and numbers keep it.
- **Refused in words before anything is written:** no journal with "Reverse on" and a review of its Post (0154 posts no other; Customize says what to add first); no account for the other side; closed month; books not started; amount below the smallest; a job or mark is copied only when all entries had the same one and the person may choose it, else left empty and said.

## Order, cost, tests
1. Repeats with what is carried over and all of "twice". 2. Done by link, and the paper's period. 3. Hours. Each pushed when green; then CODE FINAL ACCRUE-1.
- **Carried over, to the cent:** work of 1,140.00, bill in March: January 0.00. A paper of three months at 100.00, dated February: January 100.00. The monthly bill missing twice: January 410.00.
- **Cost:** only the months looked at are read, once for a page. To be measured with 10,000 papers and 100,000 posted lines; aim: under 1 second.
- **Tests:** the figures above to the cent; a made-up type with a monthly report that has no money; a made-up paper to a customer; the stopped supplier; every row of "twice", two of them with two real connections; second company; kept rights; placed, changed and taken off by hand and by the assistant's draft; without it the same screens and bytes.
- **Controls:** taken twice, two providers, paper came before the Post, average, carried on, a later paper does not stop the Post, the refusal names nothing, closed month, right not whole, other company, goods counted again.
- **Migration:** the brief says 0443, but the loader refuses a gap (`migrations.ts`), so it is 0414 here and gets its number at the join.

## Left out, and known limits
Rhythms other than the month; a part of a month that is still running; posting by itself; several companies in one list; income; the missing part of a monthly bill (a paper came, so the row goes). A bill posted in the same second as our entry is caught afterwards by "Both are in this month"; the Post takes no lock for it. Until the way back is posted the row says "waits to be turned back".

## Where this stands (30 December 2026)
- **Slice 1 is built and green:** `expected`, `expected-twice`, `expected-carry` on PostgreSQL; `expected-work` and `declare-expected-customize` without; ten controls red and restored; both type projects; `ledger-document-post`, `ledger-cost-objects`, `books-gaps-journals`, `repeating-journals`, `source-report-books`.
- **Owed:** the other unit files the change can reach (running), `source-rights-everywhere` (it ran out of time beside others), the measurement, clicks on the pages, ticked rows (each row has its own button today).
- **Red, not ours:** `link-set-later` "only the listed doors": `agent-trail-action.ts` of BOOKS-PROOF-1 is not on that list.
- **Next:** slice 2 (Done by link, the paper's period), then hours.
