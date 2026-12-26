# BLOCK-GAPS · Are the blocks as general as they can be?

Design note, 2026-12-23, `packet/BLOCK-GAPS-1`, cut from `packet/BATCH-258` `73b99c129`. No feature code. Every
statement names code, a test, or a small design that was applied and compiled on the three-in-one company
(`test/helpers/three-in-one-setup.ts`). Corrected after review round 1. Batch 259 joined UNIT-EXCHANGE-1, EARLY-OUT-1 and
COST-HIDDEN-1 and corrected seven answers in the matrix. It also joined HAPPENED-1: stock with automations and time with
automations now work together, and the counts below say so. Batch 261 joined FREIGHT-COST-1: freight and duty on an own
supplier bill can be added to the goods in stock. ONE-DOOR-1 and STEPS-1 turned four refusals of linked steps (approvals,
stock by lines, buttons that make or bill a record, clocked time) into pairs that work with a limit; the causes and the
order in sections 3 to 5 are as they were written. Paths: `CU/` = `packages/customization/src/`, `CM/` =
`packages/canonical-model/src/`, `CO/` = `packages/compiler/src/`, `PG/` = `packages/postgres-provider/src/`.

## 0. The answer

**No. Each block is general in what it works ON, and narrow in what it works WITH.** An owner can put almost any
block on almost any record type they built. But a block is started by its own button, tells almost nobody that
something happened, and shows its figures on its own page. So each connection was built as a private wire.

- 23 blocks, 253 pairs: **187 work together** (99 of them with a limit), **34 are refused**, **32 do nothing and
  nobody says so**, none breaks. (22 blocks and 231 pairs before SERVICE-DUE-1 brought the 23rd.)
- Yes, much less can be taught one by one. 57 of the 66 gaps have **seven** causes. The other nine wait for the
  owner (2) or are apart on purpose (7).
- The three facts that explain most of it:
  1. **An automation can only make a new record** (`PG/workflow-gateway.ts:310`). It cannot move,
     change, bill, book, take or issue, not even after a person said yes to its request.
  2. **A step on an action knew three verbs**: move the linked record, hand over, take back
     (`CM/linked-step.ts`, `linkableBooking`, `linkableMove`), and an action had at most one (STEPS-1 and STEPS-2: section 1, row 7). The test company
     has 57 owner-built engine actions (issue, take, generate, clock in, hold ...). A step can start
     two of them, Hand over and Return, and only for a unit that is not stock.
  3. **Few engines say that something happened**: booking and, since HAPPENED-1, the clock
     (`registerEngineFactProvider`), and a slip or a return as changes of stage, as issued and settled documents
     are. Signing, receiving in full and falling due are not heard.

`test/architecture/block-pairs.test.ts` keeps this list complete from now on (section 6).

## 1. The blocks

Every change kind of Customize belongs to one block (73 kinds; `changeSet` only carries others). "Any own type" = a
record type the owner built that belongs to one company.

