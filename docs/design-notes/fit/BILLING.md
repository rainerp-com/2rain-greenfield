# FIT BILLING: price rules, repeating bills, and buttons that make or bill a record

**For the owner.** An empty company sees nothing of this part. That is right. The trouble starts with the first step.

**What a small business meets today that it should not**
- Take the ready-made set "Buy, stock and sell goods" and open Customize: 1,668 boxes to fill or tick on one page. 755 of them are about buttons that make or bill something. One single form, "one invoice for many records", has 531.
- Say "120.00 every month for looking after a garden", and the form asks 24 things: hours, weeks, four weeks, percentages, a time zone, a second currency question. Eight would do.
- To type the 120.00, a page also offers a price for one customer, a price list, and giving somebody a price list. The list gets a column "Monthly care billing proposal", which means nothing to anybody.

**What goes wrong when a company grows (this one is about money)**
- Rosa's garden has been looked after since July, and you wrote her invoices by hand. In December you add the monthly price. That same day "Ready to bill" shows her with 600.00 for all five past months, already ticked. One press drafts them all again. A person still has to issue it, but nothing on the page asks what was billed before.
- A price rule can never be changed or ended. Who began with a price per day cannot add a price per week. The program says: "Changing a binding is not available yet."

**What the biggest one lacks:** one kind of record can be priced in one currency only; price by use (a meter with some use free) is worked out inside but nobody can switch it on; a button cannot be taken off again.

**What we propose**
1. Show one line for each thing you could add, and open the long form only when you press it.
2. A price rule begins with: what does it cost, how often, from which day, on which invoice. Everything else is a part you add to that same rule on the day you need it.
3. When a price rule meets records that run already, ask once: "Billed until which day?" Nothing before that day is ever offered.
4. A rule and a button can be ended from a day. What was billed stays.

*Example.* Rosa: 120.00, every month, "billed until 28 December". The next bill is offered on 28 January. A year later you rent out machines as well: you press "Add a price for a week" on the rule for machines. Rosa's rule shows nothing of it.

Four questions for you stand in section 11.

---

Main `412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`. `RAN`: run and seen. `READ`: read in the code.

## 1. How it was run
- **Forms.** A throwaway script put the shipped design through the real parser and apply step, drew the Customize page (`renderCustomizeScreen`) and the Builder's price form (`priceRuleForm`), and counted `select`, `input` and `textarea` without the hidden ones.
- **Trade set.** The same, after every round of `DISTRIBUTION_STARTER` (`test/helpers/starter-rounds.ts`).
- **Pages.** The composed application on PostgreSQL 16 with an invented "Care agreements" type (customer, currency, start, end). First only an invoice type, two running agreements, then the price rule, then the price, published on the page as a person does.
- The helpers were local and are not committed. Node 22.24.0 was used, not the pinned 22.22.2; nothing here rests on digests.
- **Not run:** an old invoice typed by hand beside the rule. That the rule does not ask about earlier bills is seen on the page; that a hand-typed one would not stop it is READ (nothing in `billing-generate.ts` reads bills without a charge of its own).

## 2. The core today
There are two engines here, and each has a core of its own.

**A. The button** (`docgen`): makes the next record, or puts the lines of a record on a draft invoice.

| Asked today | Needed? | Where |
|---|---|---|
| from which record, which lines, which invoice | yes; filled in when there is one choice only | `customize-screen.ts:9192` |
| who pays, in what currency | could be filled in: the customer link and the currency of the record | `document-generation-schema.ts:437` |
| the account the lines go to | only with books | lane BOOKS |
| words on the line | could be filled in: the line's own name | `customize-screen.ts:9428` |

**B. The price rule** (`billing`): one amount that repeats, or one price for time.

| Asked today (24 boxes, RAN) | Needed? | For the core |
|---|---|---|
| name, price is, when billed | yes | ask |
| who pays, record currency, agreed start, agreed end | yes, but one choice each in the made-up company | fill in, show |
| price currency (`component-registry.ts:3557`) | no: the record has a currency | fill in from the company |
| time zone (`:3621`, typed by hand) | no: the company has a clock | fill in |
| invoice to use, its name, its number letters | one question | fill in the only one, or make one |
| 5 more time prices, "each month on its own" (`:3551`) | part "several prices" | leave out |
| which time counts (`:3561`) | part "the real time" | leave out |
| prices differ, fill gaps (`:3578`) | part "prices that differ" | leave out |
| 3 percentage names (`:3603`) | part "percentages" | leave out |

