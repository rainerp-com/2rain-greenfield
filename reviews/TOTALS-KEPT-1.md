Verdict: ACCEPT
41dcffd8de99b0bc174b0860adb3b26c79ff5514

Independent review, first round. Base packet/BATCH-258 at 18f22d472. Only the packet's own commits were judged.

## Blocking defects
None. I found no insert, update, archive or stage move of a tenant record type that a narrowed row leaves out.

## What was read, by engine
- **Generate charges** (`billing-generate.ts`, through `writeSuppliedDraft`, `recordSuppliedLines`, `withdrawLines`): it creates the invoice draft and its lines and archives lines it drafted. The billed record and its parent are only locked FOR SHARE and read. A pool, the cap and a voided draft take the same path. Invoice types stay refused for a total in any case.
- **Publish prices, quote, terms**: platform tables only; the record is locked, never written.
- **Receive, take, send back, take back**: the document's own row gets a new stage and revision, and the engine proves the rest of that row unchanged. Its lines are not touched. Movements, balances, transactions and holds are written; `stockBooks` with its closure over links covers them (the hold balance is reached by its link).
- **Return**: also writes the returned quantity on the return's own lines (`closeReturnedLines`); `stockBooksAndOwnLines` says so. A generic edit that settles those lines is refused through the same row.
- **Unit hand-over and return**: the unit row is only read. The booking part writes platform tables.
- **Exchange of a unit (0254 in BATCH-258)**: `postUnitExchange` is two postings of the same kernel in one transaction. 0254 only reads record tables. The row for a transfer is still true.
- **24 ledger and bank rows**: one `ledger_apply_*` function each. In 0001 to 0253 the only ledger function that writes a record table is `ledger_apply_document_post` (0154): the stage of the posted document, under a header lock. The row declares it.
- **Automation and assistant**: the same operations through the same gateway; no other path.
- **What is not known** (supplied commands, an unnamed variant, a posting without its declaration) stays `unknown`, so it still refuses.

## The other questions
- **The compiled total**: a plain total is worked out when it is read. What could go stale is a stored formula over the record's own lines, and the narrowed engines leave those lines' values, parent links and archived state alone, or state the type (`return`).
- **Stage**: a posting has one strict `{field, from, to}`, so every stage a posting moves is seen by `aggregateStageField`.
- **Refused today, accepted yesterday**: comparison on the shipped design, before 30 refused types, after 28; newly refused: none; newly allowed: `bookkeeping_draft`, `bookkeeping_draft_line`. By reasoning the same holds for any design: a type that a posting acts on was already inside the module-wide refusal.
- **Two at once**: the engine takes the document's header FOR NO KEY UPDATE, and a new line under a total takes the same lock before it is checked. One waits for the other and then sees the posted stage. An edited line locks line, then header; the worst case is a deadlock that is reported, not a wrong total.
- **No reader number**: right. The compiled shape and the locks are the same; an older compiler refuses aloud.

## Notes, not blocking
- N1. The PostgreSQL test races a different document under the same parent. No test races a new or edited line of the document that is being posted. Worth one test.
- N2. The census of that test compares row counts, so it sees inserts and not updates or archives. A sum of the revisions per table would see both.
- N3. The approval sentence on the form only looks for missing entries; the compiler wants an exact match. A second approval that shortens the list is still refused at publish, in words that can be followed.
- N4. Older than this packet: `contact_decide` (0203) moves a stage without the parent's lock, and `aggregateStageField` does not see it. Only a rule that reads a total by stage can race there; the total shown is right.

## Controls
All 8 controls look genuine by reading, and each text to replace occurs exactly once in its file. Older controls on the same files also still find their text exactly once. None was run here.

## Join notes for 259 and 260
- J1. RETURN-CREDIT-1 adds `credit: 'generatedTarget'` to the docgen row. Keep it with this packet's rows. Its target has `documentEntityId`, so the rule resolves; without the line the credit button is `unknown` and blocks every total.
- J2. FREIGHT-COST-1 adds `ledger_stock_cost_add` and `ledger_stock_cost_undo` as `none`. Keep this packet's narrowed ledger rows around them; its branch still has the old `unknown` ones.
- J3. MERGE-RECORDS-1 does not move records between parents. It archives the duplicate through the type's own archive operation, which takes the parent's lock, and its stock goes through the kernel. No row. After the join, test one merge where the duplicate is a line under a stored formula. If a later version re-links children, it must state those types and lock both parents.
- J4. BILL-TAKEN-1 bills through the existing `bill` variant. No row.
- J5. HAPPENED-1, ONE-DOOR-1, COST-HIDDEN-1 and FACTS-1 add no engine that writes records. No row. ONE-DOOR-1 must keep the refresh of stored totals after its shared write.
- J6. PART-FOR-JOB-1 changes quantities on holds. `stockBooks` covers holds, so a total over holds stays refused; keep it so.
- J7. EXCHANGE-STAGE-1 (later) moves the unit that came back to a stage. That is a write of a tenant record type inside the transfer: it must declare the move, or a total by stage over units silently lies.
- J8. After an exchange the rental still names its first unit, so a count of rentals per unit counts only the first. That is a question of meaning, not a stale number.
- J9. Trial merges with 259, MERGE-RECORDS-1, RETURN-CREDIT-1, FREIGHT-COST-1, COST-HIDDEN-1, HAPPENED-1 and ONE-DOOR-1 conflict only in the shared lists (ci.yml, package.json, run-matrix.sh, reachability-producers.ts). FACTS-1 also conflicts in `test/helpers/three-in-one.ts`. GREEN-TAG-1 and BOOKING-EDGES-1 conflict in `compiler.ts` and `module-runtime-interpreter.ts`: read those by hand.

## Not verified
- The packet's own unit test: it gave no result in 110 seconds here on a busy machine. Its PostgreSQL test and its controls were not run (no database allowed).
- `filtered-aggregates.test.ts` run here: 13 of 15 pass. The other 2 need git history that my exported copy lacks, so they prove nothing either way.
- The comparison of before and after ran on the shipped design only. The combined three-business design and the distribution starter did not finish, and no tenant design was tried.
- Waiting branches were read for new writers of records, not reviewed.