| # | Block | Works on | Can start | Is started by |
|---|---|---|---|---|
| 1 | Records and fields | Any own type. On built-in types only five can be changed (`CM/layout.ts:16`), with fewer kinds of field | A new record starts automations | A person, a button, an automation, an import |
| 2 | Links | Any type with a list and a page. Optional once records exist | Nothing | A person |
| 3 | Lines | Any own type; no lines on lines; not on built-in types | Counting, stock, totals | A person, copying from another list |
| 4 | Stages and actions | Any own type and its lines. Invoices have the platform's five stages | Stock hold, counting, posting rule, linked step, automations | A person; a linked step; the customer's yes; an engine |
| 5 | Rules | Fields on save; an action. An action waits for a linked stage, a booking, a signature, the answers on its lines, parts taken, or stopped clocks (`CU/guard-move.ts`) | Nothing: they refuse | A save or an action |
| 6 | Approvals | An ordinary action, or edits in chosen stages. No engine action. One role approves | Nothing: they hold | A person asks |
| 7 | Linked steps | Up to ten steps per action, each along one link, on the record itself or on what it has booked, all in one company | A field, a move, Hand over, Return, a slip and taking it, a record, charges, a draft invoice and issuing it, a line, the end of a booking whose unit is lost, all that another action did taken back, the person's clock; beside it an action, a Return or an exchange can open one linked record | A person only |
| 8 | Bookings | Any type can be booked; any own type or line books, one live booking per role | One transfer of the unit in stock, two for an exchange; automations (not for an exchange) | A person; a linked step (out and back, never an exchange) |
| 9 | Stock by lines | Lines with a link to the built-in Item, a place from the built-in Location | A slip, its cost, its posting | A button; holding by an action |
| 10 | Counted and matched quantity | Lines of one type that count lines of one other type | Progress, price difference | The first action of the counting record, and straight back |
| 11 | Buttons that make or bill a record | Two own types; a built-in one if its module admits it | A draft record or draft invoice | A person's press, in chosen stages |
| 12 | Price rules | Any own type, never a line; one customer, one invoice type per record type | Draft invoice lines | A person's press |
| 13 | Money owed, held, credited | Any own type with a customer or supplier, a currency and dates | Settling, posting, change of stage | A person |
| 14 | Books and tax | Issued documents; or one posting rule per own type | Journals | Issue, or the named action |
| 15 | Costs | Any own type, never a line; needs a page. Freight and duty: an own supplier bill without sales tax | Nothing; a cost added to stock posts its journal | Postings that name the record; clocked hours; a person's press on the bill |
| 16 | Clocked time, work log | Any own type and its lines (LINE-HOST-1). No photos in the log yet | Nothing | A person |
| 17 | Documents, signatures, customer links | Any own type with a contact, never a line; one signer per slot | A signature frees an action; the customer's yes moves the record | A person; the customer |
| 18 | Automations | Any own type; due dates on a date field; conditions on the record's own stored fields | **A new record only** | A record made or moved, a booking fact, a date, a condition |
| 19 | Calculations and totals | Any type and line; one hop along links | Nothing | A save |
| 20 | Lists, boards, calendars, reports | Any type with a list; filters are a choice, a status or "mine" | An action of the same page | A person |
| 21 | Roles | Whole record types and actions | Nothing | A person assigns |
| 22 | Assistant | Drafts all kinds but six (frozen); acts with the person's own rights | Every action its person may do, after a yes | A person |
| 23 | Due again and meters | Any own type, never a line: what is due, the work that does it, the thing with the meter | Nothing; it holds back a second follow-up and a lower reading | Read when somebody looks; checked at every write of a reading |

Meters: since SERVICE-DUE-1 a meter is a block of its own (23): a number on a record is a reading of the thing it links to,
and "service every 500 hours" is a due rule on it. The billing engine can also bill meter readings (`CM/billing.ts:46`), but
from readings of its own, and the price forms do not offer it: one meter for both is not built.

## 2. The matrix

`T` together · `t` together, with a limit · `R` refused · `S` silent: accepted, does nothing, nobody says so ·
`B` breaks. The sentence and the evidence of each pair are in `test/helpers/block-pairs.ts`.