The amount is asked elsewhere: after the change is live, on a record, under "Show prices". So a first price is two approvals and two pages.

**What the core needs from the record type** (READ `billing-binding-draft.ts:379-452`): a REQUIRED customer link, a required currency, and TWO fields of date with a clock time. A type with only a start is offered no rule (RAN: 0 offers), though a record may leave the end empty and is billed all the same (RAN: 240.00 for two months).

## 3. The parts
30 parts; the `.json` holds what each shows, with file and line. "Needs" is what must be there first.

| Part | Needs | Cannot stand beside | One-way today |
|---|---|---|---|
| **A button that makes the next record** (core A) | - | - | yes |
| Only the lines that are short | a button | - | yes |
| One for each line or linked record | a button | only the short lines | yes |
| When a button is there | a button | - | no |
| Undo what a press made | a button | - | yes |
| Move chosen lines | lines | - | yes |
| **Bill the lines of a record** (core A) | an invoice | - | yes |
| What each line says | bill lines | - | no |
| Agreed total, extras, never, later | bill lines | - | no |
| A cost that comes in higher | bill lines | - | no |
| In shares, up to a percent | bill lines | what was taken | yes |
| What was taken from stock | bill lines, stock | in shares | yes |
| Clocked time | bill lines, clock | - | yes |
| One invoice for many records | an invoice with a period | a price rule on that record | yes |
| Ready to bill list | bill lines, stages | - | no |
| A stage prepares the bill | bill lines, stages | - | no |
| Credit what came back, or was not used | bill lines, credits | - | yes |
| **A price rule** (core B) | an invoice | one invoice for many | yes |
| Several prices for time | price rule | - | yes |
| The real time, out to back | price rule, booking | - | yes |
| Percentages on the time | several prices, billed when the 28-day price is reached | - | yes |
| Prices that differ by thing, kind, record | price rule | - | yes |
| A customer's own price, price lists | price rule | - | no |
| Least, highest amount, discount | price rule | - | yes |
| Price by use, with free use | price rule | - | cannot be added |
| Customers with their own rhythm | price rule | - | yes |
| Ahead, with unused time back | price rule, credits | time that is not charged | yes |
| Time that is not charged | the real time | ahead | lane BOOKING |
| On each line, billed with its record | price rule | - | yes |
| Drafts prepared by themselves | price rule | - | no |

Check on businesses that are none of the eight: a music school (a fixed amount a month, lessons on lines) needs only the core of B and "bill lines"; a parking lot by the hour needs the core of B and "several prices"; a printer needs core A alone.

## 4. How it is kept away today
- **Empty company: clean.** 31 forms and 294 boxes in Customize, none of this lane (RAN). The shipped design holds no price rule and no button (RAN: 0 hits of `billingPlans` and `documentGenerations`).
- **Forms come by fact, not by wish.** Each form is drawn as soon as the design could take it: one type with lines brings "Move chosen lines"; an invoice brings "Bill lines"; an invoice with dates and stages brings "one invoice for many".
- **Pages:** the panels come with the price rule (`surface-runtime.ts:17811`, `:4426`). Good: company adds it. But they all come with the first rule, at once.
- **Assistant:** its lists of choices are left out when empty. The texts of the kinds are always there: 18,908 of 151,471 letters are of this lane (RAN), sent only for kinds it picks.
- **Automations:** none can press a button that bills; the program refuses it (`document-generation.ts:1419`). Drafts of a price rule can be prepared by a daily run, once an owner gave it their own permission.
- **Papers, search, scan, notices, outside pages:** nothing of this lane found that a company did not add.

## 5. The leaks: 18, worst first
Ordered by how often a person of A or B would meet them.

