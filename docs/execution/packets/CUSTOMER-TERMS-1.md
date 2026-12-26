# CUSTOMER-TERMS-1 — Days to pay that follow the order, the customer, then the company

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/CUSTOMER-TERMS-1` from `packet/BATCH-272` f55ba1a51. Critical by content: money (when a bill is late). No migration, permission, role, ledger role, account or tax rule. Operation reader 237 (235 in the lane). Review: ACCEPT at 0013535c8; joined in BATCH-274.

## Look first: what could be set up before
- **There:** a date an invoice or bill is due from (`dueDateFieldId`), which "Who owes us", the ageing, statements, the payment run, reminders and the Late page read from the bill itself (the cash flow statement is made from the books and uses none). A number that starts from the customer ("It starts as"), and a date worked out from another one.
- **Missing, the link:** neither reached a bill. "It starts as" is refused on an invoice made from what is billed (the first "today" test); a button's draft is a plain insert that fills in nothing; Issue wrote number, figures and stage, never a due date.
- **Missing besides:** "the last day of the next month" could not be said; nobody looked at the days when one draft takes several orders.
- The ready-made customer has a list "Payment terms" (Net 30 by default). It serves the ready-made orders only and is not read here; the approver and the review say so.

## What a person gets
**Customize, "When it is due"**, on an invoice or bill the owner built: the company's days, or the last day of the next month; the field on the customer (or supplier) the days stand in; and the records that are asked before him: what the bill is made from, what that belongs to by one link (the order of a delivery, the job of a section), or what the bill links to. Fields that are not there are made: “Days to pay”, “Due at the end of the next month”, “Due date”. The approver reads the whole order of asking.

**One order of asking:** the date typed on the draft; else the billed record; else the one it belongs to; else what the bill links to; else the customer; else the company. Empty is no answer, 0 is the same day, both filled in is refused by name.

**At Issue** the date is worked out from the document date, said in the review with who said it, bound by the yes, and stored. Days changed between reading and yes: refused, read again. Issued, it never moves. A list of steps and its approver read the same date, whether it has passed, and "What changed: the due date".

**Several orders on one draft:** Collect keeps here what agrees with the first line and makes one more draft for each other answer, with everything typed on this one but its due date; pressed again it joins the draft that fits. A section joins its job's draft only when both say the same. A draft whose records differ is not issued: a draft for each, or one date typed on it.

## Figures the tests hold (document date 3 June 2026)
| Who says it | Due |
| --- | --- |
| nobody: the company, 30 days | 3 July |
| Mills, 14 days; changed to 60 on 10 June | 17 June, and it stays |
| order 77 of Mills, 45 days, billed itself; or by two deliveries, 400.00 and 600.00 | 18 July |
| a draft read with 14 days, confirmed after the change to 60 | refused; read again 9 August for 10 June |
| end of the next month; the same from 31 January | 31 July; 28 February (29 in 2028) |
| 0 days; 14 days and the end of the month both | 3 June; refused by name |
| Collect: A and C 14 days, B and D of an order with 45 | two drafts, 17 June and 18 July; E of that order joins the second |
| three sections of a job with 45 days, one of them with 14 of its own | two drafts, 45 and 14 days |
| the same three sections with nothing ticked, customer 14 days | one draft of 4,600.00, 14 days |
| goods of an order with 45 days beside clocked time nobody ticked, customer 14 | refused at Issue; Collect parts them, 18 July and 17 June, and later hours join the second |
| a supplier with 14 days, another with none; an old bill brought in | 14 and 30 days; its own date |

## How
`canonical-model/due-terms.ts` is the rule (pure); `openItems[].dueTerms` the declaration, copied onto the Issue binding only; `postgres-provider/due-terms.ts` finds who is asked: the claims of the live lines (`open_item_supplied_of`, `_fences`), the one link up, the bill's links. Read under the module role, in the bill's company. It locks no customer and no order, so ADR-0094 point 9 is not touched. The date is an argument of Issue (`dueDate`), required where a type has the part and refused where it has none.

## Rights and what is closed
No permission is added. A person who may issue but may not read the customer's days is never refused for it: the review says the date, "by the days that were agreed", not who said it. Where the due date is hidden from them it says so and names none. The change kind waits for its own review in the real sign-in (`STAFF_KINDS_AFTER_OWN_REVIEW`); an application without it keeps its bytes.

## Reviews
**Design read, REVISE** at 69326ce4f, three points, built: the order one link up; the list and its approver; what was typed goes along to the other drafts.
**Code review, round 1, REVISE** at eb6779b6b, one cause, repaired: a draft was asked only about the ticked record types. Now every live line that bills something is asked; one of a record nobody ticked says what the bill's link, else the customer, else the company says. Also taken: a date typed on a job's draft holds for the sections that join it; a list looks for the shared draft by the same question; "What changed" names the total only when it changed; a list does not tell the approver who said it; a typed date is not written into the history as changed; Collect joins no draft with another tax point; a bad answer on another section's draft does not stop this one.

## Controls (`test/evidence/CUSTOMER-TERMS-1.expected-red.json`)
Each red for the declared reason and restored here: `ct-day-that-was-read`, `ct-empty-is-no-answer`, `ct-order-above`, `ct-differing-refused`, `ct-typed-goes-along`; and of SECTIONS-ONE-BILL-1 `sob-mixed-draft-joined`, whose code was moved. None for company separation: a bill's claims and links cannot name another company's record, so no such harm can be shown; the read asks for the bill's company besides.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, shard packing, boundaries, app release, expected-red validate (7,676 entries): clean.
- PostgreSQL, own: customer-terms 10 of 10, -supplier 1/1, -steps 2/2, -sections 2/2, all on the repaired code. Neighbours, 20 files, green on the code before the repair: billable-sources, sections-one-bill, -rules, step-posting-words, opening-bills, open-accounts, payment-run, starting-values-billed, docgen-bill, billed-charge, customer-statements, document-email-reminders, open-item-carry-in, -customize, prepared-bills, receivables, payables, role-choices, batch-271-opening, batch-272-sections. Green again on the repaired code: billable-sources, sections-one-bill, -rules, batch-272-sections, step-posting-words, docgen-bill, opening-bills.
- Unit, architecture, compiler, integration: the 225 files that name what was touched, green but for these. Red on the base alike: `customization-two-stage-draft` 7 (the assistant's list is 16,504 bytes of 16,384 on the base; ours adds 94), `g16-linked-reads-s2` 28, `inventory-definition` 7. Red here for want of a user who is not root: `repository-hygiene` 9. `logistics-discovery` ran out of its 90 s beside other runs, 90 of 90 run again. The unit files that name what the repair touched ran again on it: the last two of the base's reds, nothing else. Extended by our entries: `line-host`, `customization-upgrade`, `posted-freeze`'s list, `part-pairs` (every other part, both orders, none refused).
- Customer B (`company-rule-pins.json` moved, both texts compared): release, prompt and approver's text are the same bytes; new are one empty offer list, the schema and one line of words of the kind, and its name in the list of `changeSet`.
- NOT run: GitHub CI, the other unit files, browser specs, `check:language-coverage` (it asks for the token of a full run; the five new obligations are decided in `decisions/CUSTOMER-TERMS-1.json`).

## For the join
Done in BATCH-274: reader 237; two units of a 45-day order stand on one draft, 720.00, due 18 July (`batch-274-units-due`). Where all lines are of one order, the refusal at Issue asks for one typed date and offers no “draft for each”.

## Left out, one line each
- Interest, a discount for early payment, how often is billed, the credit limit, sending.
- One answer of the company for every legal company in one application; say it on each customer where they differ.
- An order two links up; a second link up from one billed type (the form refuses it: which one is asked would not be clear).
- A field that must be different on each invoice stays empty on Collect's other drafts; where it must also be filled in, the press is refused in words.

## Filed
- `starting-value-offers.ts` offers a yes/no that starts from another record and then adds its "looked up" field with a type that does not exist (`boolean` for `yesNo`): read in the code while building, not run here, not repaired.
- `staff-kind-fields.json` missed `dueDateField=new` of open bills (red on the base); added, one word.

## Test it yourself
1. Customize, "When it is due": your invoice, 30 days, tick the order. Approve, go live.
2. On a customer type 14 in “Days to pay”, on one of his orders 45. Bill both, date them 3 June, press Issue: 17 June and 18 July, each with who said it.
3. Change the customer to 60: the issued ones stay. Tick “Due at the end of the next month” beside the 60: Issue names the two answers.
4. Collect two of his orders on one invoice: two drafts, and the page says which is which.
