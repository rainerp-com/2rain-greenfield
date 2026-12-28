# LAST-RULES-1 — two everyday steps that still needed a figure or a task typed twice

Status: BUILDING (code finished; the wide gates are running)
CI tier: pull request
Branch `packet/LAST-RULES-1` from d11d42a25. Critical: money. No migration, permission, role, account, tax or currency rule.

**Which blocks make this, and can a company build the same in Customize without us?** Yes. Part 1: “What the lines of a bill are” (one more choice in it) with “Ordered cost”. Part 2: “Move chosen lines”, totals over a link and rules on actions, nothing new. Proofs: two made-up companies (expeditions with errands and wishes; a puppet workshop) that no code names.

## Where this stands
- Parts 1 and 2: built and tested. Part 3: looked at, not built, reasons below.
- Open: the wide unit, compiler, integration and architecture runs; packet/BATCH-283 is merged once its record says BUILT.

## 1. What the supplier really charged reaches the customer's bill
**Existed:** “A cost that comes in higher” with a figure a person types (120.00 expected, 144.00 charged, 135.00 typed: 18.00 more). “Ordered cost” knows which line of an order a bill and a credit name. **Missing:** the rule could not read it. **Built:** in the same form, “Where nobody typed it, what the supplier billed for …”: a link between the billed line and an ordered line, either way round.

| 120.00 ordered (10 pieces), 144.00 charged, 20 % | what it did cost | on the next draft |
|---|---|---|
| nothing billed yet | not known | nothing |
| 5 billed at 65.00 | 65.00 + 60.00 at the order's price | 6.00 |
| the other 5 at 70.00 | 135.00 | 18.00 |
| 5.00 credited of that bill | 130.00 | 12.00 |
| after 12.00 was issued, 2 pieces sent back, 28.00 | 102.00 | “33.60 less” is said, nothing changes |
| a bill of 135.00 that is void | not known | the 18.00 goes off the draft |
| 135.00 billed, 130.00 typed | 130.00, and the page says a person's figure counts | 12.00 |
| the line is an agreed total | – | nothing more |
| half billed at 65.00, the order ended | 65.00 | “66.00 less” is said |

- Issue asks once more: a draft whose supplier's side changed (void, credit, another bill) is refused until the button is pressed again. “Ready to bill” shows the open difference.
- Left to a person, and said: one ordered line that two lines name; a bill in another currency than the customer's. A bill line that is a cost of another record is not counted.
- **Not told:** who may not read the supplier's papers reads “came in higher than expected” without a line's name or amount; the customer's bill is right.
- Code: `bought-cost-read.ts` (new, reads only), `bill-rules.ts`, `document-generation.ts`, `docgen-bill.ts`, `unbilled-lines-read.ts`, Issue in `open-item-capability-executor.ts`, the form, the approver's text, the assistant. Reader `DOCGEN_BOUGHT_SURFACE_READER` 277 (provisional), asked only by a design that uses it. The part `kind=rules` is closed in the real sign-in already, so this choice is too.

## 2. An agreed extra joins open work: by set-up alone
The extra's tasks are typed once, on a work order of its own that waits, and each names the extra. Agreed, it opens; one press of “Move chosen lines” takes them to the open work order. The extra shows 3.00 h planned, 1.50 used, 1.50 left, each counted once, before and after; it is billed 350.00, its own price.
- Not agreed: its work order does not open, and the button says it is not available there.
- Taken back while no clock ran. The extra can be billed only once its emptied work order is closed, and from then on nothing is taken back.
- **What set-up cannot do:** tasks that a button copies from the extra's own list cannot name the extra (“Choose a field or link of Tasks to copy from”), so its hours would not be counted. A company that quotes with such a list types the tasks on the waiting work order instead. The open slice 2 of LINES-MOVE-1 (“Make …” into an open record) would lift it.

## 3. A cost for time clocked on a task: looked at, not built
Not plain. `labour_cost_for_record` (0220) values only time clocked on the record itself, by rates kept for that record's clock. Giving it to tasks needs (a) a migration that rewrites a function that guards pay, (b) a choice in “Pay rates”, because a job with rates and clocked tasks would otherwise change its figures of today, (c) an answer to whose cost a task is when it stands on one work order and names another record, as in part 2. **For the owner:** (c). Customize says today, beside a clock on lines, that such time has no pay rate.

## Test it yourself
1. On a job's lines have “Expected” and “Came in at”, and a link to the line of a purchase order. Customize, “Ordered cost”; then “What the lines of a bill are”: both amounts, 20 %, and the link under “what the supplier billed for”.
2. Order 120.00, expect 120.00, charge 144.00, issue. Issue the supplier's bill at 135.00. Press the bill button: 18.00 more, a line of its own.
3. Type 130.00 in “Came in at”: 12.00. Empty it: 18.00. Void the supplier's bill: Issue refuses the draft; press again and the line is gone.

## Controls (`test/evidence/LAST-RULES-1.expected-red.json`, 10)
`lr-`: billed-counts-by-itself, typed-wins, credit-lowers, rest-at-the-order, ended-is-not-to-come, void-bills-nothing, one-bill-one-line, one-price-stays, asked-again-at-issue, cost-not-told. Older: `sb-own-price-no-difference` follows its code to `bought-cost-read.ts`.

## Gates
(being filled in)

## Decisions
- A credit always lowers the figure and never makes a piece “still to come”; “Ordered cost” beside it counts a returned piece as ordered again until the order is closed. Charging on is never raised by a return.
- Goods kept in stock count here too: only the customer's difference is worked out, nothing is booked.

## Filed
- A credit that names no line of a bill takes nothing off; the approver's text says so, the press does not.
- What a supplier's bill adds as tax is not in the figure, as in “Ordered cost”.
