VERDICT: MERGE
Fourth confirming review (narrow) of origin/packet/ME-1a @ 57fed15cfb57 (fix round 4: b1fc6f7da..57fed15cf, 5 commits, no merges),
by git archive into a scratch dir only. Reviewer: Fable 5.2. Nothing in /home/rvham/2rain-greenfield was checked out or changed.
Run on the archive (node + tsx directly, no pnpm; node_modules borrowed by symlink from a sibling worktree with the same dependency
versions): the release compile, the unit file, the four unit controls, the PostgreSQL report-reads file green and mutated,
expected-red-live-target. Both round-4 ruling items are truly done, and no production code changed. Nothing blocks.
ROUND-4 RULING, ITEM BY ITEM
1. [RULING 1, done] The release lineage is base +1 entry, produced by the compiler, not by hand.
   Where: apps/web/release/app.compiled.json (`applications` list). Base 5ea65f0fd has 4 entries; round 3 had 6; the head has 5.
   Proof: the first 4 head entries are identical to the base's 4. I copied the base's compiled file, ran
   apps/web/scripts/compile-app-release.ts against the head's authored app, and the output is byte-for-byte the head's file.
   `--check` exits 0. Everything outside the lineage list is identical to round 3, and the new entry's app definition is the same
   bytes as round 3's last entry. Its release root differs from round 3's only because its predecessor changed (expected; the
   rebuild reproduces it). No file in the tree pins either root literally.
2. [RULING 2, done] A reader without journal_read gets "unavailable" and no books-start Task; there is a real test and a control
   that reds it.
   Test: test/postgres/ledger-report-reads.test.ts:853-935, a real HTTP page fetch. A fresh open USD company with no entry: with
   the permission the Task is offered; with every journal_read grant withheld the page shows Home currency "—" and no Task; with
   the grants restored the Task is back. Ran it: 11/11 green (record says 11).
   Why it is the intended reason: 0071:419-428 (ledger_may_read) keys on the journal_read grant, so 0141:155-165 returns no row
   and the read model lands on ledger-report-read-model.ts:270. The last assertion (offered again after restore, although the
   policy epoch moved twice) rules out a stale epoch as the cause.
   Control home-currency-unavailable-without-journal-read (:270 -> 'required'): ran it. Exactly that subtest reds (9 pass, the
   subtest and its parent fail) with the declared message; actual { fact: '—', offered: true } vs offered: false.
   Control home-currency-ta[REDACTED-TOKEN-SHAPED] (workspace.ts:83 condition removed): ran it. The unit test reds on the new
   assertion test/unit/ledger-report.test.ts:159-163 with the declared message. The unit file is 4/4 green unmutated.
   The assertion is real, not a restated list: it runs the page's own judge (surface-composition.ts:1060 ta[REDACTED-TOKEN-SHAPED]).
3. [Nothing else changed in code] The diff is five files: the compiled release, the record, the manifest, two tests. No
   migration, no package source, no authored app, no grant, no amount or quantity path. Round-1 to round-3 fixes therefore stand
   as confirm3 left them: all 19 control originals still match exactly once, all 36 kill messages are distinct, the three older
   unit controls still red their own assertion (ran them), and expected-red-live-target is 13/13 with CLASSIFIED 703 (the two
   new controls are TypeScript, so the SQL count rightly did not move).

NOTES (not blocking)
4. The local record check is red, and the record says so: the record-claim names head 3a469913ec31, which has no `Packet:`
   trailer, so scripts/check-records.sh reports RECORD_CLAIM_RANGE_UNOWNED (test/architecture/record-claim-fidelity.ts:418-427).
   Rounds 1-3 named a trailered head. This runs in `pnpm preflight` only; no workflow under .github runs it and the architecture
   test uses scratch fixtures, so the train should not red on it. Cure if wanted: one trailered commit and point the claim at it.
5. The ruling cited :244 and :270. Only :270 (cannot read) has a test and a control. :244 (archived company -> unavailable) has
   neither; changing it reds nothing. The ruling's sentence is about the journal_read reader, so I did not block on it.
6. Ruling items 3-5 are recorded in the record's "Fix round 4" section (docs/execution/packets/ME-1a.md:44-48), no code change,
   as ruled. The owed company's page state is still by trace only (the record says so).

COULD NOT VERIFY
- The other PostgreSQL files and counts in the Gates line (home-currency 10, books-by-hand 58, and the rest), the other 13
  PostgreSQL controls, test:unit 1543, typecheck/eslint/prettier, regen-shared --check, the snapshots. Not run.
- check-records itself was read, not run. Pins derived from the release root (X9 root, the two rental-chain fixtures) were not
  re-derived; they were untouched this round and digest the authored app, which did not change.
- My runs used a borrowed install (lockfile differs by a few lines), not the packet's own. Full CI has not run on this head.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-4 narrow confirm. Both ruling items are done.
Integrator items:
(4) Make the record claim pass preflight: add the Packet: trailer or re-claim the head.
(5) Add a test and a control for the archived-company "unavailable" branch (ledger-report-read-model.ts:244).