|  |1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23 |
|---|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|
| 1 Records and fields|·|t|t|t|T|T|t|t|t|t|t|t|T|T|t|t|t|t|t|T|t|T|t |
| 2 Links|t|·|t|t|t|S|t|S|t|t|T|t|t|t|T|T|t|R|t|t|S|T|t |
| 3 Lines|t|t|·|t|T|S|R|t|t|t|t|R|T|T|R|t|R|T|t|t|T|T|R |
| 4 Stages and actions|t|t|t|·|t|T|T|T|t|t|t|t|R|T|S|t|t|t|t|T|t|T|T |
| 5 Rules|T|t|T|t|·|T|T|t|t|t|S|S|R|T|S|t|t|T|t|T|T|T|R |
| 6 Approvals|T|S|S|T|T|·|t|R|t|t|R|T|R|T|S|t|t|t|T|t|t|T|T |
| 7 Linked steps|t|t|R|T|T|t|·|t|t|R|t|R|t|R|T|t|R|T|t|T|T|R|t |
| 8 Bookings|t|S|t|T|t|R|t|·|t|R|S|t|T|T|R|S|S|t|S|T|T|T|t |
| 9 Stock by lines|t|t|t|t|t|t|t|t|·|t|t|S|T|t|t|T|R|t|T|T|t|t|S |
| 10 Counted and matched quantity|t|t|t|t|t|t|R|R|t|·|S|S|T|T|T|R|S|R|S|t|T|T|S |
| 11 Buttons that make or bill a record|t|T|t|t|S|R|t|S|t|S|·|t|T|T|T|T|T|R|T|T|T|T|T |
| 12 Price rules|t|t|R|t|S|T|R|t|S|S|t|·|t|T|T|t|t|R|S|T|T|T|S |
| 13 Money owed, held and credited|T|t|T|R|R|R|t|T|T|T|T|t|·|T|T|T|t|t|R|T|T|t|S |
| 14 Books and tax|T|t|T|T|T|T|R|T|t|T|T|T|T|·|t|S|R|R|t|T|T|T|S |
| 15 Costs|t|T|R|S|S|S|T|R|t|T|T|T|T|t|·|T|S|S|S|t|t|T|S |
| 16 Clocked time and work log|t|T|t|t|t|t|t|S|T|R|T|t|T|S|T|·|S|t|t|S|T|R|S |
| 17 Documents, signatures and customer links|t|t|R|t|t|t|R|S|R|S|T|t|t|R|S|S|·|R|R|R|T|t|R |
| 18 Automations, due dates and conditions|t|R|T|t|T|t|T|t|t|R|R|R|t|R|S|t|R|·|t|R|T|T|t |
| 19 Calculations and totals|t|t|t|t|t|T|t|S|T|S|T|S|R|t|S|t|R|t|·|t|T|T|R |
| 20 Lists, boards, calendars and reports|T|t|t|T|T|t|T|T|T|t|T|T|T|T|t|S|R|R|t|·|T|T|t |
| 21 Roles|t|S|T|t|T|t|T|T|t|T|T|T|T|T|t|T|T|T|T|T|·|T|T |
| 22 Assistant|T|T|T|T|T|T|R|T|t|T|T|T|t|T|T|R|t|T|T|T|T|·|t |
| 23 Due again and meters|t|t|R|T|R|T|t|t|S|S|T|S|S|S|S|S|R|t|R|t|T|t|· |

The most connected blocks are Records, Roles and the Assistant. The least connected are
Documents, signatures and customer links (12), Due again and meters (11), Counted and matched quantity (9), Costs (9), Bookings (8) gaps.
Linked steps had 7 and have 6 (STEPS-2: an action issues the invoice it bills). Since LEDGER-ENTRIES-1 one action also
takes parts at cost and issues the invoice where the stock is in the books; with a credit or a supplier's document it cannot (ADR-0093).

**None breaks any more.** Linked steps + Bookings did: of two jobs that took the same unit out of service, the first to
finish freed it for both. Since BOOKING-EDGES-1 who has a unit is stored, and it is free when both let it go
(`test/postgres/three-in-one-one-unit.test.ts`). The same packet lets an action wait for, or warn of, a booking.

**What compiling the "together" pairs showed** (review round 1; none was in the first version):
- **A total could disappear from reach** once a type had a price rule, moved a unit's stock or was a receipt. TOTALS-KEPT-1
  cured it: each of these engines now says what it writes (`CM/capability-inserts.ts`). It still holds for invoices, slips,
  the stock books and the supplied orders, for types that link to one, and for a total by a stage that a posting moves.
- **A total is seen on its record's page and in the list** (TOTALS-SHOWN-1): no filter, sorting, card, document or automation has it.
- **A type that counts lines, or whose lines are counted, is closed to other engines**: no booking, clock or work log.
  Where a price rule exists too, the owner reads `BILLING_DRAFT_TARGET_INVALID`, which blames the wrong block.
