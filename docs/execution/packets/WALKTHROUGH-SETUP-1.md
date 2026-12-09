# WALKTHROUGH-SETUP-1 · In the rental setup the customer approves or declines the quote and uploads delivery photos

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48244773052

Base `origin/main` `37f50ee`; branch `packet/WALKTHROUGH-SETUP-1`. Setup fix only: no new block, no compiler change,
no migration or rung. Edits `test/unit/rental-customize-discovery.test.ts` and `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md`.

## In plain words (rental shop owner)
Before, the quote went straight from "Quote" to "Approved" by staff, so there was no place for the customer to say
yes or no. Now staff approve the quote and it becomes **Sent**; the customer then **accepts** it (it becomes
**Accepted**, then staff reserve the equipment) or **declines** it (it becomes **Declined**). The customer also gets a
link to upload delivery photos, because the proof-of-delivery field now allows a customer-visible photo category with
room for ten files. Both now build together with the rest of the rental walkthrough.

## Claims
1. S08 lifecycle: Quote -(Approve, staff approval block)-> Sent -(Accept)-> Accepted, -(Decline)-> Declined; Accepted -> Reserved -> Out -> Returned -> Invoiced.
2. S25 decide link (approve = Accept, decline = Decline) is kept and compiles with S08 + S10.
3. S26 field lists the staff and customer categories, count 10; S27a's category is declared with it; S27 submitFiles link is kept and compiles.
4. Audit rows S25, S27a, S27 flipped to yes / walkthrough. Drafter column unchanged: it still offers View only for these links (not true).

## Gates
- `node --import tsx --test test/unit/rental-customize-discovery.test.ts`: 43 pass, "everything accepted compiles in the isolated worker" green.
- No postgres walkthrough or journey file touches this lifecycle (grep: only the unit test).

## Test it yourself
1. `node --import tsx --test test/unit/rental-customize-discovery.test.ts` (under a minute): all 43 pass.

## Decisions (one line each)
- S27a is declared inside S26's change, because the compiler needs the category to exist when the field lists it.
