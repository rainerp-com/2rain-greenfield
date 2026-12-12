VERDICT: FIX
Confirming review of P2P-2 at origin/packet/P2P-2 101e8006a (code head 542587956), fix round diffed against 25ed2a248.
Read-only, by reading; nothing was run. Two small required items (1, 2); the six original findings are otherwise fixed.
REQUIRED
1. The reversal netting depends on the current release still declaring the reversal link (finding 1 half closed).
   db/migrations/0149_progress_chain.sql:88-97 (progress_chain_links finds reduce links by scanning the CURRENT
   release's active operations), :101-107 (net sums by link ID), :398 (reader selects by own measure or named ID).
   Example: receive 100, reverse 20, bill 80. A later release drops or retires the "Shipment reversal" link. Its
   live -20 row stays, but `fed` no longer contains its ID: billed cap returns to 100 and 20 reversed units become
   billable. The billed reader agrees (the orphan row's measure is `received`, so :398 never selects it and the
   unknown-contributor refusal :404-408 never sees it). X31 is immune (sums by measure). Nothing in SQL or the
   binder refuses dropping a link with live rows; no Customize patch removes a link today, so it needs an authored
   release change. Fix: net reduce rows by the rows themselves (a.reduces AND a.measure_id among the named links'
   measures) in progress_chain_net and at :398, with a test and control; restore the dropped Decisions line about
   link IDs across releases with the new rule.
2. The corrected header comment and record still overstate the controls (findings 3/6; proof gap, not behaviour).
   0141:13-17 and docs/execution/packets/P2P-2.md:26 say each re-stated X31 guard "has its own control". None of
   the 17 entries covers: the header proof (0141:122-126, PROGRESS_HEADER_UNPROVEN, in no test); the original
   lookup (0141:186-192, with NEW abs()/reduces logic; PROGRESS_ORIGINAL_UNAVAILABLE in no test); the reader's
   fence/boundary refusals (0141:309-315); the per-posting-release grant arm (0141:358-378, second `named ?` :363).
   `p2p2-company` mutates the shared helper 0114:68, not a 0141 use site (acceptable, but not "its own").
   Fix: add controls for header proof and original lookup; control the reader arms or narrow comment and record.

NOT BLOCKING
3. Finding 5, no backfill (0141:25-29, :77-81): a release activated before 0141 has no memo row and still parses
   the catalog per call until its next activation. Record says so; harmless pre-tenant.
4. Widening edge, progress.ts:316-340 with 0141:211-215: a cap naming link A in linkIds and B in reduceLinkIds
   that consume the SAME measure puts that measure's reduce link on both sides, where it cancels; a cap naming one
   of a measure's two consuming links nets ALL its reversals against it (understates). Binder could refuse both.
5. P2P-2.md:7 cites `reviews/P2P-2-review.md` (is docs/execution/reviews/). The dispatch control proves the memo row
   is written, not read (a broken read is only slower). The F4 control removes three comparisons at once.

CHECKED AND FOUND TRUE
- F1: reversal on `received` netted in cap, floor and reader for the fixture (0141:211-220, :326-328, :410-411);
  bill 100 after reverse 20 refused; reverse under a bill refused by the floor; progress-reader.ts:41-58 matches.
- F2: over-receive and undo-bill-under-credit subtests exist; one control per arm of 0141:180.
- F3: lock (held race + NOWAIT, deterministic), unit, source floor, parent-archive floor, reader named-type grant
  (six types incl. reversal), reader company, unknown contributor: each control's text occurs once and kills the
  first failing assertion of its subtest for the stated reason. F4: both variants added. F6: paths, digest fixed.
- Counts: 17 manifest entries; 17 subtests x 2 chains + 2 parents = 36; CLASSIFIED 697 -> 709 = 12 new
  migration-targeted entries (13th is TypeScript); 4 unit tests; shard 270 + 170 = 440; record head = 542587956;
  changedPaths match the diff. Arithmetic stays numeric, no rounding.
- Memo table: forced row security, no runtime grant; value from the fallback's own function, so it cannot disagree.

COULD NOT VERIFY
- Nothing executed: progress-chain 36/36, progress-quantity 21/21, the 17 reds, tenant-completeness, check:schema,
  timings (3.5 -> 0.13 ms) and the digest re-measure are plausible but unreproduced.
- Item 1 reachability: whether a release-upgrade gate outside db/migrations and packages/customization refuses
  dropping a progress link that has live allocations. I found none.

## Orchestrator ruling (2026-12-11)
FIX round 2.
(1) Reversal netting must not depend on the current release. Do one of:
- refuse, at compile and at activation, any release that drops or retires a reversal link while live reversed units exist on it; or
- net reversals by the link that was in force at posting.
Pick whichever is the smaller change, and say which in the record. Add a test and a control: a release that drops the link must not make reversed units billable again.
(2) Add a control for each of the four uncovered protections: the header proof, the abs()/reduces lookup, the reader's fence/boundary refusals, and the per-posting-release grant arm. Make the record and the header comment match exactly.
(4) Refuse a cap that names two links of the same measure on opposite sides, or one of two consuming links. Test and control.
(3) and (5) Fix the record path. Make the dispatch control prove the memo row is read. Split the finding-4 control into one control per comparison. The backfill is a note for the integrator: activation re-parses at landing.
Reviewer: Fable 5.2 (Critical: feeds billing).