- **An approval on a type that takes stock** was refused as `lineStock.approval`, a code without a sentence, until the owner
  had said in which stages Take works; the form now says that in words (TOTALS-KEPT-1).
- **A rule on an action can already read a count of the records that link here** (typed change only, by their fields, not
  their stage). FACTS-1 should start from that, not build it again.

**The silent ones that can cost money today**, worst first:
1. People can still clock in on a closed or cancelled record. Only an archived record refuses
   (`db/migrations/0133_time_entries.sql:289`). Closing one while a clock runs is refused (HAS-NOW-1).
2. "Bill lines" bills a line once and whole, whatever left stock. BILL-TAKEN-1 closes it for slips ("Bill what was taken"), and RETURN-CREDIT-1 drafts the credit for billed goods that came back.
3. A record's link to a unit and the unit it booked are never compared.
4. A booked technician who never clocks in, or clocks twice the booked hours, is seen by nobody.

### Where a block asks for something narrower than it needs

| What it asks for | Where | What it needs |
|---|---|---|
| **A built-in type**: the Item and the Location of the platform | `CU/line-stock-draft.ts:291` | Any type declared as "what is stocked" and "where it lies" |
| One supplied catalog for price lists | `CU/apply/priced-record.ts:87` | Any dated price table (rate tables already allow it) |
| Five built-in types may be changed; the rest are closed | `CM/layout.ts:16` | A property of the type, not a list of names |
| Three machines "moved by the kernel", by name | `CO/workflows.ts:193` | The fact that an engine moves them |
| **Unknown means everything**: an engine without a statement of what it writes blocks totals on its type and on all that link to it | `CM/capability-inserts.ts` | Each engine states what it inserts and moves, as buttons and bookings do |
| **A posting seat**: an engine may act on a counting type only if it posts | `CM/progress.ts`, "requires a posting seat" | A statement that the engine changes no counted line |
| **One link**: the form lets a rule wait for one linked record, never for "every record that links here" | `CU/guard-move.ts:37` | All, any or none of the records along a link |
| One step per action | `CM/linked-step.ts:105` | A short list of steps, all or nothing |
| One customer per record type for every price rule | `CU/apply/billing-binding.ts:301` | A customer per rule (two payers) |
| **One role** approves; no person, no link, no amount | `CU/apply/approval.ts:80` | A role, or the person a link names, above an amount |
| One role per unit moves its stock, and not in a set | `CU/booking-slot-stock.ts:193` | Every role that hands it over |
| **One stage**: counting works only from the first stage and straight back | `CU/apply/progress.ts:66` | Any two stages |
| **Record, not line**: price, cost, time, signature, approval form | section 3, cause 7 | The line, with its record's company |
| One line table of a type holds stock | `CM/line-stock.ts:1050` | Each table on its own |
| **One unit of measure** when one record makes another from a built-in source | `CM/document-generation.ts`, "counted in different units" | The unit conversion the receipts already use |
| **Guess from a name**: the lifecycle's field, the type's own query and the lines are found by how their ID is spelled | `CU/guard-move.ts:108`, `CU/time-clock.ts:213` | The stored reference |
| Guess: a type with a clock has two "update" rights, so a booking role on it asks which one is meant | `CU/booking-slot.ts:500` (seen on Jobs) | The type's own edit right |
| Guess: "is it billed already?" searches a whole declaration for the type's IDs | `CU/record-additions.ts:227` | A stored "is billed by" |
| Guess (not merged): which record holds a unit, worked out from the shape of its stages | review 4 of BOOKING-EDGES-1 | A stored hold (cause 3) |

Asking whether a move *reads* like a cancellation (`CU/move-kind.ts:98`) is a good guess: it only suggests, and the owner's
answer is stored.

## 3. The causes

Each gap names exactly one cause in `CAUSES` (same file); the test holds the two lists equal.

