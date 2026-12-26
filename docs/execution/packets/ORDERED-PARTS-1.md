# ORDERED-PARTS-1 — "Ordered cost" tells the truth when an order is billed in parts

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/ORDERED-PARTS-1` from `packet/BATCH-274` 610cd3762. All names and amounts are invented. No question for the owner. No new right, role, ledger role, account, tax rule or migration.

## What a company sees now
Beside a job's posted cost stands what is still to come of its orders, not the whole order or nothing.

| Workshop that sends grinding out | Posted | Ordered | Together |
|---|---|---|---|
| 10 at 12.00 ordered | 0.00 | 120.00 | 120.00 |
| 5 billed at 13.00 | 65.00 | 60.00 | 125.00 |
| the other 5 billed at 13.00 | 130.00 | 0.00 | 130.00 |
| the second bill is void | 65.00 | 60.00 | 125.00 |
| 2 of the first bill credited, 26.00 | 39.00 | 84.00 | 123.00 |
| a credit of 10.00 that names no bill line | 29.00 | 84.00 | 113.00, and the page says so |
| another job: all 10 billed for 120.00, 20.00 credited for the price | 100.00 | 0.00 | 100.00, and the page says so |
| another job: 5 of 10 billed for 100.00, 35.00 credited for the price | 65.00 | 60.00 | 125.00 |

| Assembly with work ordered straight for it, amounts only | Posted | Ordered | Together |
|---|---|---|---|
| orders of 120.00 and 80.00 | 0.00 | 200.00 | 200.00 |
| a bill of 60.00 for the first | 60.00 | 140.00 | 200.00 |
| one bill for both: 50.00 and 25.00 for the first, 80.00 for the second | 215.00 | 0.00 | 215.00 ("15.00 more") |

## How it works
1. `stillOrdered` (`ordered-cost.ts`), one pure function. By quantity, when the ordered line and every standing bill line for it carry a quantity in the same unit: the quantity not billed yet at the ordered price, on whole cents, half to even. Otherwise the ordered amount less what is billed. Never below zero, never more than was ordered, never a mix for one line.
2. The owner names the quantities. No design says which number of an ordered line and of a bill line is its quantity, so it is not guessed (rule J). "Ordered cost" has four new optional choices, all or none: quantity and unit of the ordered line, quantity and unit of the bill and credit lines. **Without them the amounts count**, also for companies that have "Ordered cost" already.
3. A supplier's credit whose line names the bill line, for the same record and in the bill's currency, gives its quantity or amount back. By quantity, a credit that says no quantity in that unit is for the price: it lowers what was billed and gives no quantity back. Any other credit for the record changes nothing and is counted in a sentence. The owner adds the link from the credit's line to the bill's line.
4. The page says that what is left counts until a person moves the order out of the ticked stages, for example by closing it. The approver reads the same, and which credit gives back.

## Decisions
- **An old test is put right:** one bill of 110.00 for 120.00 now shows 10.00 still ordered until the order is closed (it showed 0.00). `ordered-cost.test.ts` closes the order and finds nothing ordered.
- A bill line without a quantity, or in another unit, puts the whole ordered line on the amounts.
- The page names closing only where one stage is ticked; an owner may have ticked Closed too.
- A form field of Customize with nothing to choose from, and not required, is no longer shown (`renderChangeKindForm`).
- Reader `ORDERED_PARTS_SURFACE_READER` 246 (240 in the lane), asked only by a release with quantities or with a credit type for the record. Every other release keeps its bytes.

## As before
A void bill bills nothing. A bill in another currency is said, not compared. A bill line for another record leaves the order as it is. Rights: every list the figure is made of, now with the credits; one missing, or only one's own of it, no figure. The kind is closed as a whole in the real sign-in, so its new choices are too.

## Who else reads the figure
Nobody. The margin, the linked figures and the planned cost read the posted cost only (`recordOrdered` is read by the record page alone). The assistant tells no ordered figure; its words for drafting this change are corrected.

## Review
Round 1 at dfaa06aab: REVISE, two points, both right, both red first with the reviewer's figures. **B1**: a credit for the price made finished work "ordered" again (20.00); now 0.00, with a sentence. **B2**: more than four links on a line withheld the figure from everybody; links are asked in groups of the gateway's four (a bill line with three links to ordered lines in the test). Also taken: each bill's and credit's header is read once. Round 2 at 543bf84ba: **ACCEPT**, no new defect; only this record changed since.

## Gates (sandbox, PostgreSQL 16)
- PostgreSQL, each file on its own, after the review's change: `ordered-parts` 6, `ordered-cost` 5, `ordered-cost-clicks` 1, `batch-271-joined` 2; 0 failed.
- Unit, agent, compiler, integration and architecture, 602 files, once: 8,397 tests. Nearly all of it ran before the review's change; after it the 45 files that name this kind or its registries ran again, green but for the one named here. Six tests stay red, all for want of a real Docker or a user who is not root: `repository-hygiene` 1 (matrix lock), `dependency-boundaries` 3 (matrix pre-lock guard), `test-lock-observability` 2 (red on the base too). The rest that failed first needed this sandbox's PostgreSQL, Node 22.22.2, an idle machine or the moved pin, and passed then.
- Typecheck, eslint, prettier, boundaries, app release, `regen-shared --check`, compile budget on an idle machine (7 of 7): green.
- Controls, each red and restored: 8 of this packet, and the 8 older `small-gaps-271-ordered-*` (one re-pointed, `ordered-part-bill` has a new claim). `validate` over all manifests: OK.
- The pin of customer B's words moved for this one kind of change; the other 94 kinds were compared one by one and are the same.
- Measured: one job, 25 ordered lines, each on its own bill, two extra links on the bill's lines: 154 questions and 1.5 s before, 205 and 1.9 to 2.3 s now, on a busy machine. Without the extra links it is 25 questions fewer.

## Limits
- A credit type without the record as its cost is not looked at, and nothing says so on the page; the approver's text says which credit types give back.
- A line that names two ordered lines, or two bill lines, stands for the first link only.
- A release made on the base with "Ordered cost" and a supplier's credit knows the credit only after its next change.

- Not run: the full CI.

## Filed
Pieces sent back on a credit without a quantity, or in another unit, stay in no figure; the page says that such a credit gives no quantity back. More than 100 credit lines for a record show no figure, only for a sentence's sake. Naming a link again without the four choices takes the quantities off, and the approver reads the new rule only. A renamed stage has its old name on the page. A unit kept as a list of choices cannot be named; `EA` and `ea` are two units.

## For the joiner
Surface reader 240 is taken in BATCH-275: use the next free number, 243 on 26 December (`ordered-cost.ts`, `reader-rungs.ts`; `line-host.test.ts` names it). MARKUP-1's `proof2-repair-stock-days.ts` holds the old figure: `110.00, 0.00, 110.00` becomes `110.00, 10.00, 120.00`, and "10.00 less" becomes "The other 10.00 still counts as ordered." The pins and shards are made again, not merged by hand.

## Test it yourself
1. Give the lines of the outside bill and of the outside credit a Quantity and a Unit, and link the credit's lines to the bill's lines. Customize, "Ordered cost": choose the amount, Open, and the four quantity choices.
2. Order 10 at 12.00 for a job. Issue a bill for 5 at 13.00: 65.00, 60.00, 125.00. Credit 2 of that line: 39.00, 84.00, 123.00.
3. Order 120.00 without quantities, bill 110.00: 10.00 is still ordered. Close the order: it is gone.
