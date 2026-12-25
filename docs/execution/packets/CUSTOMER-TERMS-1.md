# CUSTOMER-TERMS-1 — Days to pay that follow the order, the customer, then the company

Status: BUILDING
CI tier: pending full
Branch `packet/CUSTOMER-TERMS-1` from `packet/BATCH-272` f55ba1a51. Critical by content: money (when a bill is late). No migration, permission, role, ledger role, account or tax rule.

## Look first: what can be set up today
- **There:** a date an invoice or bill is due from (`dueDateFieldId`), which "Who owes us", the ageing, statements, the payment run, reminders and the Late page all read from the bill itself. A number that starts from the customer or a set amount ("It starts as"). A date worked out as another date plus a number of days.
- **Missing, the link:** a bill made by a button is written by the open-item core (`writeSuppliedDraft`), which neither fills starting values nor works out dates; and Issue writes number, figures and stage, never a due date. So the days reach a bill only when a person edits the draft, they are those of that moment, and never those of the order it was made from.
- **Missing besides:** "the last day of the next month" cannot be said; nothing looks at the days when one draft takes several orders.

## Design
**Words in Customize: "When it is due"**, on an invoice or bill the owner built (debit side, with a document date):
- "The company's days to pay (a number)", or "or on the last day of the next month". One of the two, always.
- "On the customer the days stand in": a whole-number field, or the field “Days to pay”, made if it is not there.
- "Also agreed on (asked before the customer)": the record types its buttons bill, and the ones it links to; each with a whole-number field or a new “Days to pay”.
- Beside each such number stands a yes/no “Due at the end of the next month”. Taking it off again: "Take it off instead"; stored dates stay.

**The one order of asking:** the date typed on the draft itself; else the order; else the customer (a bill to pay: the supplier); else the company. Empty is not zero: 0 is due the same day. A number and the yes/no together are refused by name, never one of them taken.

**Stored:** `openItems[].dueTerms` (the company's answer, the customer's two fields, each order type with how it is found and its two fields), copied onto the Issue binding only. New operation reader rung; without the block every byte is as before. The bill stores only its own due date.

**When:** at Issue, from the document date, in Issue's own transaction, into the bill's due date. The review says the date and who said it, and the date is an argument of the confirmation: changed days between reading and yes are refused, read again. After Issue the bill is not editable, so nothing moves it. No row of a customer or order is locked, so ADR-0094 point 9 is not touched.

**Which order:** the records whose claims stand on the bill's lines (`open_item_supplied_of`, `open_item_supplied_fences`), and the links the owner named. Several with one answer: that answer. With different ones: Issue refuses and names the dates; the way out is a date typed on the draft, or a draft for each.

**Several orders of one customer:** "Collect" keeps on this draft the records that agree with its first one and makes one more draft for every other answer, with the same period, name and date, and says so. A section joins the draft of its job (SECTIONS-ONE-BILL-1) only when both say the same. A date typed on the draft stands for all of it.

**Doors:** Issue by page, list step, approval, assistant (one executor); issue-and-apply of a named credit; Collect; Bill in shares. Generate, Bill and Bill time make a draft for one record and need nothing. Opening bills keep their own typed due date.

**Refused:** a credit note or money received ("has no due date of its own"); a due date something else already works out; a type without a document date; days that are no whole number from 0 to 3650.

**Left out:** interest, early-payment discount, how often is billed, credit limit, sending; days per legal company in one application (the company's answer is one for the application); an order found through a third record.
**Real sign-in:** the change kind is on the list that waits for its own review.