| # | What | Where | |
|---|---|---|---|
| 1 | "Collect billable records": 531 boxes, 210 lists, 8,068 choices | `customize-collect-form.ts:306` | RAN |
| 2 | "Move chosen lines": 11 forms, 128 boxes after the trade set | `customize-line-move-form.ts:19` | RAN |
| 3 | The price rule form asks 24 things for one amount a month | `component-registry.ts:3520` | RAN |
| 4 | The prices panel: 4 forms, 12 boxes; 2 are needed | `surface-runtime.ts:17870` | RAN |
| 5 | "... billing proposal": column, sort, group, record line | `apply/billing-binding.ts:661` | RAN |
| 6 | "Ready to bill" on the list for whoever opens it | `surface-runtime.ts:14105` | READ |
| 7 | "Show prices" on the record for whoever opens it | `surface-runtime.ts:17813` | READ |
| 8 | "Charge so far: no figure can be shown" before a price exists | `engine-answers/billing.ts:58` | RAN |
| 9 | Time zone typed by hand | `component-registry.ts:3621` | RAN |
| 10 | Price currency asked although the record has one | `component-registry.ts:3557` | RAN |
| 11 | Several prices explained to who wants one amount | `component-registry.ts:3551` | RAN |
| 12 | Three percentage names the form then refuses for a fixed amount | `component-registry.ts:3603` | RAN |
| 13 | "Can differ for each Customer": offered, and always refused | `billing-binding-draft.ts:674` | RAN |
| 14 | "When a button is there": 4 forms, 24 boxes after the trade set | `customize-screen.ts:9208` | RAN |
| 15 | "What the lines of a bill are" for every bill button | `customize-screen.ts:9231` | RAN |
| 16 | The approver reads "Proration none, pause policy suspend" | `render.ts:1045` | RAN |
| 17 | Ahead and own rhythm are choices for everybody | `customize-screen.ts:10425` | READ |
| 18 | 12,245 letters of price guidance for one fixed amount | `ai-draft-kinds.ts:433` | RAN |

**The worst five, checked twice.**
1. Counted in the page; and in the code, which draws up to eight record blocks, each with every field of every type (`customize-collect-form.ts:309`).
2. Counted in the page; and in the code, which offers every own type with lines and asks for no wish (`line-move-draft.ts:62-72`).
3. Counted in the form: 24 boxes and 1,146 words; and read box by box (`component-registry.ts:3520-3635`).
4. Seen on the live page before any price; and read (`surface-runtime.ts:17855-17903`).
5. Found in the design's list, record and form; and seen on the live list and record. The form itself hides it (`surface-contract.ts:404`).

## 6. What must stay told
- **Billed too much, billed again.** "Charge so far" and "Ready to bill" name what was billed too much. These sentences stay even where a panel is not placed: they belong on the record as a warning, like the one before closing (`move-unbilled-warning.ts:12`).
- **Out before the agreed start** (`booking-billing-hours.ts:49`): stays with the booking, because it stops money later.
- **Typed bills for the same customer** (`docgen-hand-typed.ts:26`): the program cannot know if they are for the same goods, so it says it. It does this for "what was taken". A price rule has no such sentence. It should.
- **Not placed is not unknown.** If the button "Generate charges" is off the page, time still becomes due. The list "what is due" must then say so to an owner.
- **Never go away:** one line billed once; two rules never charge the same time, meter or fee; one currency on an invoice; a price fixed once billed.

## 7. Adding it later
| What happens on the day H needs it | Proof |
|---|---|
| **Every past period is offered, ticked.** Agreement since 28 July, rule in December: 600.00 due; one from 26 October: 240.00. "All rows here: CAD 840.00" | RAN |
| The only warning is one sentence in the approver's text ("drafts these charges for its earlier dates too") | RAN |
| **The record type may be unfit for good.** A price rule needs a required customer link; a link added to a type that exists is always optional ("cannot be given it yet"). Such a type is offered no price rule: a new type must be made and the records moved | RAN |
| **A rule cannot grow.** Day price live, week price wanted: refused under a new name, under the same name, and as a new version of the same rule | RAN |
| **A rule cannot end.** No kind of change ends it. A rollback takes off the newest change as a whole | READ |
| **A button cannot be taken off.** No kind of change removes one | READ |
| Customer prices, price lists and new amounts: by date, history kept. This is how it should be everywhere | RAN |
| Prepared drafts: added and taken off by one choice, drafts stay | READ `apply/declare-prepared-bills.ts:71` |

