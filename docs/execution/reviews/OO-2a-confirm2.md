VERDICT: MERGE

Second confirming review of packet OO-2a (Critical: money) after fix round 2. Reviewer: Fable 5.2 subagent, read-only.
Read: origin/packet/OO-2a at 47c569253 (ls-remote agrees). Round 2 = ab63cb765..47c569253, two commits, 9 files, no
merges. git archive into a private scratch tree with its own module links; no checkout, no pnpm, nothing committed.
1. Ruling item 1 (hiding "Carry in" must not break activation): fixed, by a declared marker, not a name skip.
   packages/compiler/src/projections.ts:2866-2878 writes withheldOperations [{operationId, reason notYetExecutable}]
   into agent discovery only when something is withheld; packages/postgres-provider/src/composed-application-runtime.ts
   :1904-1920 reads it and :1945 skips exactly the named operations. Any other reason, or a marker on an operation
   the assistant is still offered, refuses the release. Every other operation is still checked (unit test 14).
2. Activation through the composed runtime: proven end to end by me. test/postgres/open-item-carry-in.test.ts passes
   on PostgreSQL (1/1); with the marker removed by hand it reds with "Assistant cannot plan and read back declared
   operation ...carry_in", the round-1 defect's own error. So the new test does see the real install path.
3. Activation through the Customize service: test/postgres/open-item-carry-in-customize.test.ts drafts, approves and
   activates the change and checks the live root. I could NOT run it green: my scratch tree's borrowed modules make
   the isolated compile crash (file-read permission outside the tree), a harness limit, not the packet. The same
   parity function guards that path (customization-service.ts:2520, :2652) and it is proven by item 2 and unit 13.
4. The assistant still cannot see or plan the carry-in. Unit test 12 unchanged and green (discovery operations,
   reversibility, pinned catalog). The marker does not leak it: packages/operations-agent/src/catalog.ts:153-225
   builds the catalog from named keys only and ignores withheldOperations; no other reader of the agent payload.
5. Controls: 9/9 red for the declared reason, each mutation text occurs once, files restored byte-identical (applied by
   hand, whole file). Within each control's namePattern the kills are exactly the declared ones. Run whole-file,
   oo-2a-withheld-marker and oo-2a-parity-honours-marker also red test 14 (its first check then trips on the carry-in
   first); that test is outside their pattern, so the manifest is right. Ruling's two controls are both present:
   marker removed reds activation; hiding removed reds the assistant test (and now the marker test too).
6. Round-1 findings stayed fixed: round 2 touches none of their files except additions to the unit file and
   manifest; unit file 14/14 green in my tree (tests 1-12 are round 1's).
7. No new harm found. No wider grant, no tenant or company path, no amount or quantity touched. Releases without a
   carry-in get no new key (asserted in unit 13). Nothing strict-parses the agent payload, so the extra key is safe.
8. Observation, not a defect: the marker is honoured on the release's own say-so; the check does not tie it to a
   carry-in binding or to the executor registry. That is what the ruling asked for. The worst a wrong marker does is
   hide an action from the assistant; it grants nothing. OO-2b must remove marker and hiding together (filed).
9. Record nits (non-blocking). docs/execution/packets/OO-2a.md:7 says "No Critical pathspec touched", but the packet
   changes test/architecture/engines.manifest.json, which is on the AGENTS.md Critical list (the packet is tiered
   Critical anyway, so nothing is under-reviewed). Record-claim changedPaths equals the real diff (31 paths).
10. Shard budget: postgres-57 now sums to exactly 480 s (300 + 180) against the 480 s budget; postgres-68 is 395 s.
   At the line, not over it; the next file in 57 will not fit. The 180 s and 95 s estimates are laptop x2.1 guesses.

NOT VERIFIED
- The Customize PostgreSQL test green (item 3), and its red with the marker removed (it failed for my harness reason).
- Full test:unit count (1563/1562), typecheck, eslint, prettier, check-records, architecture suite (including the
  claimed timing-only "matrix lock" red and the shard-budget test, read only), schema snapshots, rental walkthrough,
  open-items 17/17 and open-item-issue-apply 10/10 on PostgreSQL, full CI.
- The record's timings: my install test took 240 s on this laptop against the record's 45 s (slower host, Node
  22.22.2 instead of 22.23.5); not a correctness signal.
- The expected-red tool itself was not run (scratch tree is not a git tree); controls were applied by hand.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-2 confirm.
Integrator items:
(10) Shard postgres-57 sits exactly at its 480 s budget. Split it on the train; never raise the limit.
(9) Correct the record: engines.manifest.json is a Critical path.
OO-1 must re-merge OO-2a's tip in the train.
(4) Owed in OO-2b: forward the carry-in marker to the assistant catalog so the assistant can see and plan a carry-in.
