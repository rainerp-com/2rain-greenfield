# BATCH-274: notes of the orchestrator (binding; read again after each piece)

## How the pieces stand (25 December, 20:25Z)
- PLAN-DATES-1: joined.
- SEVERAL-UNITS-1: ACCEPT 6db97bf02 (code 88eea45b4; holds BATCH-273 d977a47d0). Join it now. It owes ONE test, yours: income booked over months for an order with two units, each line with its own period (its join point 10).
- CUSTOMER-TERMS-1: ACCEPT 0013535c8. Join it now. A line typed by hand is passed over when the due date is asked: intended.
- CI-TIMES-1: BUILT dbfd1a188: changes ci.yml through the generator only; it is read together with the join. Join it LAST, then pack and regenerate once.
- RECORD-FOLLOWS-1: ACCEPT 012fcc3d0. Join it now, after the two above. Two small things are yours at the join, one test each: (a) a person without any right on the second type reads the same neutral sentence, not 'You may not make a Test'; (b) after a successful 'Save and place', and for a person who may press but not read the record, the sentence 'what is left to do' is not lost where they may know it.
- SHOP-RESULT-1A: ACCEPT 4305e5548, no blocking point. Join it after RECORD-FOLLOWS-1. Its open point (the proof of a copy does not know later costs and finished goods) is repaired in SHOP-RESULT-2, not here: say so in its record. Migration 0325 is SEVERAL-UNITS-1's: give it the next number.
- BATCH-272 is being repaired (page budget, one statement too many on every page) and BATCH-273 follows it: merge both again when they move. MONEY-ASKS-1 16b58a188 and BATCH-271 0a0a3b9c9 have late test commits: they come with 273 and 272.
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
