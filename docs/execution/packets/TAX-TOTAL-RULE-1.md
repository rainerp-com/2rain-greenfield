# TAX-TOTAL-RULE-1 — a validation rule on a taxed document's tax total is refused
- Status: ready for a train. Base origin/main 1292f2e2d (TRAIN-AN). Critical (tax); no migration, no rung.
- Gap (OPEN-ITEM-1-s3 merge check 2c): the figure-rule refusal in bindOpenItems read protectedFields BEFORE TAX-2 added each tax total, so a rule naming the tax total bound to create/update and never fired at issue (an owner-believed check that does not exist; no amount miscomputed).
- Fix: the loop moved below the TAX-2 block in packages/canonical-model/src/open-item.ts; `written` now includes every tax total.
- Rule 17: one refusal for every core-written figure (total, balance, applied, tax total) on any open-item or taxed document type, used unchanged by every business.
- Narrow: a stored-currency money field admits only a bound against zero, so the test uses "Tax greater than 0".
- Evidence: the unit test was red before the fix and green after; files runs 46280722034 and 46281228004; control 46280742818 (the mutation re-excludes the tax totals) red as expected. Review: Codex astra MERGE (TAX-TOTAL-RULE-1-review.result.txt).
- Review focus: none beyond the order change (no other check reads protectedFields between the two places).
- Owed before first tenant: nothing new.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46282109553
Full run on 2367a3151 (the code tip); this record commit is docs only.