| Cause | Gaps | General change | Replaces, and what could be deleted | Cost | Risk |
|---|---|---|---|---|---|
| **1. Several doors move a record.** A linked move already runs rules, approval (and uses it up), stock hold, calculation, totals and booking release, through the same function as a press (`#runLinkedMove`). It lacks three things: the posting rule, counting, steps of its own. ONE-DOOR-1 built the one function and lifted the first refusal: an action that needs an approval may do a step. Engines run approval and bookings only. The customer's yes is its own SQL and runs none | 6, and half of paper + automations | **One door**: one function for what follows a move (totals, posting rule, counting, steps), called by the press and the linked move. It extends what exists: the one check before every stage change, `PG/record-state-move.ts`, and its census, `test/architecture/record-state-writers.test.ts` | One refusal at a time: approval + step is done (`CM/linked-step.ts`), then counting, then books. The customer's yes last, after a design read of its own. The live bodies are `contact_decide` in **0203** and `contact_decision_edge` in **0205**; 0127 is history, and starting from it would undo two fixes | Medium | High: it is the kernel's edge. The compile refusal and the run-time refusal are two locks: lift both in one commit or neither. M9 and an engine's edge with a step stay refused |
| **2. A step starts from its own button only** | 11 | **One catalogue of steps.** Each engine action declares once: the record it acts on, what is reviewed before the yes, its right, its refusals. An action then starts a list of steps, on its own record or a linked one, all or nothing. An automation prepares one and a person confirms it | `linkableBooking`, `linkableMove` and the runner's two branches (`PG/linked-step-runner.ts`, 1,070 lines); most "coming soon" sentences; the special case "this move also hands over" in the assistant | Large | High for money: a step that posts needs the same reviewed figures as its button. Start with steps that make drafts |
| **3. Nobody records who has a thing now.** Bookings, reservations, stages of a unit, open clocks and held money each keep their own. HAS-NOW-1 built it for steps, bookings and clocks: one reader, and one question before a record finishes | 3 | **One shared record**: this record has this thing, from, until, by which step. Taking writes it, giving back ends it, the thing is free when nobody has it | The rule that guesses a hold from stages (never merged, four review rounds); separate checks before Close for bookings and held money | Medium | Medium: locks. The booking and stock engines stay the judges of time and quantity; the record points to them |
| **4. Quantity has several meanings.** Counting (`0114`), supplied invoice lines (`0082`), closed quantity of a slip (`0231`), credit lines (`0241`), and received and shipped on built-in orders | 7 | **One account of quantity per line**: asked, booked, taken, billed, credited, returned, each with its source and its unit. "Still to bill" is a subtraction, not a table | `PG/line-stock-owed.ts`, `PG/progress-remaining.ts`, `PG/docgen-invoiced-guard.ts`, `PG/received-quantity-projection.ts` (about 1,000 lines) become readers of it; "bill it one way" becomes "never more than taken" | Large | High: double billing. Write beside the old figures and compare before switching |
| **5. A figure is read on its own page only** | 21 | **One list of facts about a record** that rules, approvals, formulas, papers, filters and conditions may all name: quantity open, booked from and to, hours, cost, signed, billed, held | Kinds of requirement added one at a time to `guardMove` (GREEN-TAG-1 has five: that list is the start of this one); the four readers' private lists of what they can read | Medium | Medium: a hidden figure must stay hidden in a rule's words and on paper. Facts carry their read right |
| **6. Nobody hears that something happened** | 4, after HAPPENED-1 | **Every engine says it**, in its own transaction, as booking does today: taken, received in full, clocked in and out, signed, issued, fallen due, below the wanted stock; for a record or a line | The receipt-only trigger; the note "a payment is unsupported" given to the assistant | Small per engine: the port exists (`CM/engine-facts.ts`) | Low while automations only make records; with cause 2, loops need the limit that exists for starts |
| **7. A record can, its line cannot** | 6, after LINE-HOST-1 | **A line is a record with a parent**: what a block needs from its host (company, page, edit right) is asked of the line and answered by its record | The separate `isLine` refusals of each block; the second approval path for "changes of lines" | Medium | Medium: the lock order of ADR-0094 point 9 must hold for every new writer: an existing line first, then its header |
| Who: a right is for a role | 2 | The person a record names may approve; "my records only" as a right | - | - | **Owner decides**: access |
| On purpose | 7 | None (section 7) | - | - | - |

