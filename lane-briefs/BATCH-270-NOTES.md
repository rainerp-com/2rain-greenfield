# BATCH 270, notes for its joining lane. Base: main e0a729090
BINDING. Read again after each piece. In every review file read the part "For the join" (origin/claude/review-<ID>). "Or later" means: a later head is welcome if `git diff <sha>..<head> -- packages apps db` is empty; otherwise take the SHA named here and say so.
Migrations by order of join from 0297, a gap is not allowed. Operation readers are fixed here: CLOCK-FIX 209, NUMBER-OWN 210, LOOKUP-KEEP 211, CREDIT-LIMIT 221, BUY-FROM-LIST 222, READ-SCOPE 223, SALES-TAX-T3A 224, HISTORY 225, ROLE-CHOICES 226. APPROVE-BY-AMOUNT needs none. Change each constant, reader-rungs.ts and line-host.test.ts.
`staff_part_waits`: main's 0295 is the last text. Each piece that states it again starts from the last definition on YOUR tip and adds only its own row: approvalAmount, roleChoices, creditLimit (as its branch has it), CLOCK-FIX's own. COUNT-BOOKS adds none. `staff-review-kinds.ts`: keep both sides everywhere. Everything new stays CLOSED in the real sign-in; run no open command.
## Join now, in this order
1. SALES-TAX-T2 at b294f690f. No migration.
2. SALES-TAX-T3A at a5df31577 or later (its record still comes; docs/execution/packets/SALES-TAX-T3A.md is missing there: take the later head for it). Keep main's 0296 tax_settings, never its own copy; only document_tax_credits is new (0297). Run all tax controls' tests and PREPAID's race test with tax. Lock order: ADR-0094 point 9.
3. HISTORY-1 at 941e4479a or later (0298). `stored_order` is GENERATED ALWAYS: every test that copies rows of trust_business_change_documents needs OVERRIDING USER VALUE.
4. BUY-FROM-LIST-1 at e13941ca2 or later. No migration.
5. COUNT-BOOKS-1 at d2a5137d4 or later (0299). Compare its fourteen restated functions by hand with the last text on your tip; check once that "Put account" (0296) still takes stock_differences. Do not open it.
6. NUMBER-OWN-1 at 7dda64381 or later. No migration.
7. APPROVE-BY-AMOUNT-1 at 232a90f4f or later (0300).
8. ROLE-CHOICES-1 at 0c126ab4b or later (0301; the record says 0302). `rolesIn(result.rows)` becomes `rolesIn(granted)`, also for the AI employee and scheduled work, with the review's test. Compare all thirteen restated functions.
9. LINK-DAYS-1: only its record from 89ec20463.
9a. CREDIT-LIMIT-2: JOIN NOW at 5eb7e3ea5 or later (migration after ROLE-CHOICES, reader 221). Its change to record-state-writers.test.ts (one table write of its migration) follows the new file name; staff_member_closed_part is its text.
9b. READ-SCOPE-1 with LOOKUP-KEEP-1: JOIN NOW at 5a9a29b99 or later, one merge (the branch holds both). Its `asRead` and its workflow approvals win. Readers 223 and 211. No migration. Then the joined work below.
9c. CLOCK-FIX-1: JOIN NOW at 7b740bb30 or later (the last migration; reader 209). `staff_part_waits`: the last text on your tip plus ONLY its `correctedTime` row; the text on its branch is 0293's and would drop two rows of main. `require_record_archivable` is 0290's text plus one line. Re-point main's controls batch-268-price-kind-open-in-sql, link-days-closed-in-sql and prepaid-open-in-sql to the file that then holds the last text of staff_part_waits (it must be the LAST migration that states it).
## WAIT, until these notes say JOIN NOW
13. PROOF-2 (tests only, last; run the scenarios again that this batch cures: tax, own numbers, credit limit, clock, approval by amount, and turn their TODAY WRONG tests into passing ones).
While something waits: gates, shared PostgreSQL files and the joined tests below.
## JOIN REVIEW runs since 02:28Z on 50bda0f31 (its findings will stand here). After your joined tests push `merge(BATCH-270): all pieces joined`; the pull request opens then, and from that moment you push once only.
## LATE HEADS: after the last piece, look once more at every lane
`git log <joined>..origin/packet/<ID>`: take what came later by a merge of its own: tests, controls, records. If a later commit touches packages, apps or db, take it only when these notes name it.
Known now: SALES-TAX-T3A 05256431e, BUY-FROM-LIST-1 e233cfc07 (BUILT), NUMBER-OWN-1 93f4f77e7, COUNT-BOOKS-1 e697f3bf3 (its one product line in operations-agent/src/session.ts is read and right: take it).
## Joined work, each with a test
- HISTORY-1 with READ-SCOPE-1: hidden fields do not show their old or new values in "Changes": `readableOf` asks `fieldsWithheldFrom` with the company. The closed list does not catch it.
- HISTORY-1 with CREDIT-LIMIT-2: the line of an emptied limit is made in `recordChangesRead` where `documents` is made, never in the finished list; whoever may not read the limit sees only "left out" (the function's own sentence tells the amount and asks no right).
- HISTORY-1 with LOOKUP-KEEP-1: its two evidence fields and its filled-in values are withheld from whoever may not read the source, also after the rule is taken off.
- NUMBER-OWN-1 with READ-SCOPE-1: a number hidden from the role, two old records, one press, two different numbers.
- ROLE-CHOICES-1 with READ-SCOPE-1: a tick in one role and a hidden field in another; own work only plus "Opens files": no list, file or signed bundle of a colleague's job by its address.
