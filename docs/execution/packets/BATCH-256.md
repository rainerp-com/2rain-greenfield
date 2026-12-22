# BATCH-256 — three finished pieces joined onto batch 255

Status: IN PROGRESS (three pieces joined and pushed; the lane's gates are still running)
CI tier: pending full
Branch `packet/BATCH-256` from `origin/packet/BATCH-255` `ebda71724`. Integrator lane: no new feature. Critical: migrations 0240 (what a role opens) and 0241 (credits of an invoice). No permission, role or grant is given to anybody; the owner may tick one new box on a role. Stops: none.

## Merges, each its own commit
1. SHARED-NAMES-1 `9dcd3c311`. 2. COST-MANY-1 `db9ef6dcc`. 3. CREDIT-PART-1 `6e8c72aab` ("JOIN NOW" appeared in the notes while this lane ran).

## Numbers
- **Migrations.** SHARED-NAMES-1 0240 (was 0233; its 0231 and 0232 are 0235 and 0236 here, same bytes, dropped). CREDIT-PART-1 0241 (was 0231).
- **Bodies compared.** 0240 restates `staff_role_catalog` (last body 0192), `staff_role_holder_losses` (0207), `staff_review_refusal` (0223), `staff_release_terms` (0235): only the marked lines differ. 0241 renames and wraps `open_item_post_facts` and `open_item_post_plan` (0198); nothing from 0199 to 0240 touches them. **A later migration must wrap those two, never replace them.** Schema snapshot regenerated on 241 migrations.
- **Readers.** SHARED_NAMES_OPERATION_READER 151, CREDIT_LINES_OPERATION_READER 152. COST-MANY-1 has none.
- **Shards.** 243 owner-clicks-shared-names; 244 shared-names, -owner-built, -role; 245 cost-many, -left-out; 246 cost-many-fleet, three-in-one-profit; 247 three-in-one-profit-rental; 248 credit-invoice-after, -lines, -typed; 249 held-money-one-step, -refused.

## Binding notes, answered
- **SHARED-NAMES-1.** Beside the box: "Record types you built stay hidden, unless this role may read them." (test); the sentences that name such types keep their words, which are right for shared ones. `learn-tour` counted again: 31 plain submit buttons. The count also found a button of MONEY-TO-BANK-1 ("Choose the account", Review) that batch 255 had not listed: **that unit test is red on `ebda71724`**, green here.
- **COST-MANY-1.** (1) Labour cost is worked out beside the books and never posted to a job (`renderLabourCost`: "Labour (not posted)"; the trial balance of `three-in-one-repair-billed`), so both places now say that the COST of recorded time is left out and that invoiced time is in (unit tests, the clicked job of 165.00 with 120.00 of time, two controls). (2) `composed.set` is kept, over CREDIT-PART-1's `composeSteps`. (3) The classified count is regenerated. (4) Shards moved. (5) its time is being measured; the answer follows here. (6) "or to a line of one" is in the standing sentence, with a test.
- **CREDIT-PART-1.** Review catch: the credit's own refusal first, then the choice of a cash account. `straightToBank` and `credited` are two arguments of `openDocument`; `matchesLinkedDocument` rebuilds both, and both rebuild tests are green. A typed credit dated before the invoice is named while some of it is left to use (test, control); one with nothing left stays unnamed. The clicked line credit moved to `three-in-one-goods-back`, where the return now is; `-rental` uses the deposit in one press; the older separate presses stay in `-together`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
(running)
