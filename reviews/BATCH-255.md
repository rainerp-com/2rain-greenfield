Verdict: REVISE
a3078893041017e3a8cfa2cc272afc8a95cd460a

Round 2. Round 1 said ACCEPT while CI was running. The full run (51193958911)
has since gone red here, and round 1 had a wrong sentence on refunds (below).

Review of the JOIN only (base BATCH-254 a7000a33c, PR 355). The eight pieces
were not reviewed again.
In short: nothing an accepted piece had was lost in the product code, no right
got wider, and no hour, day, order line or discount was found billed twice or
dropped. But six older tests still expect the pages from before two of the
pieces, so this commit cannot go green. The product does what the pieces
promise in all six; only the tests need work. After the fix a look at the
difference is enough, unless the rest of the run shows something new.

BLOCKING (six red tests, five stale checks, two causes; read in the CI logs)

B1. FILL-FROM-FILE-2 changed every form and no one updated the old tests.
  Job "Compiler, integration, agent", three tests in
  test/integration/surface-data-binding.test.ts, all red here too:
  - line 961 and line 15152 look for `<div class="form-field" id="form-field-N">`
    with nothing after the id. component-registry.ts:6330 now adds
    `data-fillable="..."`, so they count 0 fields (15152 expects 3).
    Fix: let the pattern accept that attribute; keep both counts.
  - SECTION-BLOCKS-s1, test/fixtures/section-blocks-s1/golden-renders.json.
    I rendered the pages again: 201 added script lines on seven pages, nothing
    removed, no markup changed, and the stylesheet's new name.
    Fix: regenerate (SECTION_BLOCKS_GOLDEN_WRITE=1).
B2. MONEY-TO-BANK-1 changed two things older tests pin.
  - test/unit/learn-tour.test.ts (job "Unit tests (part 3)"): its button list
    says 4 primary submit buttons in surface-runtime.ts, there are 5. The new
    one is on the "choose a cash account" page. Fix: 5, with the reason.
  - test/helpers/staff-target-choice.ts:315-328 (shards 27 and 32:
    staff-deposit-settlement, staff-refund-settlement). A second cash account
    is added and the refund must answer 422 "More than one active cash
    account". Now it answers 200 with the page to pick the account. That is
    MONEY-TO-BANK-1's claim 3 and the owner's rule, so the product is right.
    Fix: expect the choice page: both accounts offered, none ticked, no
    confirmation, nothing written; then pick one and read it in the review.
    The old check that the account's ID is not on the page must go: the
    choice carries it. Two older controls use this test and need it green:
    refund-apply-target-balance, target-review-remaining-credit.
In my own copy the fixes of B1 and of learn-tour turned those four tests green
with no product change. The two refund tests need PostgreSQL: not tried.

NOT BLOCKING

N1. packages/postgres-provider/src/billing-generate.ts:270. The join made this
  refusal about 43 characters longer, and past 600 it drops the warning "one
  whose billing rule is gone is not billed again until its rule is back". With
  a 31-character plan ID: 588 before (shown), 631 now (gone). The test sits at
  594. A person could void and not know the fee stays unbilled. Against
  BILLING-FOLLOWUPS-1's record. Shorten it; test with a long plan ID.
N2. test/postgres/three-in-one-repair-billed.test.ts:120-127. Taking
  HOURS-TO-BILL-1's journey (as the note asked) dropped THREE-IN-ONE-1's check
  that the list AND the invoice's own address refuse the technician. What is
  left passes even if no page opened. Claim 3 of that record is not proven now,
  and control `tio-technician-sees-invoices` leans on it. Put the check back.
N3. packages/postgres-provider/src/docgen-bill.ts:117 (`oneSentenceEach`). One
  single refusal longer than 600 characters is now said twice, cut and then
  whole, and the text can pass 600. Rare, words only.
N4. packages/postgres-provider/src/docgen-time.ts:290. A person who lacks the
  right to read the invoice's lines is told to ask "someone who may see the
  time on this record". What is missing is the right to read the invoice.
N5. BATCH-255.md says 156 controls, 12 older; counted 157 and 13. RATE-CARD-1's
  record still says "149, provisional"; priced-supply.ts:39 ends "line..".

WHAT WAS CHECKED
- Every merge on the first-parent line, by its remerge diff and by a script
  that looks for each side's lines in the final tree. Every conflict kept both
  sides. Lost: only numbers, shard headers, re-worded sentences, and N2.
- 0237 (`signature_sign_body`), 0238 (`open_item_post_account_plan`), 0239
  (`billing_coverage_state`, `billing_record_charge_set`): each restates the
  last live body plus its own change; 0231 to 0236 restate none of them. The
  intercompany refusal still wraps 0238. Migrations 0231 to 0239 and readers
  145 to 150 are each used once.
- db/schema.snapshot.json against the base: only the new column, constraint,
  index, functions and rights of these migrations. The order of everything
  older is unchanged (the defect of BATCH-254 is not repeated).
- Controls: in all 5,321 entries each `original` is found exactly once.
  The four new BATCH-255 controls are genuine by reading.
- Own commits: a credit note never goes straight to the bank; a draft's total
  is told only to who may read the invoice and its lines; the assumed signer is
  said to author, approver and assistant; the first reason stays.
- Money to a wrong account: the picked cash account is used only on the cash
  line, for the issuing right, and is checked for company, kind and active.
  Credit notes go to the chosen account. Refunds, supplier payments and
  straight-to-bank receipts take the one cash account, or the one the person
  picks when there are several; none is chosen in silence. (Round 1 said
  "refunds as before". That was wrong: they were refused before.)
- Billed already: both checks (Generate, charge so far) get the plan, quantity,
  presses, runs, lines and withdrawals. Time and order lines find each other's
  draft. Time onto a priced invoice type is refused, and so is Collect.
- Binding notes: all answered in the code.

RUN HERE (pure functions, node 22.22.2, no database, in my own folder)
- Nine unit files of the pieces, 96 tests, green. contract-draft 15 of 17 (my
  folder cannot run two; CI has both green).
- A changed copy of billing-cover-orders, with RATE-CARD-1's day, week and
  28-day prices ($30, $100, $300) over 35 days beside a weekly fee, up to four
  steps (bill, draft, change, roll back, retire, void, edit, quantity): 9,198
  orders, 4,039 different records, no day billed twice or lost.

STILL NEEDS A TEST ON THE JOIN
1. The void refusal with a long plan ID keeps the warning (N1).
2. The technician opens the invoice's own address and is refused (N2).
3. One record billed by Bill lines, Bill time and Generate together: right
   invoices, nothing twice. No test has all three. Clocked time and a rate
   plan are two sources; nothing warns if an owner sets both for one job.
4. A credit note and a straight-to-bank receipt in one company with two bank
   accounts.
5. The rate card walk (week and 28-day prices), kept in the repo.

NOT VERIFIED
- Nothing on PostgreSQL or in a browser, no typecheck, build or control run.
- The full run was cancelled (not by me) with 85 jobs green, 189 never run and
  4 test jobs red, all explained above. More stale tests may appear.
- CodeQL is red too, on test files only (5 alerts); PR 354 has it red as well.
- `tio-rental-billed-agreed-time` can go red for another reason when the
  minute changes; per the notes the cure is only in COST-MANY-1.
