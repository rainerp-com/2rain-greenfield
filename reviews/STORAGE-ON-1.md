Verdict: ACCEPT
c69724ebdf3b00cd5923fd4db964e9cf9db750c7

Read: the packet's own commits after BATCH-250C `82566b3d5` and the main merge `eaf17c6cc`
(checked with a re-merge: only the staff-signin.md text was hand-resolved, and both meanings are kept).
By reading only, plus two small scripts. No database test was run.

**In one line:** I found no silent medium or high defect, but the last commit (default on) should be
left out of the join until finding L1 is fixed. L1 is loud, not silent, so it does not change the verdict.

## Blocking defects (silent, medium or higher)
None found.

## L1. Loud, high: one company's failed date-time field or report stops storage changes for every company
- Where: `module-storage-materializer.ts`, `rulesOnUnnamedColumns` (the `unnamed` test on `index.columnNames`).
  It accepts a leftover index only when every column beside the company scope is a field of the plan and
  is not live. `record_id` is neither: it is not in `entity.columns`, and it is always live.
- Two index kinds end in `record_id`: `dateTimeWindow` (`packages/compiler/src/storage.ts:1309-1315`), which every
  date-time field gets, and `reportAccess` (`:1132-1160`), which a report with a date range gets, over LIVE columns.
  Both are built inside the approved go-live, and an owner reaches both from Customize.
- Checked: I ran the function by itself on a plan with one choice field, one date-time field and one report
  index. It returned `ck_gate` and `ck_capture`. The window index and the report index were not returned.
- Scenario: company A adds "Due at" (date-time) to its own record type, and it is approved. The window index is
  built, then the go-live fails 3 times on a later step and is given up. The worker settles it (EXPIRED).
  From then on company B's new text field gets `surplus managed index ...` and is refused as STORAGE_REFUSED, under
  any label. So is every other company's, and so are go-lives already approved, at their final check. It lasts
  until an operator acts, or until company A sends the same field again and it goes live.
