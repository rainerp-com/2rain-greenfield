# The button that makes records and papers: what its six actions can refuse (LIST-FLOW-1)
**For the owner**
1. One press makes a record, bills, collects on one invoice, credits, takes a press back, or moves lines. A person always stands in front of it. But most values come from **another record**, where nothing says that a bill will need them.
2. **Worst, tried in the real program, and it costs money:** work that is approved but has no day written on it is left out of the invoice when you press "Collect", and nobody is told. With only such work it says "Nothing new to collect for this customer and period".
3. **Also tried:** you may make a button that copies a box that can stay empty into a box that must be filled. Customize takes it. With the box empty the press is refused, "A field that has to be filled is empty", and does not say which, nor that it stands on the record you came from.
4. Bills are better: they name the line and what it lacks. They do not say which of "customer or currency" is missing, nor in which table a rate is missing.
5. A customer whose companies each have a calendar, but none for all together, cannot bill where the button words the lines: only to write the day into the draft's name. Read, not tried.
6. The great number of refusals is mostly not for people: 287 of 535 say that the stored design lacks a table or a column, which never happens in a live one.

Marks: `RAN` (`probes/flow-collect.proof.ts`, `probes/flow-docgen.proof.ts`), `READ`, `NOT CHECKED`. Each refusal with line and note: `docgen/*.tsv`; each opened once: `docgen/opened.txt`; made with `flow-list.mjs`. The 287 were opened at the few helpers that say them, and each place that calls one was read by its expression. Base f8fca1f721.

