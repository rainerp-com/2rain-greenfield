Verdict: ACCEPT
a3078893041017e3a8cfa2cc272afc8a95cd460a

Review of the JOIN only (base BATCH-254 a7000a33c, PR 355). The eight pieces
were not reviewed again. No blocking defect found: nothing an accepted piece
had was lost in the product code, no right got wider, and no hour, day, order
line or discount was found that is billed twice or dropped.
The merge still waits for the full CI run and the 157 controls (see the end).

BLOCKING
None.

NOT BLOCKING

N1. packages/postgres-provider/src/billing-generate.ts:270. The warning "one
  whose billing rule is gone is not billed again until its rule is back" is
  dropped when the refusal passes 600 characters. The join made the refusal
  about 43 characters longer. With a 31-character plan ID the "days or
  quantity moved" refusal was 588 long and complete before; now it is 631 and
  the warning is gone. The existing test sits at 594 of 600, so it passes.
  BILLING-FOLLOWUPS-1's record says every refusal that offers a void says it:
  no longer true. A person could void and not know the fee stays unbilled.
  Fix soon: shorten, or drop another part first. Test with a long plan ID.
N2. test/postgres/three-in-one-repair-billed.test.ts:120-127. Taking
  HOURS-TO-BILL-1's journey (as the note asked) dropped THREE-IN-ONE-1's
  stronger check, that the list AND the invoice's own address both refuse the
  technician. What is left ignores a page that never opened (`catch`) and only
  checks that a text is absent. Claim 3 of the THREE-IN-ONE-1 record is no
  longer proven, and control `tio-technician-sees-invoices` leans on the weak
  form. Product code is unchanged. Put the stronger check back.
N3. packages/postgres-provider/src/docgen-bill.ts:117 (`oneSentenceEach`). One
  single refusal longer than 600 characters is now said twice, cut and then
  whole, and the text can pass 600. Rare, words only.
N4. packages/postgres-provider/src/docgen-time.ts:290. A person who lacks the
  right to read the invoice's lines is told to ask "someone who may see the
  time on this record". What is missing is the right to read the invoice.
N5. docs/execution/packets/BATCH-255.md says 156 controls, 12 of them older.
  Counted: 157 new or changed, 13 older (X5-DOCGEN-2 has 4). None removed.
N6. Stale words: RATE-CARD-1's record still says "149, provisional";
  priced-supply.ts:39 ends "line.."; in signature-slot-draft.ts
  DEFAULT_SIGNS_AS stands between a comment and the constant it describes.

WHAT WAS CHECKED
- Every merge on the first-parent line, by its remerge diff, and by a script
  that looks for each side's added and removed lines in the final tree. Every
  conflict kept both sides. Only numbers, shard headers, re-worded sentences,
  re-pointed controls and the check in N2 were lost.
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
- Own commits: a credit note never takes the straight-to-bank route; a draft's
  total is told only to someone who may read the invoice and its lines; the
  assumed signer is said to author, approver and assistant; the first reason
  stays when names are long.
- Money to a wrong account: the picked cash account is used only on the cash
  line, for the issuing right, and is checked for company, kind and active.
  Credit notes go to the chosen account, supplier payments to cash, refunds
  as before.
- Billed already: both checks (Generate, charge so far) get the plan, quantity,
  presses, runs, lines and withdrawals. Time and order lines find each other's
  draft. Time onto a priced invoice type is refused, and so is Collect.
- Binding notes: all answered in the code.

RUN HERE (pure functions, node 22.22.2, no database, in my own folder)
- Unit files green: billing-followups 13, rate-card 19, priced-supply 21,
  credit-note-draft 5, signature-slot-form 18, bank-receipt-selection 6,
  time-billing 5, three-in-one-setup 7, billing-cover-orders 2.
- contract-draft: 15 of 17. The other two could not run here: the isolated
  compile may not read outside its own tree, and my folder only links to the
  installed packages elsewhere. CI must show these two green.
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
5. The walk over a rate card with week and 28-day prices, kept in the repo
   (mine was a throwaway).

NOT VERIFIED
- Nothing on PostgreSQL or in a browser, no typecheck, build or control run.
- When this was written the pull request's CI (51193747694) was running and
  the full run (51193958911) was queued, both on this commit. ACCEPT is about
  the reading; it does not replace them.
- `tio-rental-billed-agreed-time` can go red for another reason when the
  minute changes; per the notes the cure is only in COST-MANY-1.