**Correction to cause 4 (QUANTITY-1).** The account exists (`CM/line-account.ts`, `PG/line-account-read.ts`) and the
order's page reads it. The four files named above are not four counts: `line-stock-owed.ts` already asks Take's own rule,
`docgen-invoiced-guard.ts` answers yes or no, `received-quantity-projection.ts` is the independent check of the built-in
receipts, and `progress-remaining.ts` calls the database's count of matched lines, a source the account does not read yet.
So no pair of cause 4 is closed by the account alone: each needs a connection that reads it.

Three things follow from the numbers.
- **Causes 1, 2 and 6 are one wire seen from three sides** (21 gaps): something happens, a door runs it, a step
  starts. The single way asked for in the brief is: an engine says it (6), the owner hangs steps on it (2), every step
  goes through one door (1). Cause 2 alone would add new private wires, because each engine would need its own door.
- **Cause 5 closes the most gaps (21) and is the least dangerous**: it only reads.
- Causes 3 and 4 are the "shared record" and the "one meaning of quantity" of the brief. They close 10 gaps, and they
  are where wrong money and double use come from.

### Built-in screens (cause d of the brief)

Tried on the built-in Sales order (approval and automation: Purchase order):

| Tried | Answer |
|---|---|
| Add a field; put an approval on an action; a button that makes one | Works |
| Own stages, own line table, clocked time, work log, booking a unit, a rule on an action | Refused, each in words |
| An automation when it changes stage | Not offered; only when it is made |
| A linked step from or to it | Not offered: only types the owner built |
| Any change to the built-in Invoice, Bill, Receipt or Payment | Refused: "There is no record type" |

They are not blocks with a nicer page; they are a second system. Their definitions are about 8,600 lines
(`packages/domain/src/sales` and `purchasing`), and the engines behind them (fulfilment, receiving, payables,
receivables, settlement) 9,400 lines in `PG/`. Meanwhile purchase, sale, repair and rental each run from
start to end on types built by clicking (`owner-clicks-*`, `three-in-one-*`).

Moving them: ship the built-in orders as a starter design made of blocks (a starter exists,
`packages/domain/src/starters/distribution.ts`), fill what only they have, then retire the old screens. What only they
have today: customer credit limit and hold at confirm, reservation by order line, a list of what is
owed per order, counter sale, change of an approved order. Before the first tenant no records need to be carried over
(ADR-0066); afterwards they do, so it is far cheaper before.

## 4. A business we never built for: appliance repair with house calls

Read against the code; not built or run.

| # | Daily step | Today | Blocks | Missing |
|---|---|---|---|---|
| 1 | A customer calls; write down the washer, its serial number, the address, the fault | **Yes** | Records, links, address | - |
| 2 | Find a technician who knows washers and is free Tuesday 10 to 12; put the visit on the calendar and the map | **Yes** | Bookings with eligibility, calendar with a row per person, map | - |
| 3 | Is it under warranty? Then the maker pays the parts and the customer the call | **Half** | A calculated yes/no from the purchase date | Two payers on one job: one customer per record (cause 4 and one line, one payer) |
| 4 | The technician sees today's visits, in order, on the phone; "On my way"; arrives | **Half** | List "mine", stages, clock | "Mine" follows a link, not the booking (cause 3). Arriving does not start the clock (cause 2) |
| 5 | Find the fault; write it down with two photos | **Half** | Work log; a files field for photos | Photos in the log itself |
| 6 | Quote at the door; the customer says yes on the phone's screen; the job goes on | **Half** | Lines, a paper, the customer link "Approve" | The yes moves only a type without stock hold, approval or step (cause 1), so quote and job are two records and a person starts the second |
| 7 | Take the pump from the van, or order it; when it arrives, plan the second visit | **Half** | The van as a location, Take, a button that makes an order; an order made for the job, whose parts are held when they arrive (PART-FOR-JOB-1) | "The part has arrived" is heard by nobody (cause 6) and starts nothing |
| 8 | Close the job only when every visit is finished and nobody is clocked in | **No** | A rule on one linked record | All records that link here, by stage, in a form; the clock as a fact (cause 5). A typed change can count visits by a yes/no field "Finished" |
| 9 | Call-out fee, 45 minutes, one pump, on one bill, signed and paid by card at the door | **Half** | Lines and hours go onto one draft; signature; payment | The bill is not "what was taken" (cause 4). The card works only with the platform's declared receipt, and three presses are three pages (cause 2) |
| 10 | In the evening: unused parts back, hours, what the day earned; call the customer in two days | **Yes** | Put back, time totals, profit per record, an automation that makes a follow-up record on a date | A list of the day's clock entries (cause 5) |

