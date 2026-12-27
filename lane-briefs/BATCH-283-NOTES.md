# BATCH-283 (the five general blocks): notes for SMART-LIST-1, TICK-ACT-1, BOOKS-REPORT-1, IMPORT-BOOKS-1, BUTTON-ACTS-1
1. NUMBERS are provisional: migrations 0363 to 0367 belong to batch 280 and 281 takes the next ones; operation readers from 270 and page readers from 261 are in use. Take the next free ones on your base; the join renumbers.
2. READY means 'CODE FINAL <ID>' in the FIRST line of the commit. The orchestrator orders the review and makes the join.
3. INTERCO-REPORT-1, INTERCO-STOCK-1 and INTERCO-BILL-1 (batch 282) take out their hand-made pages and keep the engines; they wait for you: the report for BOOKS-REPORT-1, the actions and lists for BUTTON-ACTS-1 and SMART-LIST-1. Read in their records which block must be widened.
4. packet/BLOCKS-ONLY-1 holds the check (`test/architecture/general-blocks.test.ts`) and the list of old pages. When it is in your base: every page you delete leaves that list in the same commit; nothing is ever added to it.
5. No full CI run: the machines are needed for PR 381.
