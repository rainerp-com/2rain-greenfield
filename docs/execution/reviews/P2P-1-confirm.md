VERDICT: MERGE

Confirming review of P2P-1 at origin/packet/P2P-1 6e77e6cdf (fix round 764601e28 + 77d1585bb, record 03a445100 + 6e77e6cdf) against
005383b2c. Read: the first review and ruling, the whole fix diff (7 files: engine, one schema comment, fixture, two tests, manifest,
record). Run by me in a git-archive copy with node directly (no pnpm, nothing in the shared directory): both test files 27/27; all 37
manifest mutations applied by hand; 18 mutants of my own on the fix-round lines; the first review's examples; tsc on the engine + its test.

1. Finding 1 (blocking money) is fixed. packages/canonical-model/src/match-variance.ts:84-88, :412-425. The charge is the stored line
   amount; one the line's own quantity x price less discount does not make refuses MATCH_AMOUNT_MISMATCH. Ran the review's example
   (10 x 10.00, amount typed 5,000.00): refused. One cent off refuses; a negative amount refuses. The property run asserts sum of
   variances = stored subtotal - sum of expected (test/unit/match-variance.test.ts:1053-1065). A mutant that recomputes the charge reds.
2. Finding 2 is fixed. match-variance.ts:355-392. Quantities are summed per delivery line (else per order line). 50 + 50 against 80
   refuses on the second line; 50 + 30 passes; two delivery lines pass. Two different "remaining" figures for one source line refuse.
3. Ruling 8 is fixed as ruled. match-variance.ts:481-493. +30.00 and -25.00 against a 10.00 limit, favourable holds off: held (ran it).
   Note for the orchestrator: with favourable holds ON the lane also checks the undercharge sum on its own against the same limit.
   That is stricter than the ruling's text, never looser, and is written in the record's Decisions. No action unless you disagree.
4. Finding 7 is fixed. match-variance.ts:280-290. Revision 1.5, NaN, -1, 0 and version 1.5, 0 each refuse MATCH_INPUT_INVALID; none
   throws. Each of the four conditions has a test that reds when it alone is removed (my mutants).
5. Findings 3-6 (tests and controls) are fixed, not papered over. All 37 controls: each mutation applies exactly once, reds exactly the
   tests it declares and no other, with the declared text; sources byte-identical after. The four controls that used a helper's generic
   text now declare their own message. Digest: one lone-field assertion per field plus a recipe test that names a dropped field.
   Binder: 28 cases counted (24 table rows + 4); the nine untested refusals each have a row and a control; I10 has the optional link,
   tenant-shared line type and tenant-shared delivery header. No assertion was removed without a stronger replacement.
6. Findings 9-10 are fixed: the engine header no longer claims a delivery-unit check (match-variance.ts:56-59); claims 9 and 10 are
   narrowed; the tolerance-setting seam is filed for P2P-3.
7. No over-reach found. Fix round touches no binder, compiler, Customize, migration, permission or company/tenant code; the only
   non-test production change is the engine and one comment. No grant widened. Nothing else in the repo calls matchVariance yet.
8. [GAP, non-blocking, all fail closed] Three of my mutants survive, none in a ruled item:
   - match-variance.ts:359-368: the refusal of a malformed "remaining" (ran "-5": refuses today) has no test. If that guard were ever
     dropped, a garbage value would switch the cap off silently. Guard is from round 1; the fix rewrote it. One assert closes it.
   - match-variance.ts:369-372: two freight lines on two DIFFERENT order lines passing is not tested (same order line refusing is).
   - match-variance.ts:491: the undercharge sum exactly at the document limit (ran it: within) is not tested; >= survives.
   Suggest P2P-3 adds these three asserts when it mirrors the engine; not worth another round here.
9. [Contract note for P2P-3, non-blocking] The engine sees one "remaining" per line: the delivery line's. Two lines on two delivery
   lines of ONE order line (80 + 80, ran it) pass the preview whatever the order line still admits; X31's SQL keeps the order cap.
   This is the documented input contract (match-variance.ts:105-110), so it is not a miss of finding 2, but P2P-3's parity rows
   should know the preview does not check the order-level cap for delivered goods.
10. Record wording, trivial: claim 7 "28 cases, one message each": two pairs share a message text; their controls red on distinct labels.
11. Counts are real: tests 13 -> 20 engine + 7 binder = 27 (ran); 1563 + 7 = 1570 is consistent; manifest has 37 entries, 11 + 26,
   no name duplicated in any other manifest on the branch. The schema is unchanged, so language coverage and the release checks
   the fix-round gates line no longer lists have nothing new to see.

Could not verify
- test:unit 1570/1570, eslint, prettier, the full typecheck, customization-upgrade + module-press-law 172/172, rental-customize-discovery
  52/52, regen-shared: not run by me. I ran only the two packet test files and tsc on the engine and its test (clean).
- check-expected-red.sh itself (its validation rules and --run): I reproduced the 37 reds with my own applier, not the repo runner.
- Full CI has not run on this branch ("rides a train").
- That the stored line amount on real issued documents always equals the engine's single rounding at scales other than 2 (the first
  review checked scale 2 against commercial-amounts.ts lineAmounts); a mismatch would refuse, not pass.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. The owner decided on 2026-12-11 that a Fable confirm counts for Critical packets.
Accepted: (3) the stricter undercharge check.
The integrator adds controls for the three surviving mutants in (8): the malformed "remaining" refusal, freight lines on two different order lines, and an undercharge sum exactly at the limit.
(9) binds P2P-3: the order-level cap for delivered goods is checked at commit.
(10) is a record wording fix.