**3 yes, 6 half, 1 no.** Nothing in the list needs a word about appliances. Every miss is one of the seven causes,
except photos in the log (a listed follow-up of its own block) and two payers.

## 5. The order

Gaps closed counts the pairs of section 3; "halves" are the steps of section 4 it finishes or helps.

| # | Packet | What an owner gets | Gaps | Halves | Cost |
|---|---|---|---|---|---|
| 1 | **ONE-DOOR-1** (cause 1) | A linked step and a press run the same approval, counting and postings; the customer's yes last | 7 | 6 | Medium |
| 1, beside | **FACTS-1** (cause 5), cut from GREEN-TAG-1, not from BATCH-258 | "Only when ...", formulas, papers and filters can use what any block knows, about one record or all that link here | 15 | 8, 10 | Medium |
| 1, beside | **HAPPENED-1** (cause 6), joined in batch 259 for the slip, the return and the clock. First slice without SQL: tell the trigger check about the slip's Ready, so "taken" and "returned" are heard | Taken, arrived in full, clocked: each can start an automation | 6 | 7 | Small |
| 2 | **HAS-NOW-1** (cause 3) | One place that says who has what now; nothing is freed while somebody has it. Extends the stored hold of BOOKING-EDGES-1, copies no booking or clock into it | 4 | 4 | Medium |
| 3 | **STEPS-1** (cause 2, drafts) | An action or an automation starts any step that makes a draft: slip, order, bill, booking hold, clock; several per action | 13, with 4 | 4, 7, 9 | Large |
| 4 | **STEPS-2** (cause 2, money and stock) | The same for steps that post or issue, with the figures read before the yes, and an approval on them | (part of 3) | 9 | Medium |
| 5 | **QUANTITY-1** (cause 4) | One count of asked, taken, billed, credited, returned per line; replaces the private counts after a run side by side | 6 | 3, 9 | Large |
| 6 | **LINES-AND-BUILT-IN-1** (cause 7) | A line can do what its record can; then the built-in orders as a starter made of blocks | 6 | 9 | Large |

Why this order: the first three share no source file. ONE-DOOR-1 comes first because STEPS needs it. FACTS-1 is the best
value and only reads. HAPPENED-1 does not wait for STEPS-1: "parts were taken, so make the follow-up record" is useful
today. Signatures stay out of it: the person behind that event would be the customer. HAS-NOW-1 widens what BOOKING-EDGES-1 stores.
QUANTITY-1 is after BILL-TAKEN-1 is joined: its "never billed beyond what is out" is the first half. All eight close 60
gaps; the first three close 30. (Counted before SERVICE-DUE-1 and ONE-DOOR-1 joined: it closed its first, approvals + linked steps.)

Small and outside the order: billing passes on the reason another block gave; the engines still marked `unknown` in
`CM/capability-inserts.ts` state what they write.

**Reserved for the owner, not in the list:** the person a record names as approver, and "only my own records" as a
right (both change who may see or do what); on whose authority a customer's yes may hold stock, post or start anything; which
right means "may see costs"; labour cost in the books; which account and tax a new step may use.

