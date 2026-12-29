# LAST-RULES-1 — two everyday steps that still needed a figure or a task typed twice

Status: CODE FINAL (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/LAST-RULES-1` from d11d42a25. Critical: money. No migration, permission, role, account, tax or currency rule.

**Which blocks make this, and can a company build the same in Customize without us?** Yes. Part 1: “What the lines of a bill are” (one more choice in it) with “Ordered cost”. Part 2: “Move chosen lines”, totals over a link and rules on actions, nothing new. Proofs: two made-up companies (expeditions with errands and wishes; a puppet workshop) that no code names.

## Where this stands
CODE FINAL at 4e44e87f1. Reviews: REVISE at b89b9ebdc (A to E) and 6158297e5 (F to I), **ACCEPT at 795a4135c** (J to M), N accepted by the orchestrator at a5da8198e. Merged: packet/BATCH-283 b3fdd18bc, one hand resolution (`package.json`: its side, then regenerated). **Not read yet:** 4e44e87f1, one query of `bought-cost-read.ts` (whose bill it is is now asked inside the database, no other result) and its line in the guard test `g16-linked-reads-s2`.
Parts 1 and 2 are built. Part 3 was looked at and not built.

## 1. What the supplier really charged reaches the customer's bill
**Existed:** “A cost that comes in higher” with a figure a person types (120.00 expected, 144.00 charged, 135.00 typed: 18.00 more). “Ordered cost” knows which line of an order a bill and a credit name. **Missing:** the rule could not read it. **Built:** in the same form, “Where nobody typed it, what the supplier billed for …”: a link between the billed line and an ordered line, either way round.

| 120.00 ordered (10 pieces), 144.00 charged, 20 % | what it did cost | on the next draft |
|---|---|---|
| nothing billed yet | not known | nothing |
| 5 billed at 65.00 | 65.00 + 60.00 at the order's price | 6.00 |
| the other 5 at 70.00 | 135.00 | 18.00 |
| 5.00 credited of that bill | 130.00 | 12.00 |
| after 12.00 was issued, 2 pieces sent back, 28.00 | 102.00 | “33.60 less” is said, nothing changes |
| a bill of 135.00 that is void | not known | the 18.00 goes off the draft; once issued, “18.00 less” is said |
| 135.00 billed, 130.00 typed | 130.00, and the page says a person's figure counts | 12.00 |
| the line is an agreed total | – | nothing more |
| half billed at 65.00, the order ended | 65.00 | “66.00 less” is said |
| 6 pieces at 84.00 for this record, 4 at 56.00 for another | 84.00 | “43.20 less”, and the other bill is named as not counted |
| “1 lot” at 130.00 for 10 pieces ordered at 150.00 | left to a person | nothing more |

- Issue asks once more: a draft whose supplier's side changed (void, credit, another bill) is refused until the button is pressed again. “Ready to bill” shows the open difference.
- Left to a person, and said: one ordered line that two lines name; another currency; another unit where “Ordered cost” goes by quantity (“Pcs” is “pcs”). What is still to come is said with its amount.
- **A line that was moved** keeps the bills written while it stood where they name it, and no others.
- **What was credited to the customer:** a difference counts as charged while any of it is left; credited in full, it can be billed again, and the page says so. A void or a credit is also said in “Ready to bill”.
- **Not told:** who may not read the supplier's papers reads “came in higher than expected” without a line's name or amount, and in “Ready to bill” that there is something to bill, not how much. Who sees only their own papers is told as little.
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

## Controls (`test/evidence/LAST-RULES-1.expected-red.json`, 15, each red for its reason and restored here)
Money, `lr-`: billed-counts-by-itself, typed-wins, credit-lowers, rest-at-the-order, ended-is-not-to-come, void-bills-nothing, one-bill-one-line, one-price-stays, asked-again-at-issue, billed-elsewhere-not-to-come, other-unit-not-topped-up, moved-line-not-for-others, goodwill-not-billed-again. Permissions: cost-not-told, ready-not-told. Older: `sb-own-price-no-difference` follows its code to `bought-cost-read.ts`. Where they ran: twelve on the merged tree 057fa80b2, goodwill at a5da8198e, billed-elsewhere and moved-line at 4e44e87f1; the older one before the reviews, its lines are the same.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- PostgreSQL on 4e44e87f1, 18 files, 170 tests, 0 failed. Own: `bought-cost-bill` 9, `-parts` 13, `-named` 3, `joined-work` 4. Neighbours: `stage-bills-shop` 12, `-limits` 17, `-sections` 6, `-hire` 7, `ordered-parts` 6, `ordered-cost` 5, `billed-stands` 14, `start-undo` 11, `lines-move` 8, `-credit` 7, `-price` 5, `docgen-bill` 21, `ready-to-bill` 13, `ready-lines` 9.
- Unit: the 250 files that read the changed code (not `part-pairs-*`), 3,324 tests, 3,321 passed. The three red ones stood in two files, both green when repeated: the guard named above, cured (30 of 30), and `logistics-discovery`, out of time on a full machine (90 of 90 alone). They ran at a5da8198e, some while 4e44e87f1 was written.
- Compiler, integration, agent on 4e44e87f1: 838 tests, 835 passed, 3 skipped, 0 failed; the compile budget alone 7 of 7.
- Architecture: 486 passed; six cannot pass here: three of the matrix container guard and “matrix lock and legacy-process waits” want a real Docker, “... cannot record its lease” and “... its own lease” a user who is not root.
- Types in both parts, build types, ESLint, Prettier, `regen-shared --check`, boundaries, app release, release lineage, language coverage, `expected-red validate` (8,554): green.
- **Not run:** the browser specs, the other PostgreSQL files, the rest of the unit suite, the production build. No page was clicked in a browser: actions were pressed as the pages press them, the extra's page was read as HTML.

## Decisions
- A supplier's credit always lowers the figure and never makes a piece “still to come”; “Ordered cost” beside it counts a returned piece as ordered again until the order is closed. Charging on is never raised by a return.
- Goods kept in stock count here too: only the customer's difference is worked out, nothing is booked.

## Filed
- A supplier's credit that names no line of a bill takes nothing off; the approver's text says so, the press does not.
- At a move after which a button bills nothing more, what “Ready to bill” says of suppliers is not shown (`bill-stage-words.ts`).
- The “Ordered cost” page reads “Pcs” as “pcs” too since this packet.
- What a supplier's bill adds as tax is not in the figure, as in “Ordered cost”.
