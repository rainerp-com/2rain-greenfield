# Billing: what "Generate charges" and "Publish prices" can refuse

**For the owner**
1. Two acts, both live: make the bill that is due (372 refusals), and publish a price (45). Each line was opened by hand. 44 of the lines are musts and 22 set-ups; the tables below bring them down to the values behind them.
2. **Worst fault (pressed in the real program).** Prices are only ever added, never removed. With 256 price sheets for one rule billing works. With the 257th, **no charge under that rule can be made any more**, the page gives no reason, and nothing takes a sheet away. The only way out I see is a new version of the rule with its prices entered again (not tried). A price each week gets there in five years; prices for each customer count only for that customer.
3. **Second (pressed).** The tax code box on the record is empty. The review says "CAD 210.00 is drafted". The person says yes and is refused, and is sent to "where the prices are kept". The empty box is on the record itself.
4. **Third (pressed).** No price published, or another currency on the record: the review says why. A press without that review (assistant, a list of steps, the interface for other programs) says only that it did not work, when the record has a single price rule.
5. Most needs lie on another page: a price, something booked, a hand-over, the customer's rhythm, the company's calendar.
6. The start of the record is needed, yet Customize accepts an optional box for it and nothing marks it.

Marks: `RAN` (`billing/faults.proof.ts`, passes), `READ`, `NOT CHECKED`. Base f8fca1f721. `G` = `packages/postgres-provider/src/billing-generate.ts`, `Q` = `…/billing-quote.ts`, `D` = `packages/domain/src/billing/`.

## Counts, and where the acts end
| Act | All | Guard | Moment | Must | Set-up | Script overturned |
|---|---|---|---|---|---|---|
| generate | 372 | 272 | 53 | 26 | 21 | 156 of 207 it had sorted |
| publish (three buttons: for everybody; for one customer, record or list; a list for a customer) | 45 | 21 | 5 | 18 | 1 | 9 of 25 |

Generate ends in the draft and its lines (`open-item-capability-executor.ts:6538`), `platform.open_item_supply_lines` and `platform.billing_record_charge_set`. Issuing that invoice is another act. Publish ends in `platform.billing_publish`.
**Changed against `probes/acts/billing-generate.json`:** its `stop` left out every `open_item_*`, `booking_*` and `ledger_*` function; three refusals were hidden that way. Two triggers are stopped instead, with the reason. The calendar was counted as a guard there; it is a set-up.
**What the script cannot see** is in each `.json` under `unseen`: every shape checked with Zod (fault 1 sits there), the hand-over read through a register, the words `billingAnswer` puts in place of the raw ones, and what PostgreSQL refuses.

## Generate: musts on the record
"No words" = `SEMANTIC_OPERATION_EXECUTION_FAILED` at a press with one price rule; the review and a record with several rules say the sentence. All others are `SEMANTIC_OPERATION_INPUT_INVALID` with the name shown.
| Value | When | Box | What is said | Place |
|---|---|---|---|---|
| start | always | date-time of the record; **may be optional and unmarked** | `billing.startNotAgreed`: This record has no agreed start yet… | `Q:646` |
| customer, currency, quantity | always; quantity when the rule names a box for it | Customize takes only marked boxes | the record's customer, currency, dates or quantity do not fit the plan. **No words** | `Q:686` |
| currency = that of the rule (CAD, USD or EUR) | always | text of three letters | the same sentence. **No words**, RAN | `Q:686` |
| quantity above zero, at most nine decimals | the rule names a box | the same box | `billing.quantityInvalid`: …must be a number above zero… | `Q:689`, `D quote.ts:135` |
| quantity exactly one | the rule bills meter readings | the same | `billing.quantitiesDisagree`: …Use one record for each unit… | `D quote.ts:2043`, `:2260` |
| end after start | an end is given | date-time, may stay empty: it goes on | `billing.invalidServicePeriod`: The start and the end to bill do not fit together… RAN | `D arrears.ts:130` |
| end | only where a whole price is worked out beforehand (`plannedPrice`) | the same | `billing.endNotAgreed` | `Q:1693` |
| end = end of the booking | bills by hand-over, came back before it | the same, and the booking | `billing.agreedEndDiffersFromBooking` | `D service-use.ts:170` |
| start not after the hand-over | bills by hand-over, and the rule does not say what an early one means | the same | `billing.possessionBeforeStart`: …Change its start to…, then generate charges again. | `D service-use.ts:148` |
| dates in the time zone of the rule | a date box keeps its zone | zone beside the date | one of its dates was entered in another time zone than the plan. Code `BILLING_SOURCE_ZONE_MISMATCH`, **no words** at the press | `Q:665` |
| four meter boxes: opening and closing reading, each with its time | source "meter for a period" | four boxes; **may be optional** | `billing.pendingReadings`: A meter reading is missing… (which one is not told) | `G:1608` |
| those times = start and end of the period, to the minute | the same | the same | a meter reading it bills by is **missing**. Wrong: it is there, at another time. **No words** | `D quote.ts:2376` |
| readings that do not go down, differ in time, are not in the future | any meter | the reading boxes | `billing.readingsInvalid`, three sentences | `D meter-readings.ts:15-20`, `quote.ts:2380` |
| a reading at both ends of a pause | meter beside a pause | the reading boxes | `billing.pauseNeedsReadings`: …a reading is needed at 3 May, 09:00… | `G:1610`, `D quote.ts:2471` |
| tax code | the rule reads it from the record | text box, **may be optional**; capital letters, digits, `_`, `-` | `billing.lineTaxCodeMissing`, `openItem.supplyTaxCodeMissing`. RAN, only after the yes | `G:3602`, `open-item-capability-executor.ts:6051` |
| the record a line belongs to | lines billed with their record | link of the line, a must there | `ENGINE_ROLE_SOURCE_INCOMPLETE` | `engine-role-reader.ts:160` |

