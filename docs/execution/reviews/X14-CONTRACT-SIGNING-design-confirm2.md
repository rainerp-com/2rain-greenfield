# X14 signing design — second confirm (Mythos, 2026-12-06)

```
VERDICT: AMEND
Second confirm of docs/design-notes/X14-CONTRACT-SIGNING.md at origin/packet/X14-SIGN-DESIGN 5d7d5d622 (tip confirmed).
Read: the patch of 5d7d5d622 (only parent 9722622b7, so it is the requested diff) and note §3, §5. Nothing run.
One control is open (item 6, R5), caused by the fix my own item 2 prescribed. One-line fix; N2, N3 likewise.

1. CLOSED. §3 Pointer rule: grant liveness is the pointer only; status = 'open' is checked in §3 steps 3 and 5 alone.
2. CLOSED. §3 step 5 "Time": proposed occurredAt, bounded, said plainly; void uses the same rule; §2 outcomes; §4.
3. CLOSED. §4 Anchors "Revoked kid in the chain" and verifier check (2b); stolen key -> break-glass root (§4);
   UNIQUE(predecessor_kid) (§2); same words at the counter and in §4; the ADR draft carries the rule.
4. CLOSED. §4 "Sealer's own history" (four entry kinds, replayed on start); §2 names the three key functions and the
   sealer login's exact five EXECUTE rights; §5 Restore.
5. CLOSED. §3 step 1: recipient read without locks -> account -> ... -> header FOR UPDATE -> obligation -> re-check.
6. OPEN for R5 only. R1, R2, R3, R13, R14 are closed (§9 table; §2 nullable disclose_event_id).
   R5: §3 step 5 "Time" stores occurredAt only if it is at or after the ceremony's verified_at, and refuses otherwise.
   In R5's fixture verified_at is NULL. Scenario: the control drops "verified_at IS NOT NULL"; the time bound still
   refuses (nothing is "at or after" NULL); no signature is stored; the control stays green. Same defect, moved.
   Fix: take the lower bound from answered_at (always set, never later than verified_at). Same for the void bound.
7. CLOSED. §3 step 3 stores handle_digest and grant_id; step 5 checks both.
8. CLOSED. §5 Receipt download: documents view and download both required.
9. CLOSED. (a) convert_from, §3 steps 3 and 5. (b) signature_seal_flag + flagged_at, §2 and §3 step 6 (see N3).
   (c) db_now from signature_seal_work, §2 and §3 step 6. (d) §8 "Files 4a-1 touches".
Rulings O1-O9: none contradicted; §10 is untouched by the diff. O1 and O8 now work (item 1). O4: §2 key table and the
ADR draft both say deployment-global, first kid in configuration. O9: decline stays in 4a-2 (§2, §5, §8).

NEW (introduced by round 2)
N1 = item 6 R5 above. The only reason for AMEND: §9 is the 4a-1 acceptance list and R5 cannot turn red as written.
N2 (build gap, from item 2). The note does not say where the API gets the proposed occurredAt, and §3 step 5 refuses a
   time after the database clock. Scenario: the API host runs 200 ms ahead of the database; every sign is refused.
   One-machine tests pass; production fails. Fix: propose a database-supplied time (as 9c did with db_now).
N3 (stuck state, from 9b). A flagged seal that is in fact good has no way out: flagged_at is set once and a flagged
   seal never counts as sealed (§2); the sealer refuses to replace one that verifies (§3 step 6); the unique index
   blocks a second live seal by that kid. Scenario: one API instance starts with a wrong root-kid list and flags every
   seal it reads; those receipts stay unsealed for ever. Fix: the sealer replaces any flagged seal, good or not.
Nothing else new blocks 4a-1. Fix N1-N3 in one pass; no further read is needed for these three lines.
Could not verify: nothing was executed (no PostgreSQL, tests or pnpm). What platform.staff_observed_time() returns
(transaction start or wall clock) and whether the contact login can read it. The 0048:3 role cite and S3 0125:246
(revision lookups were blocked here; I did confirm on main setting() in staff-main.ts, the scanner rolePool,
application-grants.test.ts and both .tsv files). Whether a staff passkey verification time exists for the void's
lower bound. The review copy on the branch was not compared with the missions copy of my first confirm.
```

Orchestrator ruling: apply N1-N3 exactly as the read's fixes say (answered_at lower bound for sign and void; database-supplied proposed time; sealer replaces any flagged seal). No further read; then 4a-1 is buildable.
