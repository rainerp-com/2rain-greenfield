# BATCH-274: notes of the orchestrator (binding; read again after each piece)

## JOIN REVIEW (25 December, 22:30Z): REVISE at 2d55460ef, ONE blocking point (origin/claude/review-BATCH-274, read it whole)
1. Red first, on two connections: taking a unit's line off a record with a follower locks the draft invoice before the company (record-follows-host.ts 507 and 566, billed-line-removal.ts 80-126). Order: the coverage row and the bookings, then the company, then the draft's row (split holdBilledLine). Test: such a removal beside a hand-typed line on a draft whose invoice has a total, and beside a line fill. Look once whether lockFirst before the keys and turns can cross with Generate's own turns, and say the answer in the record.
2. If it is cheap, in the same repair (Filed 1 of the review): a removal takes the draft's row and later archives its lines, an edit of such a line on an invoice with a total takes line, then draft: same order for both.
3. The record: the deleted control `ci9-shard-estimate-table-drift` with its reason, the five other pieces, the eight answers, migrations 0325 and 0326, readers 237 to 239, 594 shards, customer B's comparison, the counts, and the limit that the shop on an invoice for several units stays empty until somebody fills it in.
Push the repair as its own commit 'fix(BATCH-274): ...' and say 'join review repaired' in it: it is read again by the same reviewer.
THE PRODUCTION BUILD (`corepack pnpm build` or tsc -p tsconfig.build.json) is one of the quick checks: batch 272 was red on GitHub because only the plain typecheck was run (an interface used by an exported value must be exported too).

## How the pieces stand (25 December, 20:25Z)
- PLAN-DATES-1: joined.
- SEVERAL-UNITS-1: ACCEPT 6db97bf02 (code 88eea45b4; holds BATCH-273 d977a47d0). Join it now. It owes ONE test, yours: income booked over months for an order with two units, each line with its own period (its join point 10).
- CUSTOMER-TERMS-1: ACCEPT 0013535c8. Join it now. A line typed by hand is passed over when the due date is asked: intended.
- CI-TIMES-1: read at dbfd1a188 (origin/claude/review-CI-TIMES-1). All accepted but one line, which is YOURS at the join, no second read: the control `ci9-shard-estimate-table-drift` in test/evidence/CI-9.expected-red.json names a tag that no longer exists (postgres-124, 20 s). It is outside the five areas of OWNER-RULES-1225: delete that entry, name it in the record, and put right whatever counts or lists it. Join this piece LAST: ci.yml, package.json and run-matrix.sh conflict: take one side, run the pack script, then regen-shared, then both with --check. About 590 shards come out; the evidence download check fails from 602. Never feed the raw seconds again (three files above 1,068 s are refused).
- RECORD-FOLLOWS-1: ACCEPT 012fcc3d0. Join it now, after the two above. Two small things are yours at the join, one test each: (a) a person without any right on the second type reads the same neutral sentence, not 'You may not make a Test'; (b) after a successful 'Save and place', and for a person who may press but not read the record, the sentence 'what is left to do' is not lost where they may know it.
- SHOP-RESULT-1A: ACCEPT 4305e5548, no blocking point. Join it after RECORD-FOLLOWS-1. Its open point (the proof of a copy does not know later costs and finished goods) is repaired in SHOP-RESULT-2, not here: say so in its record. Migration 0325 is SEVERAL-UNITS-1's: give it the next number.
- BATCH-272 is REPAIRED (95e73b031: page budget and the last tests of 271). A second session on packet/BATCH-273 merges it there together with MONEY-ASKS-1 16b58a188 now: do NOT merge 272 yourself, merge BATCH-273 once its record says BUILT again. Run your own tests meanwhile.
Records whose lane has ended are yours to finish (Status BUILT, the verdict and its commit).

## Where they meet
1. SEVERAL-UNITS-1 with CUSTOMER-TERMS-1: an order of 45 days with two units, 270.00 + 450.00: one draft, 720.00, dated 3 June, due 18 July. One unit with 14 days of its own: that press makes ONE draft for an order, so the refusal at Issue tells the person to type one date on the draft; it does not offer 'a draft for each'.
2. SEVERAL-UNITS-1 with RECORD-FOLLOWS-1: a credit button for unused time on a line, and a button 'one record, once' on a line that a rule follows: both pass `header()`, one test for each. A removed line of an order takes its draft lines off AND calls off what follows it, in one yes.
3. RECORD-FOLLOWS-1 with everything of 271 to 273 that moves a stage or makes a record (direct delivery, waiting stock, shares, 'do not bill it again'): follows the rule with the same yes, or says in words that it does not.
4. PLAN-DATES-1 with RECORD-FOLLOWS-1: a follower that is made or moved shows on the shop plan on its new day; agreed work is planned first, quotes after it.
5. CUSTOMER-TERMS-1 with opening bills, direct delivery, repeating and daily-run drafts of 271 to 273: each asks for the due date by the same rule or keeps its own typed date.
6. company-rule-pins.json, part-pairs.json, staff-kind-fields.json and the size of the assistant's text: worked out anew on the joined tree, both texts compared.
7. `staff_member_closed_part` and `staff_part_waits`: one last text with every row; all parts of 271 to 274 stay closed in the real sign-in.
8. PLAN-DATES-1 changed the order of quotes: every test that plans a quote with a fixed date is looked at.