The plan foresaw both. ADR-0083 line 132 speaks of a "cutover" that "records the first unbilled instant", and line 207 of ending an attachment. Neither has a kind of change; a search of the code for either finds only an error text of another meaning.

**H sells its rental side:** open agreements must be billed to the last day, credits must still find their invoice, and the reports of five years must still read. So "take off" can only mean: no new charge from a day on.

## 8. The top end
| Limit | Number | Where |
|---|---|---|
| currencies a price can have | 3 (CAD, USD, EUR; pounds refused, RAN) | `billing.ts:150` |
| currencies on one kind of record | 1: a second time rule in USD is refused, a fee in USD too (RAN) | `billing-binding.ts:290` |
| price rules that charge time, for each kind of record | 1 | `billing-binding.ts:271` |
| records in one look at "Ready to bill" | 25 | `surface-list.ts:201` |
| periods in one press, for one record | 60; with its lines 600 | `billing.ts:19`, `billing-generate.ts:2600` |
| lines of a record billed together by price rules | 120 | `billing-members.ts:33` |
| lines one button copies | 100 | `document-generation.ts:95` |
| records one press makes, for each line / linked record | 25 / 50 | `:156`, `:215` |
| records on one collected invoice | 200, from at most 8 kinds | `:221`, schema `:852` |
| rows of a rate table | 500 | `document-generation.ts:3294` |
| rows of the lists "Ready to bill" and "Ready to check" | 1,000 each, then nothing is told | `ready-source.ts:23`, `prepared-source.ts:24` |
| buttons in one company | 64 | schema `:857` |
| price rules in one company | 32 plan entries | `billing.ts:1033` |

G meets these first: 25 records a look for 400 people; one currency; and a combined invoice (200 records) that stops instead of going on to a second one. **Missing whole:** price by use. The engine has meters, free use and a price above it, but no kind of change connects readings to a rule (READ: `meterReadings` of a price rule has no writer in `packages/customization`).

## 9. People
| Who, in a company of 40 | Needs | Can the others be spared it today? |
|---|---|---|
| owner, office | prices, Generate, Ready to bill, issue | - |
| planner, desk | "comes to so far", to answer a customer | no: with the right to read the type comes the link "Show prices", then "You cannot see the published prices" |
| driver, mechanic | nothing of this lane | partly: "Ready to bill" is on their list and answers "you may not see both. Ask an owner" |
| bookkeeper | drafts, credits | yes, by rights |

The approval text says that only a role with all rights can publish prices or generate charges: "Other roles cannot be given them yet" (RAN). For 40 people that means too many rights for the clerk who makes the monthly bills.

## 10. Which part for whom
`needs` / `never` / `later` / `people` = only some people / `missing`

| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| A button that makes the next record | never | later | needs | needs | needs | needs | needs | later |
| Only the lines that are short | never | later | later | never | needs | needs | needs | later |
| One record for each line or each linked record | never | never | later | later | never | needs | needs | later |
| When a button is there | never | never | later | later | later | needs | needs | later |
| Undo what a press made | never | never | later | later | never | needs | needs | later |
| Move chosen lines to another record | never | never | later | later | people | later | needs | later |
| Bill the lines of a record | never | later | needs | needs | needs | needs | needs | later |
| What each invoice line says | never | later | needs | later | needs | needs | needs | later |
| Agreed total, extras, never billed, billed later | never | never | later | never | never | needs | needs | later |
| A cost that comes in higher is charged on | never | never | later | never | never | needs | needs | later |
| Bill in shares, up to a percent | never | never | later | never | never | needs | needs | later |
| Bill what was taken from stock | never | later | needs | later | needs | needs | needs | later |
| Bill clocked time | never | never | needs | later | never | needs | needs | later |
| One invoice for many records | never | never | later | never | later | never | needs | later |
| A list of what is ready to bill | never | never | later | later | people | later | needs | later |
| Reaching a stage prepares the bill | never | never | later | later | later | needs | needs | later |
| Credit what came back or was not used | never | later | later | later | needs | never | needs | later |
| A price rule: one amount that repeats, or one price for time | later | never | later | needs | never | later | needs | later |
| Several prices for time, the cheapest is charged | never | never | never | needs | never | never | needs | later |
| The real time, from hand-over to return | never | never | never | needs | never | never | needs | later |
| Percentages on the time charged | never | never | never | later | never | never | needs | later |
| Prices that differ by thing, kind or record | never | never | later | needs | later | later | needs | later |
| A customer's own price, and price lists for a rule | never | never | later | later | later | later | needs | later |
| A least amount, a highest amount, a discount | never | never | later | later | never | never | needs | later |
| Price by use: a meter with free use | never | never | never | missing | never | never | missing | missing |
| Customers billed in their own rhythm | never | never | never | later | never | never | needs | later |
| Billed ahead, unused time given back | later | never | later | later | never | never | needs | later |
| Time that is not charged | never | never | never | needs | never | never | needs | later |
| A price rule on each line, billed with its record | never | never | never | needs | never | never | needs | later |
| Drafts prepared on the day they are due | later | never | later | later | never | never | needs | later |

