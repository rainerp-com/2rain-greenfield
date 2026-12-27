# BATCH-283 (the five general blocks): notes for SMART-LIST-1, TICK-ACT-1, BOOKS-REPORT-1, IMPORT-BOOKS-1, BUTTON-ACTS-1
1. NUMBERS are provisional: migrations 0363 to 0367 belong to batch 280 and 281 takes the next ones; operation readers from 270 and page readers from 261 are in use. Take the next free ones on your base; the join renumbers.
2. READY means 'CODE FINAL <ID>' in the FIRST line of the commit. The orchestrator orders the review and makes the join.
3. INTERCO-REPORT-1, INTERCO-STOCK-1 and INTERCO-BILL-1 (batch 282) take out their hand-made pages and keep the engines; they wait for you: the report for BOOKS-REPORT-1, the actions and lists for BUTTON-ACTS-1 and SMART-LIST-1. Read in their records which block must be widened.
4. packet/BLOCKS-ONLY-1 holds the check (`test/architecture/general-blocks.test.ts`) and the list of old pages. When it is in your base: every page you delete leaves that list in the same commit; nothing is ever added to it.
5. No full CI run: the machines are needed for PR 381.
6. HAND-MADE-SCREENS.md in this folder is the whole count: 93 (81 on main, 12 more with 277 to 281). As briefed your blocks replace 20. Your CONTRACT must be able to carry the 26 more it marks "could, not promised", without another kind of block; build them as later slices after your briefed ones, and say in your record which follow:
   - SMART-LIST-1: time entries (My time), approvals, papers "issued, not sent".
   - TICK-ACT-1: the presses of Ready to bill and of Journals that repeat (named by nobody until now: yours); both pages of approvals; "Use these dates" of the work plan.
   - BOOKS-REPORT-1: trial balance, ledger detail, income statement, balance sheet, Who owes us, What we owe, the statement of one party, tax report, My result ("only what is mine" on a source), all own companies together (engine in packet/INTERCO-REPORT-1).
   - BUTTON-ACTS-1: Mark as sent, Email, Change the place, Change a link, Customer access, Fill lines from, Merge duplicate, an expired lot, Clock in on named work, and the acts of INTERCO-STOCK-1 and INTERCO-BILL-1.
7. A SIXTH LANE: RECORD-PARTS-1 builds the part of a record page that an engine fills and a company names, places and takes off (43 panels). Figures and rows it needs are entries of the same catalogues.
8. COMPILE COST: no walk of the whole design once per link, field, button or part at a change. A change runs in a sandbox limited to 90 s; exactly this fault stopped batch 278.
