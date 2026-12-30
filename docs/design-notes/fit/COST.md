# FIT-1, lane COST: what goods, jobs and made things cost

**For the owner.** "Cost" is the clearest case of your worry. Nobody has to use it, but everybody sees it.

**What a small business meets today and should not.** I started the application with an empty company. "Inventory value" stands in the menu of every page. Its page has four columns about cost, and for a shop that only counts pieces it says "Unstated: no record brings goods in at a cost yet". A new item asks for a usual cost in three currencies. The first stock count asks "Do you want this company's stock in the books? Choose the two accounts first; after the first count it is no longer possible." And whoever takes the ready-made set for buying and selling must type what every arrival cost.

**That question is honest, and it is the real problem.** Two choices of the first day can never be changed:
1. Once one piece has been counted, the company can never have its stock in the books.
2. A button that takes pieces without a cost can never start to look at cost. The kind of record has to be made again.

So a shop that starts simple, as we want it to, has already closed the door on growing.

**What the big ones lack.** What a job really cost counts only in a company that keeps its own books here. A workshop whose accountant uses another program sees the hours, but its parts count for nothing. There is one way to work out a cost, the average of all pieces: two machines of one kind bought at 4,000 and 6,000 both cost 5,000, whichever is sold.

**What I propose.**
- Nothing about cost is there until a company adds it. "What goods cost", "What stock is worth", "What a job cost", "Freight in the cost" and the others are parts, each added by itself.
- Underneath, each movement always keeps what it cost where somebody said it, and "not known" where nobody did. Never 0.
- **A start day.** Cost and books can be added on any day, for the pieces that lie there that day.

**Example (invented).** Ana's shop counts 10 pumps in January and sells 2. No page speaks of cost. On 1 March her bank asks what her stock is worth. She adds "What stock is worth". The system lists what lies there, 8 pumps, and asks what one cost. She types 12.50 and reads 100.00. The sales of January and February stay as they are, marked "before 1 March, cost not known". If she takes on a bookkeeper in June, the same list starts the books in June.

---