## 11. What we propose
**The core, as we would build it**
- *Button:* from, to, name. Copies are filled in where names and kinds match, and shown as one sentence with "change".
- *Price rule:* amount and how often (or: for each hour, day, week, month); from which record; billed until. Time zone, currency, customer and invoice are filled in and shown as one sentence.

**Each part is one entry on the rule or the button**, not a box in a form. The pattern exists: meaning of lines, words, conditions and ready stages are already set on a live button. We widen that to the price rule.

| Part | Declared on | What appears | Without it, the engine |
|---|---|---|---|
| several prices, percentages, limits | the rule | one more amount in the prices panel, one more sentence on the bill | charges the one price |
| the real time | the rule, naming the booking | the question about coming back early | charges the agreed dates |
| prices that differ | the rule | "a price for this one" in the panel | one price for all, as now |
| customer's price, price lists | the rule | those two forms in the panel | the price for everyone |
| own rhythm, ahead | the rule | fields on customer and record | the rule's own rhythm |
| ready list, prepared drafts | the button or rule | a list to place | a person opens the record |
| for each, short lines, shares | the button | its own question at the press | one record, all lines, whole |

*The first five minutes*, for "several prices": on the rule, "Add a price for another length of time" → week, 350.00, from 1 February → one sentence: "Ten days cost 600.00 now, and 530.00 from 1 February (a week and three days at 60.00). The 12 agreements that run keep what is billed. Say yes?" → done, the amount asked in the same place.

**What the engine needs**
1. *Billed until* (the cutover of ADR-0083): a first day for each record, asked when a rule first meets records that run. Nothing before it is drafted, and the page says who set it.
2. *A rule that follows a rule:* the next version of the same rule from a day on. What is billed is kept for each record and stretch of time across versions, so no day is charged twice and none is left out. The engine already does this for prices that change by date.
3. *An end:* a rule or a button ends on a day. Reading, voiding and crediting go on.
4. An optional customer link is enough for the rule; a record without a customer is then named as not billable, instead of the type being refused.
5. A currency from the record: one rule, a price in each currency.
6. Readings of a meter joined to a rule, from the readings a company already records (SERVICE-DUE-1), not a second kind.

**What the screens need**
- Customize lists what could be added as one line each; the form is drawn when opened, for one record type.
- The prices panel shows the one price; each further kind of price only when that part is on the rule.
- The proposal is kept off lists, records, sorts and reports.
- "Show prices", "Charge so far" and "Ready to bill" are parts a company places, and are left out for who may not use them.

**What one shared mechanism must be able to do.** `packet/BOOKS-PARTS-1` has a register of parts (`engine-parts.ts`): a part names its acts, lists, pages, what it needs and what stays when it is taken off. For this lane it would have to do four things more:
1. a part that sits **on one rule or one button**, not on the company: Rosa's rule without weeks, the machine rule with;
2. a part that brings **questions into a form that exists** and amounts into a panel that exists;
3. a part that must ask something **about records that are there already** before it is live;
4. a part that ends **from a day on**, not at once.

*The hardest case:* H rents pumps at 60.00 a day under one rule. On 1 March it wants a week price of 350.00, billing of the real time, and prices for each kind of pump, while 40 pumps are out, 15 of them billed to 28 February. Three parts at once, on one live rule, with every day charged exactly once.

