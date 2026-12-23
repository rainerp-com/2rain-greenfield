# BATCH-260, binding notes for the integrator (list not started; base: BATCH-259's final head)
Numbers: every migration and reader above batch 259's highest; readers merge SILENTLY on equal numbers, and a runtime accepts every rung up to its highest.
Waiting: BOOKING-EDGES-1 (round 6 brings itself onto 259), GREEN-TAG-1 (after it), ONE-DOOR-1, FACTS-1 (after GREEN-TAG-1), TOTALS-KEPT-1, TOTALS-SHOWN-1, BILL-LINES-STAGE-1, INVOICE-WORDS-1 (after RETURN-CREDIT-1), FREIGHT-COST-1 (after MERGE-RECORDS-1), SERVICE-DUE-1, PART-FOR-JOB-1. Each joins only with a JOIN NOW line here.

## TOTALS-KEPT-1 41dcffd8d: ACCEPT (round 1). JOIN NOW (first of 260)
- No migration, no reader. Conflicts only in shared lists; with FACTS-1 also `three-in-one.ts`; with GREEN-TAG-1 and BOOKING-EDGES-1 `compiler.ts` and `module-runtime-interpreter.ts` by hand.
- `capability-inserts.ts` rows that must survive: RETURN-CREDIT-1's `credit: 'generatedTarget'` (else its button blocks every total); FREIGHT-COST-1's two new `none` rows TOGETHER with this packet's narrowed ledger rows (its branch still has the old `unknown` ones).
- ONE-DOOR-1 keeps refreshing stored totals after its shared write. A later packet that moves a stage (EXCHANGE-STAGE-1) declares the move, or a total by stage is silently wrong.
- Add at the join: a test that edits a line of the document being posted (two connections); a merge where the duplicate is a line under a stored total.