## 6. The test

`test/architecture/block-pairs.test.ts` (data in `test/helpers/block-pairs.ts`) runs in about a second and fails when:
- a change kind of Customize, or an engine of `engines.manifest.json`, belongs to no block;
- a block has no answer for some other block (a new block owes 23 answers);
- the code or test an answer names is gone, so the pair must be answered again;
- a pair that is not together names no cause;
- a **choice inside a connecting kind** names no pair: what an action waits for, carries or checks, what a linked step
  does, what starts an automation, which engine says that something happened, what a button makes, what a total reads.
  A choice may not name a pair that is still called silent.

So a widened kind asks for its answers again: GREEN-TAG-1 had to answer for `partsTaken`,
`clocksStopped` and `linesIn`, and BOOKING-EDGES-1 for the new outcomes of a step.

What it cannot do: it does not prove an answer is true, only that somebody gave one and that what it points to still
stands. A new optional member inside an existing choice (a "bill" that also counts what was taken) is not seen; the
reviewer asks.

## 7. What must always be taught once, and why

- **How each engine judges its own thing**: when two bookings collide, what stock may not go below, which journal
  balances, when a period is due. That is the block itself; no general wire can know it.
- **What a person must read before the yes**, for each step that posts or issues. A general step can carry it, never
  invent it.
- **What each step does backwards.** Undo of a hand-over, a bill and a posting are three different things.
- **The words.** "Cannot close: Loader 1 is still out" is better than any general sentence.
- **The amount owed is written by its engine and never by a formula**, and an invoice's stages belong to the platform:
  otherwise the books and the page could disagree.
- **A late cost may land on a closed record**: a supplier's bill arrives after the job is done. It should be said, not
  refused.
- **Nothing posts without a person** stays, whatever starts it: a general step prepares, a person confirms.
- **Accounts, tax, currency and rights** stay choices of the owner.

## 8. How to brief a new block

One page. A brief that leaves a question open is not ready; "not in this slice" with a sentence for the owner is an answer.

1. **What is it, in the owner's words?** One sentence without a business in it. Which existing block is it nearest to, and
   why is it not a new choice inside that one?
2. **What does it work on?** Any own type, a line, a built-in type? For each "no": which stored fact is missing? Never a
   list of names, never a guess from an ID or from the shape of a design.
3. **What starts it?** Its button, an action, a linked step, an automation, the customer. Whose rights count, in which
   company? Which of these are refused, with which sentence?
4. **What does it change?** If it changes a stage, it goes through `PG/record-state-move.ts` and joins the census. If it
   makes or changes records, it says so in `CM/capability-inserts.ts`; "unknown" takes totals away from its type and from
   every type that links to it. May it act on a type that counts lines (`CM/progress.ts`)?
5. **What does it say has happened?** Which facts, written in the same transaction with the invocation, for whom. A value a
   timer enters starts nothing.
6. **What can others ask it?** The facts a rule, list, paper or formula may read, the right each needs, and the sentence
   for a person without that right. A refusal still tells one bit.
7. **What does it hold?** A thing, a quantity, money: where is it stored, who lets go, and can every record always finish?
   A quantity uses the count that exists; it does not start another.
8. **What is read before the yes?** The figures and the sentence, and what the approver reads. Not known is said, never
   shown as 0.
9. **How is it undone?** Cancel, archive, void, take the setting off, roll the design back and come forward again.
10. **In which order may the owner add things?** Both orders, before and after records exist. A design refused later is
    refused in words, by the block that objects, naming the way out.
11. **Who locks what, in which order?** An existing line first, then its header (ADR-0094 point 9). Two people at once, tested with two connections.
12. **Can the assistant draft it** as the form does, and does it ask before it acts?
13. **Its row in the matrix**: 23 answers, each compiled or tested, not remembered; its choices in `CHOICES`; and three of
    the pairs run on the three-in-one company, because a pair that works alone can fail beside a third block.
14. **What stays the owner's decision?** Accounts, tax, currency, access.
