# CREDIT-AHEAD-1: money back for time billed ahead and not used
YOUR ID: CREDIT-AHEAD-1
Critical: money. THE GAP: a plan that bills ahead may not say that an early end gives money back (`prorateAndRefund`, packages/canonical-model/src/billing.ts, "requires customer credit balances"). Customer credits exist by now: find them (credit notes, RETURN-CREDIT-1, applied and unapplied credit) and see whether the reason for the refusal is gone.
WANTED, own numbers: 28 days billed ahead at 1,000.00 with a waiver of 12 % (120.00); it comes back after 10 days. The rent for 10 days by the plan's own cheapest price (say day 100.00, week 400.00: 700.00) stands; a DRAFT credit note of 300.00 and 36.00 is prepared for a person to check and issue, linked to the invoice and its lines, never more than was billed, never twice, never an issued invoice changed. With a minimum term; part paid; already credited by hand (only the rest); two units, one back early; the end date corrected later both ways; tax follows the original line exactly as the existing credit engine does (decide no new tax rule).
Edit another part of billing.ts than FEE-28-1 and PAUSE-RENT-1 do; merge them when they are code final.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/CREDIT-AHEAD-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(CREDIT-AHEAD-1): design, ready to read`; go on building, a reader answers on claude/review-CREDIT-AHEAD-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(CREDIT-AHEAD-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0291 only if needed; reader 200 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(CREDIT-AHEAD-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:20Z)
One question went to the owner: does an invoice for time billed ahead count as income on the day it is made (a), is it spread (b), or does nothing change (c)? NOT answered. Until it is, build for (c): change nothing in when an invoice can be issued or when income counts.
- FIRST the test the reader misses: an invoice for time ahead, issued before its time has passed, refused as today.
- Then everything that is right under all three answers: changes 1 to 8 of claude/review-CREDIT-AHEAD-1. It serves a return entered late, and any issued invoice whose time was not used. For an invoice still a draft, the page says that Generate makes it smaller and nothing is credited.
- Change 3: days between the agreed start and a late hand-over stay charged, as today; never given back by accident.
- The record says plainly what works only after answer (a). You join LAST of the three (FEE-28-1, PAUSE-RENT-1, you) and own the one answer to "does a credit count as billed".

## RULING after code review round 1 (REVISE at 64aa296b3), 24 December
Read the whole review: origin/claude/review-CREDIT-AHEAD-1.
B1. The button's draft is asked again at Issue, inside the same transaction, as RETURN-CREDIT-1 does (`#returnedQuantity` in `#issue`): if somebody credited the same time meanwhile, Issue is refused in words with what is still due (336.00 due, 300.00 credited by hand: at most 36.00). Two people issuing at once; a hand credit after the draft and voided again.
B2. A hand credit counts whole for the time it gives back, also when it is larger than its own line: 336.00 credited on the rent line leaves nothing to credit, and the sentence names 336.00. The rest of a credit never goes to a charge it was not for without saying so.
One control for each, and PostgreSQL tests for a swap and for two issued invoices in one press. LOCKS: one order for this button and RETURN-CREDIT-1's; name it in the record. The record and the approver's sentence say that such a credit is dated on the day of the press or later. The record brought up to date with real results.
PAUSE-RENT-1 was sent back too: when it says round 1, code final, merge it, and FEE-28-1 at e2ea586cf or later.
Push fix(CREDIT-AHEAD-1): round 1, code final.

## Round 1 is ACCEPTED (bcee3090a), 24 December. To finish, small and then done:
1. A goodwill note on the record's OTHER invoice does not stop this draft. Where a note on the same invoice does stop it, the sentence says to credit the rest by hand, not to press again.
2. An issuer who may not read the quote reads only that the amount could not be worked out for them and who can issue it; never "nothing is due" or "remove this draft".
3. The refusal never shows the number or amount of a credit note this person may not read: the plain wording of the press.
4. One test each for 1 and 2, a control for the goodwill check at Issue, and the record: results, 18 or more controls, lock order, the date of the credit.
5. When PAUSE-RENT-1 says round 1, code final and is accepted (its review file says ACCEPT), merge it and run its and your money tests on the merged text.
Push fix(CREDIT-AHEAD-1): round 2, code final, then docs(CREDIT-AHEAD-1): record BUILT.

## PAUSE-RENT-1 is ACCEPTED (cf70dc058): merge it now, you know your side best
Merge origin/packet/PAUSE-RENT-1 into your branch by meaning (its migration keeps its place, yours moves up). Read the join part of claude/review-PAUSE-RENT-1. Your guard in the `arrears.ts` loop may stop only the GIVING BACK, not the passing of a period that costs nothing (the exact line is in that review). Prove: 1,700.00 with your rule on; the same once with the credit already given before the charge goes on; 350.00 of 400.00 with its 50.00 credit, then 150.00 + 300.00.
Push `merge(CREDIT-AHEAD-1): PAUSE-RENT-1, code final`, then the record with real results as `docs(CREDIT-AHEAD-1): record BUILT`. Your round 2 and this merge are read together.

## ACCEPTED at cc5d2df6d (02:05Z). Left, then you are done
One unit test for passing a period that costs nothing with your rule on; then the record with real green runs and every control red for its named reason: `docs(CREDIT-AHEAD-1): record BUILT`. No more product code.