- These sentences are therefore false:
  - record, claim 3: a leftover index on columns no live design names stops nobody;
  - record, follow-up 1: "only a platform upgrade can do either today" (an owner's report can);
  - record, Not verified: the date-time check follows "the same rule" (its check does, its index does not);
  - `staff-signin.md:42`: "what it stored stays and stops nobody while no live design names those columns".
- Fix: a non-unique index can refuse no write, so account every non-unique index of the failed plan in its exact
  shape, live columns or not. Keep today's rule for unique indexes, checks and foreign keys.
- Test: in `module-storage-failed-leftovers.test.ts`, fail a go-live that added a date-time field, and another that
  added a dated report. Then both companies' live check is empty and company B's text field is prepared and goes live.
  The guard tests that now use a plain index over a live column (see Controls) need a unique index instead.

## Is default on safe for every deployment that leaves the setting unset? Not yet
1. L1: one owner's ordinary change can stop storage changes for all companies on the database.
2. Steps inside a go-live, other than the key rebuild, have no lock timeout (disclosed, follow-up 2). An owner's
   choice field needs ACCESS EXCLUSIVE on a shared table. Behind one long open read it waits without limit, holds
   the one storage lock, and every company's reads and saves of that table queue behind it. Set the same 5 s there;
   55P03 is already a WAIT for go-lives (`staff-decisions.ts`, `transient`).
3. An unset deployment changes behaviour on upgrade with no start-up line saying so. One log line would do.
The setting itself is sound: `off` and `no-storage` still work, a misspelled value stops the process, and
approval, preview and review are not bypassed. No grant or login changes.

## Questions the brief asked, answered
- Can an undecided or failed design let another go live over missing or wrong storage? Not that I found. The final
  check gives the source and the target `NOTHING_PENDING`, and `declared` wins over pending for every other root, so
  nothing a live release needs is optional. A release that is or ever was live is never pending. An object that is
  there is always compared.
- Can it lose data? Nothing is dropped. The key rebuild drops and re-adds a generated column only.
- A failed column holds no typed values: live writes do not name it, and backfilled columns stay refused.
- Migration 0220: I compared all five replaced functions with their last definitions (0207 and 0219). Only the
  intended clauses changed. Company-scope checks, pointer lock first, search_path and SECURITY DEFINER are kept.
  Six new functions are invoker functions revoked from PUBLIC. No GRANT. The try-lock key equals the runner's.
- No industry word in runtime code, and no tax, variance-role or currency ruling taken.

## Non-blocking notes
- Low, silent but very unlikely: `executeApprovedAttempt` loads the live union once (`liveTables ??=`, line ~709,
  "The live set does not change inside the attempt"). That is no longer true, because other companies can now prepare
  and go live between two steps. An upgrade that grows the search key on two tables, with a long backfill between, can
  rebuild the second key without a field company C made live meanwhile. C's search then misses records. The upgrade
  itself fails its final check, but C is not told: `verifyLiveCatalog` has no caller outside tests. Fix: load the union
  again for each rebuild.
- An upgrade that failed AFTER its storage finished is READY_TO_SWAP. A new approval has a new attempt id, so
  `executeApprovedAttempt` throws ATTEMPT_READY_EVIDENCE_MISSING (line 656). "Until then it can be approved again" (0220
  header, staff-signin.md, the Decisions advice) is false for that state. It is older code, and it fails loudly.
- If a stored choice check holds {a, z}, where z is a refused option, and another company brings {a, b}, preparation
  passes but the go-live fails after approval: `widenNarrowerEnumCheck` skips it because z is not in {a, b}. Pass the
  abandoned options as the preparation does.
- A reject-mutation trigger that waits for a go-live is not made optional, so it still refuses other companies.
- N3 also reports old approvals that never went live, at most 16 a pass, so the first passes after install may show
  old news to owners for seven days.
- The claim "a design with other options is refused" holds only for missing options. A leftover check with MORE
  options is accepted, which is harmless.

## Controls
Script over the 8 changed manifests (92 entries): each `original` occurs once, each named test exists, and no control
still targets an old definition of the five replaced functions. The 11 new ones each remove what they name.
Not the same mutation as before the re-pointing:
- STORAGE-RETIRE-1 `retired-never-was-live`: was the sibling-generation clause, now the ever-live skip.
- BATCH-250C `sibling-generation-never-accounts`: was "per target release", now the `harmless` test. The per-release
  clause has no control left (the record says it no longer changes any answer).
Tests restated: `retired-generation` rule 2 is reversed, as the brief asks. One `module-storage-transition` pattern now
accepts any of the obsolete columns, not one named column. Five guard tests moved from a check to a plain index over a
live column, which is the case L1 says should be accepted.

## Join notes
- Migration number: BATCH-251L holds 0220, 0221 and 0222, and UNIT-STOCK-2 also has a 0222. This one must move. 21
  control entries name `0220_storage_reviews_on.sql`, as do the record and the snapshot.
- No 0220 to 0222 file in BATCH-251L or UNIT-STOCK-2 replaces any of the five functions, so order does not matter there.
- Trial merge with each of those two conflicts in: ci.yml, staff-signin.md, package.json, run-matrix.sh,
  expected-red-live-target.test.ts, reachability-producers.ts. The materializer merges cleanly.
- Shards postgres-182 and 183 are used here and there. CLASSIFIED: 1516 here, 1541 BATCH-251L, 1535 UNIT-STOCK-2.
- The default flip is one clean commit and can be left out alone.

## Not verified
- Any test, gate, count or timing in the record; full CI; the 14 re-pointed controls the lane did not run.
- L1 on a real database: the function was run alone, and the refusal path after it was read.
- A pending or leftover foreign key, and two go-lives of two companies running at the same moment.
- The regenerated schema snapshot against a database.
