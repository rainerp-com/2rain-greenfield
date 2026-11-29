# TAX-TOTAL-RULE-1 — a validation rule on a taxed document's tax total is refused
- Status: ready for a train. Base origin/main 1292f2e2d (TRAIN-AN). Critical (tax); no migration, no rung.
- Gap (OPEN-ITEM-1-s3 merge check 2c): the figure-rule refusal in bindOpenItems read protectedFields BEFORE TAX-2 added each tax total, so a rule naming the tax total bound to create/update and never fired at issue (an owner-believed check that does not exist; no amount miscomputed).
- Fix: the loop moved below the TAX-2 block in packages/canonical-model/src/open-item.ts; `written` now includes every tax total.
- Rule 17: one refusal for every core-written figure (total, balance, applied, tax total) on any open-item or taxed document type, used unchanged by every business.
- Narrow: a stored-currency money field admits only a bound against zero, so the test uses "Tax greater than 0".
- Evidence: test/unit/open-item-customize.test.ts "TAX-TOTAL-RULE-1: ..." red before the fix, green after (local); control test/evidence/TAX-TOTAL-RULE-1.expected-red.json (mutation re-excludes the tax totals) red locally; CI below.
- Review focus: none beyond the order change (no other check reads protectedFields between the two places).
- Owed before first tenant: nothing new.