## Generate: set-ups on another page
| Value | When | Page, and who may | What is said | Place |
|---|---|---|---|---|
| a price for the rule | always | "Show prices" on any record of the type; right to change it and to publish | no price is published for it yet. **No words**, RAN | `Q:765` |
| one that counts on the day needed | always | the same | no published price applies on the date it needs one. **No words** | `billing-selection.ts:472` |
| only one that is closest | two lists of the same order | the same; another order of the lists | more than one published price applies to it equally. **No words** | `billing-selection.ts:473` |
| the agreed price is for what is on the record now | a price was agreed on this record | "Show prices" of this record | `billing.pricedItemMissing`: …agree the price again or take it back… | `billing-selection.ts:477` |
| something booked | the rule prices what is booked | booking of the record; who may book | `billing.pricedItemMissing`: …Book it first… | `Q:762` |
| a linked item or group that can be read | the rule prices by a link | the record | `BILLING_PRICED_ITEM_INVALID` | `0290_priced_by.sql:31` |
| a hand-over | bills by hand-over | booking of the record; who may hand over | no hand-over is recorded for this record yet… **No words** | `D service-use.ts:234` |
| one quantity in all hand-overs | the same | the booking | `billing.quantitiesDisagree` | `D service-use.ts:256` |
| one clear answer to "how often is it billed" | the rule asks it | the record, the one above it, or the customer | `billing.rhythmUnclear`: The customer says more than one thing… | `billing-rhythm.ts:63` |
| the company's calendar | **every press that drafts a line**, after the yes | Settings, an owner | `calendar.undeclared`: This company has no business calendar… | `0323_void_asks.sql:283` |
| rights to read: the record, its charges and prices, the company, the use of a booking | always; use only by hand-over | roles, an owner | not allowed | `0336:82`, `:156`, `0227:62` |

## Publish: musts
The price form on "Show prices" asks for each with a marked box and says its own sentence (`rate-prices.ts:820-946`). The bare button reads one long text from the record. There a missing sheet is `BILLING_TERMS_INVALID` and a wrong one has no words (both RAN).
| Value | When | Place |
|---|---|---|
| the price sheet itself | always | `billing-terms.ts:212` |
| each price of the rule, a number not below nothing | always; a rule that prices by a thing may leave some out, never all of a time | `D terms.ts:76-88` |
| from when; until when after that | always; the end may stay empty | `D terms.ts:60` |
| a percentage of at most 100; least amount not above the most | the rule has them | `D terms.ts:92`, `:101` |
| for whom or what, fitting the rule and the button | always | `D terms.ts:62`, `billing-terms.ts:242` |
| **set-up:** that customer, item or group exists in this company | not for everybody | `0291_prepared_bills.sql:95` |
Moment: a price on one record cannot begin inside time already billed (`BILLING_PRICE_ALREADY_BILLED`, `0291:103`).

