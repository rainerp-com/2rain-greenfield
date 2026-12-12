VERDICT: MERGE
Confirming read of origin/packet/P2P-0 @ a0cf62e10 (fix round 6904d681..54a24c95; the two later commits touch only the record) against 74432ab6e.
Run in a private git-archive copy, node called directly, one PostgreSQL container at a time: pg file 20/20 (19 subtests + parent), unit file 4/4,
all 19 manifest controls replayed by hand, 11 inverse mutations, 25 probes. Scratch tree restored; no container left behind.

FIXED (all seven findings and both ruling items)
1. Finding 1 / ruling 1 fixed: the caller can no longer send a preset label. db/migrations/0148_document_tolerances.sql:105-108 (no preset
   parameter), :118-125 (label worked out from the values), :149 (stored). packages/postgres-provider/src/document-tolerance-settings.ts:138-144.
   The lane's own subtest (test:589, :592) shows the old attack values (100 %, over-receipt 100 %) read "custom". My probes: price check off (null) with the rest default reads "custom";
   EUR 500 reads "custom"; "1.0000" reads "recommended"; "0.0" reads "storedDefault". The label matches the values in every case tried.
   No caller or file in the tip tree still names a preset argument (grep); the snapshot holds one put overload with its two EXECUTE rows.
2. Finding 2 / ruling 2 fixed: 0141:151 catches the overflow; packages/canonical-model/src/document-tolerance.ts:85,132-133 bounds both amounts.
   Probes: price or over-receipt 100000, Infinity, -Infinity, NaN, NULL over-receipt, 400-decimal price -> all DOCUMENT_TOLERANCE_INVALID;
   document limit above bigint through the TypeScript put -> DocumentToleranceRefusal INVALID. Nothing stored in any case.
3. Findings 3-7 fixed with real tests: revoked grant test/postgres/document-tolerances.test.ts:458, revoked role :476 (put and read), history
   tenant wall :408, over-receipt rounding :526, runtime INSERT :287, document total stored at 0 / 250000 / bigint max and -1 refused :623.
4. Controls: 19/19 red, each on exactly its declared subtests with its declared message, no extra red, every `original` occurs once.
   p2p0-amount-bound reds both the unit and the pg kill. Counts are real: 9 + 10 = 19 controls; 702 + 9 migration-targeted = 711 (the tenth
   targets TypeScript); 15 + 5 subtests = 20.
5. No new harm found: no wider grant (table REVOKE at 0141:42 unchanged; runtime INSERT -> permission denied), tenant wall intact (tenant B's
   put on tenant A's company ID lands in B only; A's history unchanged), no float, no tolerance applied anywhere (nothing reads the rows yet).

NOT BLOCKING (no production defect found this round; behaviour is right today. Item 6 is the same class as round-one findings 3-7 —
six test rows — so the orchestrator may fold it into the merge or leave it for the next touch of this file)
6. Evidence gap in the new label code, 0141:119-124: six conditions can each be deleted with 20/20 still green — for Recommended: over-receipt
   = 0, favourable held (tested only together at test:592), currency IN (CAD, USD); for storedDefault: price = 0, per-line limit off, document
   limit/currency off. Example: drop "price = 0" and a company that turned the price check OFF would be recorded as "storedDefault", and the
   suite stays green. Fix: add to the list at test:588-595 one put each — default with price null, default with a CAD line limit 0, default
   with a CAD document limit 0, Recommended with over-receipt 5, Recommended with favourable false, EUR 500 — all expecting "custom".
7. p2p0-runtime-no-insert (test/evidence/P2P-0.expected-red.json:247) reds for a weaker reason than its message says: with INSERT granted the
   insert is still refused, by row security ("new row violates row-level security policy"), so nothing is written; the test reds because the
   error text changed. It does catch a widened grant, which is the point; the message "wrote the tolerance table directly" overstates it.
8. Two raw database errors remain outside the ruling's wording (it covers values): putDocumentTolerance with expectedRevision 1.5 or 2**63
   throws pg 22P02 / 22003 instead of a named refusal (document-tolerance-settings.ts:167; nothing stored; a surface passes back the revision
   it read, so not reachable by a person). A raw SQL caller sending a limit above bigint still fails at its own cast before the function runs;
   SQL cannot name that one and the TypeScript put now does.

RECORD (docs/execution/packets/P2P-0.md)
9. :79 record-claim head is 54a24c95; the tip a0cf62e10 adds record-only commits — normal, noted.
10. :59 test:unit went 1462 -> 1546 between rounds with no merge and no new unit test in the fix; not explained in the record. The fix tip
    has no single fully green unit run (1545/1546, the one red attributed to a mid-run record edit, re-run 5/5 on that file only). Possibly the 1462 came from the
    shallow-clone run of round one; package.json is not in the fix diff. Unverified, not blocking.

COULD NOT VERIFY
- typecheck, eslint, prettier, regen-shared --check, the architecture suite (expected-red-live-target 13/13, repository-hygiene 12/13),
  expected-red.mjs itself (archive has no git tree; controls replayed by hand instead), full test:unit, full CI (not run; rides a train).
- CLASSIFIED 711 checked by arithmetic only. Snapshot regeneration not re-run; hunk read: 4 lines, put signature/definition and its 2 grants. Ran on local Docker PostgreSQL with
  node_modules borrowed from another worktree (zod 4.6.6); CI's pinned image not used.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: findings 1-7 fixed, 19/19 controls exact. The train integrator folds in (6), the six label-condition test rows, and (8), the two remaining raw-error paths refusing as DOCUMENT_TOLERANCE_INVALID. (7) Reword the control's message to the real reason. (9)-(10) The integrator records one fully green unit run. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets (Mythos unavailable until Dec 15).