Everything is about main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN` = run here and seen, `READ` = read in the code. The parts with every place they show are in `COST.json`: 17 parts, 58 places, 17 leaks (counted by the script that wrote it; each cited file and line was opened by it).
Run here: the local server with the shipped application and an EMPTY company (`withStarterWorld`), the same with the ready-made set, clicked with Chromium; `first-stock-moved.test.ts` (5 pass, 0 fail); two scripts that apply changes to the shipped design.

## 1. The core

**The core is one rule, not a page:** a movement keeps what it cost, if somebody said so, and otherwise that the cost is not known. The average is worked out from those. The shipped engine does this already (`packages/postgres-provider/src/inventory-valuation.ts`, `readFrozenCostBook`). Without any cost it answers quantities and "unstated".

| Asked for today | Truly needed? | Asked by |
|---|---|---|
| Standard cost in CAD, USD, EUR on a new item (optional) | No. Part `cost.standard` | `packages/domain/src/catalog/definition.ts:172` RAN |
| Unit cost on every line of an arrival, required, in the ready-made set | Only for part `cost.goods` | `packages/domain/src/starters/distribution.ts:43` RAN |
| Currency of an arrival, required | Only with a cost. With one currency the system fills it in | `apps/web/src/component-registry.ts:4982` RAN |
| Books start, chart, inventory account, account for goods received and not billed, cost of sales account, the word "yes" | Only for `cost.books`. The accounts can be proposed from the chart | `packages/domain/src/bookkeeping/workspace.ts:275` READ |
| A choice before the first count | No. It is there because the choice is lost afterwards | `packages/postgres-provider/src/stock-difference.ts:166` RAN |

A and B can leave all of it out and nothing goes wrong: 10 counted gave 10 on hand (RAN), and 12 received less 6 taken gave 6 (RAN).

## 2. The parts

| Part | Plain name | Needs first | Cannot stand beside |
|---|---|---|---|
| `cost.core` | a movement keeps its cost | stock | |
| `cost.goods` | What goods cost when they come in | an arrival | the same button without a cost |
| `cost.value` | What stock is worth | `cost.goods` | |
| `cost.standard` | A usual buying price on an item | items | |
| `cost.books` | Stock stands in the books | `cost.goods`, books, chart | buttons without a cost; stock that moved before |
| `cost.freight` | Freight and duty go into the cost | `cost.books`, a supplier bill | |
| `cost.billprice` | A bill at another price follows the goods | `cost.freight`, bills compared with arrivals | |
| `cost.job` | What a record cost and earned | a record type of one company | |
| `cost.journal` | A journal line names a record | `cost.job`, books | |
| `cost.labour` | What clocked hours cost | `cost.job`, clocked time | |
| `cost.plan` | Planned beside actual cost | `cost.job`, `cost.books` | |
| `cost.byline` | A part's cost goes to what its line names | `cost.job` | |
| `cost.ordered` | Ordered and not billed yet | `cost.job`, orders | |
| `cost.making` | Made goods go into stock at cost | `cost.job`, `cost.books` | |
| `cost.gathered` | Hours and overhead in made goods | `cost.making` | |
| `cost.madeplan` | What open orders need made and bought | parts lists, buying worklist | a second type that makes |
| `cost.equipment` | A piece of stock becomes own equipment | `cost.books`, fixed assets | |

All seven kinds of change of this lane are in it: `declareJournalCostObject` (`cost.job`, `cost.journal`), `declareLabourCost`, `declareCostLines` (`cost.gathered`), `declareStockCosts` (`cost.freight`, `cost.billprice`), `declareOrderedCost`, `declareMadePlan`, `declareCostPlan` (`cost.plan`, `cost.byline`).

**What is good already.** Six of the seven kinds offer nothing in the shipped design (RAN: `labour 0, cost lines 0, cost plan 0, made plan 0, ordered 0, stock costs 0`). They appear when what they build on is there. The panels of a record are made only for types marked to collect costs (`packages/canonical-model/src/cost-object-source.ts:176` READ). The leaks are in what we ship around them.

## 3. The leaks, worst first

| # | A or B meets | How often | Where | Proof |
|---|---|---|---|---|
| 1 | Menu entry "Inventory value" | on all 20 pages opened of 20 (`grep -l "Inventory value" blank-*.html`) | `packages/domain/src/app/builder.ts:189` | RAN |
| 2 | "Unit cost *", required, on each line of an arrival of the ready-made set | each arrival of B | `packages/domain/src/starters/distribution.ts:43` | RAN |
| 3 | Three "Standard cost" fields on a new item | each item | `packages/domain/src/catalog/definition.ts:172` | RAN |
| 4 | "Do you want this company's stock in the books? ..." | once, at the first count, with no way to answer it there | `packages/postgres-provider/src/stock-difference.ts:166` | RAN |
| 5 | The page "Inventory value" with Average cost, Known value, Unvalued quantity, Landed cost coverage, and twice "Unstated: no record brings goods in at a cost yet" for each item | when 1 is pressed | `packages/domain/src/app/list-declarations.ts:1036`, `packages/postgres-provider/src/inventory-valuation-read-model.ts:76` | RAN |
| 6 | Customize: a form "Cost object for Journal draft", which offers Reservation, Stock count line and eight more as things to collect costs | each visit to Customize | `apps/web/src/customize-screen.ts:4182` | RAN |
| 7 | Customize: "New list: What stock is worth, beside the books" and the button "Set up stock accounting" among the choices | each visit | `packages/canonical-model/src/standing-open-sources.ts:451`, `packages/domain/src/bookkeeping/workspace.ts:295` | RAN |
| 8 | A new record with lines: "First add a record that brings goods in at a cost ..." to somebody who asked for quantities | each new record with stock | `packages/customization/src/apply/line-stock.ts:110`, `apps/web/src/component-registry.ts:5647` | refusal RAN, form READ |
| 9 | Company page: "Set up stock accounting", for who holds that right | each visit | `packages/domain/src/bookkeeping/workspace.ts:295` | READ; not shown to the local manager, who lacks the right |

**The five worst checked a second way.** 1 and 5: on the empty company and again after a count and with the set installed. 2: the form shows the star, and the set states `receiveAgainstSupplyWithCost`. 3: on the form as it opens and after saving, and in the code. 4: clicked by hand, and stated word for word in `first-stock-moved.test.ts`.

**The assistant.** Its first drafting step lists one line for each kind, whatever the company has: 110 kinds, 7 of this lane (RAN: a count over `DRAFTER_KINDS`; the full guidance of these 7 is 7,244 characters of 151,471 and is sent only for kinds it chose, `packages/customization/src/ai-draft-kinds.ts:931` READ). Handed to ASSIST.

## 4. What stays guarded when it is not seen

- **"Not known" is never 0.** Taking pieces with no known cost at average gives a part "not known", in words. This stays in the core. If a list, a job or a paper adds such pieces up, it must say how many it left out, as the job page does (`apps/web/src/engine-answers/costing.ts:155` READ).
- **Who may see a cost.** The right is asked by the reads that the query behind "Inventory value" names (`packages/canonical-model/src/item-costs.ts:1` READ). **So the page may go, the query may not.** Taken out together, standard costs, freight, counts, opening stock and the plan would all lose the thing they ask. This is the one real danger of proposal 1.
- **Costs that exist and are not shown.** After an arrival type is taken off, its costs still count in the average and are told to nobody (`COST-HOME-1`). The approver reads this before the yes. Keep it.
- **The first-count question must not simply be hidden.** Today the choice is lost by the count. Without the question and without a start day the shop would lose it unseen. It may go only together with proposal 4.
- **Checks stay with the engine:** no negative value, one yes to exact figures, no movement before a later valued one, no freight on goods that have gone back.
- **One cent, one place.** A job's labour is shown beside the books and says "(not posted)". When hours go into made goods they leave an account the company named. Both must keep saying which they are, or a boss adds the same hour twice.

## 5. Adding it later, and taking it off

| On the day H needs it | Today | One-way? | Proof |
|---|---|---|---|
| A button without a cost gets one | Refused: "..._stock_slip already exists." The refusal does not even name the reason | yes | RAN |
| A button with a cost stops asking | Refused the same way | yes | RAN |
| Stock into the books after the first movement | Refused: "Stock has moved in this company already, so it can no longer be kept in the books." | yes | RAN |
| Stock out of the books again | "keeping stock in the books cannot be switched off" | yes | READ `packages/postgres-provider/src/stock-setup-review.ts:247` |
| The two accounts changed | "Neither of the two accounts can be changed later" | yes | READ, same line |
| The value page after months of arrivals at a cost | right at once: 12 at 2.50, 6 taken, "CAD 15.00" for 6 | no | RAN |
| A type marked to collect costs | works; a second mark is refused, and no change takes it off | yes | RAN / READ `packages/customization/src/apply/ledger-cost-object.ts:138` |
| That mark by itself in the real sign-in | "This change alone cannot be sent for review today ... ask us to set it up" | dead end | READ `apps/web/src/customize-screen.ts:4196` |
| Pay rates | carry a day, so hours of before are valued; never taken off | yes | READ |
| Planned cost | only for records opened afterwards; can be taken off and comes back with its plans | no | READ `packages/customization/src/apply/declare-cost-plan.ts:377` |
| Finished goods at cost | parts taken without a cost must be put back and taken again first | no | READ `packages/canonical-model/src/stock-finish.ts:358` |
| Freight, bill price | goods already in the books; never taken off | yes | READ |

10 of the 17 parts are one-way today (field `oneWay` in the JSON).

FIRST-STOCK-1 names five reasons why the start after the first movement was not built: a document that states every item, place, lot and number with a cost; averages that start there; returns that reach back; the account it is booked against; units out with a customer. I agree with that list. Proposal 4 answers each.

**H sells its rental side.** Its machines leave as sold stock or as sold assets. Then the parts `cost.equipment`, `cost.labour` and the marks of the hire types should come off. Today only two of the kinds can be taken off by their own form (`declareOrderedCost`, `declareMadePlan`), and `declareCostPlan` in part.

## 6. The top end (G)

| Limit | Number | Where |
|---|---|---|
| Ways to work out a cost | 1, the moving average over all places. No cost by piece, lot or oldest first. A first-in-first-out engine exists, but only tests use it | `packages/canonical-model/src/document-posting-schema.ts:132`; `packages/domain/src/inventory/costing/engine.ts:38` |
| Cost of one numbered piece | the average of its item, also when it becomes own equipment | same |
| Currencies of a usual cost | 3, fixed: CAD, USD, EUR | `packages/canonical-model/src/item-costs.ts:28` |
| Freight billed in another currency than the goods | refused | `packages/canonical-model/src/stock-cost.ts:278` |
| Received lines for one added cost | 200 | `db/migrations/0261_stock_cost_additions.sql:335` |
| Lines of one finish | 200 | `packages/canonical-model/src/stock-finish.ts:85` |
| Extra cost lines of a made thing | 8 | `packages/canonical-model/src/gathered-cost.ts:37` |
| What a pay rate may name beside a person | 3 | `packages/canonical-model/src/rate-asks.ts:19` |
| Postings a job page lists | 200 | `db/migrations/0231_document_stock_part_return.sql:665` |
| Record types the plan makes | 1 | `packages/customization/src/apply/declare-made-plan.ts:167` |
| Lines one plan reads | 20,000 of each sort, then it refuses | `packages/postgres-provider/src/made-plan-read.ts:54` |
| Rows of the value list in a file | 5,000 | `packages/domain/src/inventory/valuation.ts:52` |
| Speed of the value page | reads every movement of the company, 100 at a time, at each opening | `packages/postgres-provider/src/inventory-valuation-read-model.ts:148` (time NOT CHECKED) |
| Closed until our installer opens it | opening stock, differences, transfers, finished goods, goods between companies | `apps/api/src/staff-open-kinds.ts:28` |

**Missing for F, and it is a wall:** the cost of parts on a job, planned cost and finished goods all ask for own books. F has none in its list. The parts' costs are known, since each take keeps its cost, but the job reads only what was posted.

## 7. People, in a company of 40

| Part | Who needs it | Are the others spared today? |
|---|---|---|
| Goods at a cost, value | buyer, bookkeeper, owner | Amounts: yes, withheld whole. But a clerk who may see one cost must be able to read EVERY type that brings goods in, and a new arrival type takes the sight away from who may not read it (`packages/customization/src/cost-source-words.ts:152`) |
| Usual price | buyer | Yes, left out for who may not see costs |
| Stock in the books, freight, bill price | bookkeeper | Yes, rights by name |
| Job result, hours, planned cost | owner, job leader | Too much so: all of it stands behind the right to read the company's BOOKS (`db/migrations/0231_document_stock_part_return.sql:666`, `apps/web/src/engine-answers/costing.ts:343` READ). A job leader who may not read the books sees no result of the own job, not even the hours |
| Pay rates | owner, pay clerk | Yes, two rights by name |
| Taking parts | mechanic, driver | Yes: a tick lets them take without seeing the cost (`packages/canonical-model/src/role-choices.ts:39`) |
| Finish, made plan | planner, shop leader | Finish asks two rights and to see costs, so a shop leader without them cannot report a thing as made |

## 8. The table

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Movement keeps its cost | never | needs | needs | needs | needs | needs | needs | needs |
| Goods at a cost | never | later | later | later | needs | needs | needs | later |
| What stock is worth | never | never | later | only some people | only some people | only some people | only some people | later |
| Usual buying price | never | later | later | later | only some people | only some people | only some people | later |
| Stock in the books | never | never | never | later | needs | later | needs | later |
| Freight in the cost | never | never | later | later | only some people | only some people | only some people | later |
| Bill at another price | never | never | never | later | only some people | later | only some people | later |
| What a job cost | never | never | later | later | later | missing | only some people | later |
| Journal line names a record | never | never | never | never | only some people | only some people | only some people | later |
| Cost of hours | never | never | later | later | never | only some people | only some people | later |
| Planned beside actual | never | never | later | later | never | missing | only some people | later |
| By what a line names | never | never | never | later | never | later | only some people | later |
| Ordered, not billed | never | never | later | later | never | only some people | only some people | later |
| Made goods at cost | never | never | never | later | never | missing | only some people | later |
| Hours, overhead in them | never | never | never | never | never | later | only some people | later |
| Plan of made parts | never | never | never | never | never | later | only some people | later |
| Stock becomes equipment | never | never | never | later | never | later | only some people | later |

"missing" for F: the part exists, but only with own books. D and C meet the same wall the day they want it.
Checked on businesses that are none of the eight: a bakery (throws away, wants no cost on a loaf but wants flour at a cost: so cost belongs to the button and the item, not the company), a vineyard (made goods wait two years: `cost.gathered` with waiting cost), a theatre (what a production cost, no stock at all: `cost.job` with hours and bills only), a museum shop (goods left by others that are not its own: pieces with "belongs to somebody else" must never count as value; nothing says so today, NOT CHECKED further).

## 9. What I propose

### The parts as I would build them
Each is declared once by the engine, as BOOKS-PARTS-1 does for the books (`registerEnginePart`, on its way). Nothing below is a switch that hides: without the part the saved design does not contain it.

| Part | Appears when added | Without it the engine | Added later | First five minutes |
|---|---|---|---|---|
| `cost.goods` | a cost on the arrivals the company picks; takes keep their average | keeps pieces, cost "not known" | button widened from a day on | pick the arrivals; type one real cost; see it on that arrival |
| `cost.value` | one saved list, placed where the company wants | answers nobody | at once | opens with the figures; pieces not known are counted beside it |
| `cost.standard` | one field, in the company's own currency | | empty field | type it where wanted; offered as start price of an order |
| `cost.books` | entries at each movement, the count asks what found goods cost | posts nothing | the start day, below | pick the day, read the proposed accounts, type costs that are not known, one yes |
| `cost.freight`, `cost.billprice` | two buttons on the bill, two rights by name | refuses nothing, shows nothing | from the next bill | take the last freight bill, see each cent, say yes |
| `cost.job` | the result panel on the types picked | says nothing | parts of before counted as "without a cost" | open the last job, read what is in it and what is not |
| `cost.labour` | rates, and hours in the result | hours only | rates with a past day | one rate for everybody, then exceptions |
| `cost.plan`, `cost.byline`, `cost.ordered` | one panel each | | as in 5 | on one open job |
| `cost.making`, `cost.gathered` | "Finish", then the extra lines | goods can be made into stock with "cost not known" | from the next finish | finish one piece, read what went in |
| `cost.madeplan` | the plan on the buying list | | reads today's orders | see what one order lacks |
| `cost.equipment` | two buttons on a unit | | one piece at a time | turn one machine |

### Moments of need (offered once, in plain words, never added by itself)
"What is my stock worth?" asked of the assistant or in search: `cost.value`. A price typed in the notes of an arrival: `cost.goods`. The books are started and stock exists: `cost.books`. A bill from a carrier in the month of an arrival: `cost.freight`. "Did we earn on this job?": `cost.job`.

### What the ENGINE needs
1. **A costing that starts on a day.** The button gets "from this day at a cost" in place, both ways. Today it is a fixed word of the button (`packages/customization/src/apply/line-stock.ts:745` READ).
2. **A start day for value.** A list of what lies there that day by item, place, lot and number, with one cost each, whole or not at all, under the lock that stops postings. The average starts there. A return of goods that left before the start comes back at a cost the person states. Units out with a customer are listed, with the place they are at. Without books it is the same list and no entry. The opening count is widened for it; no new kind of document.
3. **The result of a job reads the kept cost of a movement** where nothing is posted, and the posted one where it is. Never both: the movement says which. Seeing it becomes a right of its own, beside the right to read the books.
4. **The question "may this person see costs" stands on its own**, not on a page's query.
5. For G, later: the cost of a numbered piece is its own, chosen for an item before its first arrival.

### What the SCREENS need
1. "Inventory value" leaves the shipped menu and is a list a company adds.
2. The three standard costs leave the shipped item. One field in the company's currency comes with the part; a second currency when the company has one.
3. Customize offers a journal's record only when some type collects costs; "What stock is worth" and "Set up stock accounting" only with goods at a cost.
4. A new record with stock says nothing of cost until `cost.goods` is there.
5. The ready-made set in two: goods by quantity, and beside it "with what they cost". Only after engine point 1, or a shop that takes the simple one is stuck with it.

### What one shared mechanism must be able to do for these parts
- Bring fields, a list, buttons, rights, choices of a form and words of the assistant together, and take exactly those away.
- Belong to one place in a design (this button, this record type), not only to the whole company.
- Differ between own companies: company 1 keeps stock in its books, company 2 does not, with one design.
- Start on a day, and say what was before.
- Say what waits before it goes (freight half added, cost waiting on an account).
- Offer a part at its moment, once, and remember the no.
- **Hardest case:** H on the day it goes from E to G. Two warehouses, 300 pieces with a cost and 40 without, 6 out with customers, one arrival half received, freight on its way, and an old button without a cost still used by a driver. One press must add `cost.books` from 1 July, ask only for the 40, leave the driver's page as it was, and change nothing in the other four companies.

### The order
| | Change | Takes away from A and B | Work | What could go wrong |
|---|---|---|---|---|
| 1 | "Inventory value" becomes a list to add | leaks 1 and 5 | small | rights: the query must stay, or costs open or close for the wrong people. The tests `cost-home-rights` and `item-cost-hidden` must stay green unchanged |
| 2 | Usual cost becomes a part | leak 3 | small | order lines, the plan and lot values read these fields (`packages/canonical-model/src/stock-sources.ts:224`); each must do without. A role could see an amount if the field came back under another name |
| 3 | Customize and the record form offer cost only where it can be | leaks 6, 7, 8 | small | none for money; a real choice could be missing, so test both sides |
| 4 | The start day, and buttons that change their costing | leak 4, then 2 | large; money and stock | a piece counted twice or left out; a return of before at a wrong cost; a rival posting that minute. One review of the whole, one yes, stock and books compared to the cent |
| 5 | A job's result without own books | nothing; opens C, D, F | medium; money | a cost counted twice, kept and posted |

The first three are the least work and risk. The fourth is what lets a company grow, and I would build it next, before anything new in this lane.

## 10. One test for each part ("not added, not there")
On "Kiln House", a made-up company with the types Firings and Clay loads:
- `cost.core`: 10 loads counted and 4 taken leave 6, and no page, file or answer holds the word cost or an amount.
- `cost.goods`: a new Clay load has no cost field and is received with one press.
- `cost.value`: no menu, search, list choice or address answers with what stock is worth, and a person with every right is refused by the address too.
- `cost.standard`: the form, the file import and the list columns of an item name no usual cost.
- `cost.books`: a count, a loss and a move post nothing and ask nothing, and the books hold no entry from stock.
- `cost.freight`: an issued bill of a carrier shows neither button, and no role lists the two rights.
- `cost.billprice`: a bill at another price is refused with the reason and without speaking of goods in stock.
- `cost.job`: a Firing with parts and hours shows no result, posting or margin, to nobody.
- `cost.journal`: a line of a journal has no place for a record.
- `cost.labour`: hours clocked on a Firing are hours only, and the assistant says that no rate is kept.
- `cost.plan`: opening a Firing keeps nothing and its page says nothing of a plan.
- `cost.byline`: a line can name a shelf and the shelf shows no cost.
- `cost.ordered`: an open order for a Firing leaves its result as it was.
- `cost.making`: a Firing has no "Finish", and made pots come in by an ordinary arrival.
- `cost.gathered`: "Finish" takes parts and bills only and names no hours.
- `cost.madeplan`: the buying list has no part about making.
- `cost.equipment`: a numbered kiln in stock offers neither button.

And one for growing: Kiln House counts for a month, adds the start day, and stock and books agree to the cent from that day, while every document of before reads as it did.

## 11. Questions only the owner can answer
1. **Against which account does stock come in on the start day** when the company worked before? I recommend the account for opening balances, named and confirmed by the bookkeeper, never income. (Money; ask the accountant.)
2. **May costs and job results be shown without books here, and to a job leader who may not read the books?** Until now both need the books. I recommend yes to both, by a right of its own, with the words "not in the books". (Access.)
3. **May a company stop keeping stock in the books?** Today never. I recommend yes, from the first day of a year, with the value leaving to an account the bookkeeper names. (Money, tax.)
4. **May a numbered piece keep its own cost** instead of the average, for items chosen before their first arrival? I recommend yes, for dear machines, after the start day. (A ruling on money that was decided the other way.)
5. **May the owner of a company open opening stock, differences and transfers himself** when he adds stock in the books? Today our installer has to. I recommend yes, as a part of that one yes. (Access.)

## 12. On its way (packets pushed since 28 December, records read)
1. BOOKS-PARTS-1: the acts of the books come as parts a company adds, with "Add a part, or take one off" and a way for each engine to declare parts. As parts. This is what I would widen.
2. COST-RATE-1: a pay rate may name any field of the hour, also of a linked record. Comes with `cost.labour`, only when ticked.
3. COST-LATER-1: a hidden cost stays hidden after its button is gone, and on a kept paper. A guard for everybody, no part; needed before parts come off.
4. WEAR-1: other ways of wear for own equipment, by a button the company places. As a part.
5. COUNT-SPEED-1: long stock documents post faster, also in the books. For everybody, unseen. It helps the start day, which is one long document.

## 13. Handed over
- SCREENS: the shipped menu; "New list" names every source there is.
- BOOKS: stock accounts in the starter chart, the acts on the company page, who opens closed parts.
- TRADE: the ready-made set in two (after engine point 1).
- ASSIST: the list of all kinds in the first drafting step.
- STOCK: the opening count, where the start day would be entered.
- COMPANIES: goods between own companies at cost; the three fixed currencies.
- PEOPLE: one cost needs the read of every arrival type.

## 14. Not checked
The real sign-in (only the local server was run); the page of a job in a company without own books, seen in a browser; "Finish", freight, own equipment and gathered cost pressed on a page; papers that print a cost; the time the value page takes with many movements; pages for people outside; search and scanning beyond the pages opened. Node here was 22.24.0, not the pinned 22.22.2.