## Choices in the code (READ, `canonical-model/src/billing.ts` and `customization/src/billing-binding.ts`)
| Choice | Answers |
|---|---|
| what tells the time (`:396`) | the agreed dates; a meter for a period; the hand-over and return of a booking |
| when it is billed (`:211`) | every so many days; each month up to a day; each so many months; at the end, or with the first bill of the time |
| sooner, once the price of the period is reached (`:209`) | no, yes |
| each part ahead or afterwards; what is given back at an early end (`:188`) | ahead, afterwards; keep, give back |
| early return; least term; hand-over before the start | to the agreed end or the return; none or a number; refuse, from the agreed start, from the hand-over |
| prices by a thing, a group, or neither; gaps from the list | as named |
| who says how often | the rule, or record, then parent, then customer |
| tax code | set text, box of the record, by the tax rules, none (issuing then stops) |
| billed stages; lines with their record; a daily run prepares drafts | each on or off |
| who presses: a person, a step of another action, a list, the daily run | a choice of the door, not of the company |
**Guards, left whole:** nothing billed twice, price of billed time kept, one draft for one customer, currency and company, rights, history. **Nothing:** the count limits (120 lines, 60 and 600 periods, about ten years).
**Wanted and missing.** Very small: one price typed on the record, without a price sheet; the start filled in as today; a single charge beside the rule. Very large: more than 256 price sheets, or closing old ones; other currencies; a yes before a price counts; one invoice for each site or order number; a least amount for an invoice.

## Who, where, and what it does
- **Generate** has its own right, made like "create" of the invoice type; a person confirms, or the daily run under a standing order. It works only in the billed stages of the record (`G:972`), never when an agreed total stands for the work (`G:1008`). It writes a **draft** invoice, its lines and what is covered. No booking in the ledger, no stock, no right is changed.
- **Publish** has one right for its three buttons, made like "change" of the record type; the form asks for both. Only a person: a run is refused (`standing.needsAPerson`). It changes what every later bill costs, and cannot be undone.

## Faults of today
1. **Dead end, RAN.** 257 sheets: `0336_booking_owner_page.sql:95` and `:182` read at most 257, `billing-evidence.ts:157` takes at most 256. Counted are those for everybody, for this customer and on their lists (READ). The same with 129 lists of one customer (`:153`, NOT CHECKED in the program). The 257 rows were copied in the store, not published one by one.
2. **Told too late and wrongly, RAN.** The empty tax code (`G:3602`) is looked at after the point where the review stops (`G:3427`); its words (`refusal-words.ts:1085`) name the wrong page. The calendar comes later still (READ).
3. **No reason given, RAN.** `named` gives words only for several rules, a run or lines (`G:3217`); a single rule passes the raw error on.
4. READ. Start, meter boxes and tax code box may be optional: Customize asks only for a date-time (`apply/billing-binding.ts:188`) or a text (`open-item.ts:2884`), while customer, currency and quantity have to be marked.
5. READ. Two meanings for one name: `billing.negativeDifference` is "it needs a credit" at `G:496` and "a meter shows less" at `refusal-words.ts:1091`. `billing.checkpointRequiresCutoverEvidence` asks to "enter that first" (`:1071`); no box for it was found.
6. RAN. Some sentences reach the person with the inner name in front: "billing.startNotAgreed: This record has…".

## Checked
- 30 of 391 different refusals drawn (seed 20261230) and sorted again before looking: **2 differ on paper** (`D terms.ts:92` and `:99`). Both are a must when publishing and a guard when generating, where the sheet was checked before; the draw showed the first act only. The same reader did both.
- Every refusal the billing tests name stands in the list or under `unseen`. One message in the engine does not, "Billing replay digest mismatch": neither act reaches it.
- Clock (`billing/clock.txt`): 14 minutes for both acts together, with the proof runs and part of the settlement notes. They were read side by side, so no figure for each.
- **Wishes for `refusals.mjs`:** Zod shapes and `JSON.parse`; errors replaced on the way out; functions kept in a register; the same place sorted for each act in a draw.