**The moment of need, offered once**
| What a person does | Offer |
|---|---|
| makes the same invoice for the same customer a third month | "Shall it be drafted every month?" |
| types bill lines that stand on a record already | "Shall a button take them over?" |
| lowers a price on three drafts of one customer | "Shall this customer have a price of its own?" |
| bills seven days for a record at a day price, by hand for less | "Shall there be a price for a week?" |
| opens many records one after the other to bill them | "Shall one list hold what is ready?" |

**What we would widen:** the rule and the button (settings on a live one), the register of parts, the entry "billed until" from the plan's own cutover. Nothing new beside the engine; no simple and full version.

**The order**
| | Change | Takes away | Risk |
|---|---|---|---|
| 1 | Long forms open on demand; first "one invoice for many" and "move lines" | 659 of 1,668 boxes on Customize after the trade set | small: no rule or amount changes |
| 2 | Price form and prices panel ask for the core; proposal column gone | 24 boxes to about 8; 12 to 2 | small: a part already used by a live rule must stay shown |
| 3 | "Billed until" when a rule meets records that run | five months ticked by mistake | **money:** a wrong day leaves time unbilled. So the page says "not billed by this rule: 28 July to 28 December", and the day can be moved until the first bill |
| then | a rule that grows and ends | the only one-way door H cannot get around | **money:** a day charged twice or never where two versions meet; needs the full tests of coverage |

**Tests: "not added, not there"**, each on a made-up kite school with "Courses", "Places" and "Course bills".

| Part | One sentence |
|---|---|
| button | without one, the page of a course has no button and Customize one line, no form |
| short lines, for each | a plain button asks nothing about short lines or linked records |
| conditions, undo, move lines | Customize shows no form for them until its line is pressed |
| bill lines | without it no page, list or refusal of a course speaks of billing |
| words, meanings, cost, shares | a plain bill button bills whole lines, and its press names none of these |
| taken, clocked time | with lines and no stock or clock, neither word is on any page |
| collect | 12 own record types and an invoice draw no box of it |
| ready list, stage bills, credits | the list, the step and the button are in no menu, choice or right |
| price rule | with an invoice alone, "charge", "price rule" and "proposal" are nowhere |
| several prices, percentages, limits | the panel of a monthly rule has one amount and one day |
| real time, not charged, ahead, rhythm | a rule by agreed dates asks and says nothing of coming back, stopping, ahead or rhythm |
| prices that differ, customer prices | the panel offers no second kind of price |
| by use | no page names a meter |
| on each line | a course with places is billed whole, and no place has a price |
| prepared drafts | no daily run, list or choice names them |
| billed until | a rule added in month six drafts nothing of months one to five, and says so |

**Questions for the owner**
1. *A price rule meets agreements that run.* From which day does it bill, if nobody says? We recommend: from the next period on, never backwards, with the past named as "not billed by this rule".
2. *May a role that has not all rights make the monthly drafts?* We recommend yes, as a right of its own, apart from setting prices and from issuing.
3. *A price in several currencies on one rule?* The plan says one currency for each agreement and invoice. We recommend to keep that, and let the rule hold a price for each currency.
4. *A rule that ends while something is out:* charge to the last day under the old rule, or stop at the end day? We recommend to the last day, unless a person says otherwise on the record.

## 12. On their way (branches pushed since 28 December, not on main)
- **CHARGE-SPEED-1:** the same figures, faster (a record of three lines from about 1 s to a quarter). For everybody; nothing new to see.
- **CURRENCY-1:** other currencies in the books, as a part that a company adds. Its record does not speak of price rules.
- **BOOKS-PARTS-1:** the books in parts, with the register named above. As parts.
- **BULK-1:** one change to many records, said once. A button a company adds; only in the demo.
- **PAY-ONLINE-1, BILL-IN-1:** paying a paper online; a paper that arrives becomes a draft. Both as parts a company adds.

## 13. Handed over, not checked
- **BOOKING:** stops, pauses and real time are recorded there. **WORK:** what clocked time is billable. **COMPANIES:** the three currencies, tax on drafted lines. **RECORDS:** a required link on a type that exists. **OWED:** open bills at the start day. **ASSIST:** the first question names every kind of change to every company.
- **Not checked:** whether arranging a page can leave out "Generate charges"; whether the role form offers the billing rights in spite of the approval text; whether an export or import file carries the proposal column; speed beyond 25 records; narrow screens.