## The acts
Whoever presses holds the right of that button (`docgen-capability-executor.ts:440` asks it in the record's own company) and may read the record. Which stage: the button says it.
| Act | Refusals (unseen by the script) | must / set-up / moment / guard | Rights asked inside | What it does | Ends in, and what is handed over |
|---|---|---|---|---|---|
| create | 106 (9) | 12 / 3 / 21 / 70 | to make the new type, when it is one of the program's own (1234); for many, the linked record's own button | a record; no money | **the create of the target** (`:1305`): company, copied values that are not empty, links, lines |
| bill (lines, goods taken, time) | 267 (40) | 40 / 3 / 30 / 194 | to read stock slips, clocked time | a draft invoice | **the writer of draft papers** (`docgen-bill.ts:2759`, `docgen-time.ts:1305`): customer, currency; each line's amount, what is sold, tax code, day, words, copies |
| credit (came back, unused, corrected) | 67 (13) | 4 / 2 / 19 / 42 | to read the invoice, its lines, their amounts | draft credit notes | **the create of the credit note** (`docgen-credit.ts:494`): name, currency, day, customer, invoice, lines. Time is priced by **billing** first |
| take back | 36 (9) | 5 / 2 / 10 / 19 | to press each action that calls a record off | calls off what one press made | **those actions**, in one go (`press-taken-back.ts:815`): record and revision |
| move lines | 49 (20) | 10 / 0 / 13 / 26 | to edit the lines, to make the new record | lines, their hours and held stock go along | **the edit of each line**, and **the create** of a new record (`lines-moved.ts:1654`) |
| collect | 121 (20) | 28 / 0 / 15 / 78 | none more | lines on this draft invoice | **the writer of draft papers** (`docgen-collect.ts:1359`), as bill |

## Musts and set-ups
"Not marked": the box may stay empty and its form says nothing of this button.
| Value | When | Who gives it | What a person reads |
|---|---|---|---|
| what the owner asks of the record (`gateWhen`) | all | boxes and links of the record; not marked | the owner's own sentence |
| every must of the new record | create | copied from a box here, not marked | `MODULE_REQUIRED_FIELD_MISSING`, for a link `MODULE_REQUIRED_RELATION_MISSING`: names nothing |
| what checks, `requiredWhen` and "one of a kind" ask of it | create | the same | the target's own words |
| item, and unit equal to the item's own | create with lines | on the line; the unit on the **item** | names line and both units |
| all the one new line is made from | create, one line | the record; the unit on the **item** | "leaves something empty": does not say what |
| more needed than there is | create, what is short | two boxes of the line | "no line of this record is short" |
| *set-up:* right to make the new type | create, program's own type | staff page, the owner | "you need permission to create this record" |
| *set-up:* calendar, a zone the server knows | create that stamps a moment | page "Calendar" | none of its own |
| customer, currency | bill, time | the record; not marked | "has no customer or currency to bill" |
| amount, or price, a number of 0 or more, equal to what the invoice works out | bill | the line; not marked | names the line |
| what is sold (role) | bill, where read from the line | a choice on the line; not marked | "has no choice for its posting role" |
| tax code, in the right form | bill, time, collect, where taxed | line or record; not marked | "has no tax code"; whether the code is known is asked at **Issue** |
| day earned | bill, where read from a box | line or record; not marked | "has no date it was earned" |
| musts and words of the invoice line | bill, collect | copied from the line; a name the person may read | names the box |
| no discount | bill, on a taxed invoice | **refused when given** | says why |
| one agreed total, with its amount | bill | mark and amount on the lines | names both |
| percent: above what is billed, at most 100, 4 decimals; deposit from 0 to the amount | bill in shares | a box of the button; the deposit on the line | says each |
| item of a line written in words; a line from stock; the unit that was taken | bill | the line | a note beside the bill |
| days to pay OR end of next month, a number in the limit, the same on all | bill, collect | on the **customer**; two boxes, neither speaks of the other | says it, and the way out |
| a rate for the person or their work: one row, 0 or more | bill time | **table of rates**, or the customer | names the person, not the table |
| customer, currency, first and last day in order | collect | four boxes of the invoice; not marked | "first" says so |
| **day, customer, currency** of each record collected | collect | the **other record**; not marked | **nothing: it is left out** |
| quantity, price, value the rate goes by, a rate that covers it, one alone, with price and start | collect | the **other record**; the **table of rates** | names the record, not the table |
| due date on this draft | collect, days to pay differ | a box of the invoice | says so |
| *set-up:* a calendar for all companies of the customer | bill, where lines get words | **no page asks for it in this case** | `INVENTORY_TENANT_CALENDAR_UNDECLARED` |
| *set-up:* calendar of the company | credit | page "Calendar" | "Company calendar unavailable", a bare error |
| *set-up:* rules of the time clock | bill time | Customize | `timeClock.rulesUndeclared`, a bare error |
| *set-up:* right to stock slips; to invoices and amounts | bill what was taken; credit | staff page | says so |
| why it is undone | take back | marked box | "Say why it is undone." |
| *set-up:* an action that calls each record off from the stage it is in, asking for nothing | take back | Customize checks the first stage alone | "no action calls ... off from the stage it is in" |
| lines, and where to | move | ticks and a choice on the page | "Tick the lines and choose where they go." |
| a record of the same customer, currency and what must be alike | move | the choice offers only those | says what must be alike |
| name of the new record | move to a new one | box on the page | "give the new one a name" |
| record, revision, digest | all | the page | "Something changed ..." |

## Choices
**In the code, all chosen in Customize:** what the button makes; once or each time (`:629`); one for the record, each line or each linked record; lines copied, only what is short, or one line of its own; stages, and what is asked of the record; bill whole lines, shares, or what was taken; role, tax code, day and currency fixed or read from a box; marks and agreed total; what came in higher; words of a line; time by entry, person or rate, rounded, approved only; rate fixed, on a record, or from a table; credit goods, unused or corrected time; which action leads back; what goes along with a line. **Guards:** once only, the amount as approved, the same customer and currency for the rest of a line, one company. **Nothing:** caps of 100 lines, 200 records and so on; nobody can set them.
**Not there:** *very small:* "take today when the day is empty"; a price typed at the press; a button that shows before the press what is missing. *Very large:* one invoice for many jobs by the customer's own rule; more than 100 lines; a part of the lines ticked at the press; bills made by the clock; a list of all that is approved and on no bill.

## Faults of today
| | Fault, and one example | Where | |
|---|---|---|---|
| F16 | **Silent, money.** Two hours approved for CAD 80, day left empty: on no invoice, no note. Alone: "Nothing new to collect". The same for an empty customer or currency (READ) | `docgen-collect.ts:657` | RAN |
| F11 | **Unmarked must on another record.** "Make lantern" copies the wick of a shelf; the wick may be empty there and is a must here. Customize looks only whether something is copied | `document-generation.ts:617`, `docgen-capability-executor.ts:1036` | RAN |
| F12 | "leaves something empty that the new line is made from" does not say what; when it is the unit, it stands on the item and not on "this record" | `docgen-capability-executor.ts:819, 1002` | READ |
| F13 | The day in a draft's name asks the calendar of the whole customer and not the company's: without it the whole bill is refused. A credit without a calendar ends in a bare error | `supplied-line-words.ts:597`, `0073:196`, `open-item-detail.ts:32` | READ |
| F14 | "no customer or currency" is one sentence for two boxes | `docgen-bill.ts:2145`, `docgen-time.ts:489` | READ |
| F15 | A missing rate names person or record, not the table to fill in, nor who may | `docgen-time.ts:980`, `docgen-collect.ts:834` | READ |
| F18 | An archived record, or a revision that is not a whole number, reads "Raise requires a declared generation and its exact record" | `docgen-capability-executor.ts:132, 440` | READ |

**Wishes for `refusals.mjs`:** count a helper that says "the design lacks this" once and not at each call; follow `refused` handed over as a function (it missed the right to read slips); see `refusals.push(...)`, `{ refusal }`, `{ problem }` and `none(...)`: the sentences that matter most to a person stand there. A `WHERE` that leaves a row out it can never see: for each list a button reads, ask by hand which empty box takes a row off it.
**Seeing that it is right:** 30 drawn with seed 20261230: 0 sorted otherwise, but most were stored design, so 30 more without those (seed 7): 1 otherwise (`docgen-time.ts:1222`, kept as must, in doubt). The sentences in the tests of this engine: 9 refusals were missing and are in now, the right to read stock slips among them. Left out on purpose: editing or issuing a paper that such a button made (`docgen-invoiced-guard.ts`, `return-credit-plan.ts:1702`), which are acts of the edit and of Issue.
