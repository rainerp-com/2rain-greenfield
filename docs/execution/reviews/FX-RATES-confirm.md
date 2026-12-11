VERDICT: MERGE

Confirming review of origin/packet/FX-RATES @ 32012e754 (fix round = 9fedf17ff..32012e754, 6 commits, no main merges;
6 files). Read from a git archive in /tmp; nothing checked out, committed or pushed; no pnpm.
FINDINGS OF THE FIRST REVIEW - all fixed, none papered over
1. FIXED (measured). NaN / Infinity. db/migrations/0141_dated_factors.sql:75 (`value >= 1000000000000` refuses NaN,
   +Infinity and anything numeric(24,12) cannot hold; -Infinity falls to `value <= 0`) and :42 (named CHECK also
   refuses NaN for any other writer). Test cases test/postgres/dated-factors.test.ts:277-280 and direct INSERT :309-322.
2. FIXED (measured). Company row before shared row. Test :454-491 now corrects the shared row to revision 2 after the
   company row; company A still reads 1.4000, company B reads the revision-2 row. The mutant that survived before now
   reds on the new assertion (actual 1.3800, expected 1.4000).
3. FIXED (measured). Second tenant holding the SAME environment UUID (test :537-579); lookup and by-ID both refuse its
   row. Controls for the tenant predicate in the lookup (:107) and in by-ID (:125), plus the by-ID environment control.
4. FIXED (measured). by-ID takes the caller's company (sql :120-128); another company and a NULL company cannot read a
   company row, a shared row still reads (test :495-535). Claim 5 kept, not narrowed. Old one-argument signature is
   gone; REVOKE (:135), schema snapshot and test all use (uuid,uuid). No other caller exists in the tree.
5. FIXED (measured). Out-of-range factor, malformed source, 501-character ref now refuse ledger.rateInvalid
   (sql :75-77). With each guard removed the raw check violation comes back, which is exactly what the control declares.
6. FIXED (measured). Two-session test (:581-647): second correction waits on the first and gets revision 3.
7, 8. Filed as ruled (docs/execution/packets/FX-RATES.md "Filed"): void a rate, date ceiling, unprovisioned company
   -> FX-2; ADR-0093 D1 amendment and the 0141 renumber stay land-time work.
NEW HARM CHECK - none found
- Lookup (sql :97-115) is unchanged by the fix round: same date rule, same direction (no inverse), same source, same
  5-day limit. Nothing rounds: recording still refuses a 13th decimal. No grant widened; the runtime role still has no
  path to the table or to any of the three functions (test subtest 11 green).
- by-ID only got narrower (tenant, environment, and now company).
CONTROLS - measured by me, one container at a time, on the suite's PostgreSQL image
- Baseline 12/12 (11 subtests + parent), matches the record. Restored tree 12/12 after the runs.
- All 18 manifest mutations applied one by one (each `original` present exactly once): every one red, the red subtests
  equal the declared kill set exactly, every declared message present. 10 new + 8 old; latest-revision now kills 2 and
  missing-refused 4, as the record says. Reasons checked for the new ones: record-finite / record-source / record-ref
  red because the raw PostgreSQL check violation replaces ledger.rateInvalid; check-finite because the NaN row is
  stored; record-lock because the second caller gets a raw duplicate-key error instead of revision 3.
- CLASSIFIED 701 -> 711 (test/architecture/expected-red-live-target.test.ts:811) = the 10 new entries.
- Schema snapshot: the three function bodies are byte-equal to the migration; CHECK text updated.
NOTES (not blocking)
N1. sql :84-85: the lock key is built from the date as text, so two sessions with different DateStyle settings would
    not serialize; one would get a raw duplicate-key error. No wrong data (unique key at :49 holds). By reading only.
    Same class as the REPEATABLE READ limit the record already states. Worth one line for FX-2.
N2. Record wording: claim 9 is listed before 7 and 8; the Controls header says `--run` 18/18 while the fix-round gate
    line says only "validate OK". My run agrees with 18/18. The record-claim head is the tip's parent (062621d69);
    the tip commit changes only that one record line.
NOT VERIFIED
- typecheck, eslint, prettier, regen-shared, test:unit counts (1463/1442/21), the 13/13 live-target run, check:schema,
  and the architecture gates (tenant-completeness, reachability, hygiene, lock-observability) after the fix round:
  not re-run here. Full CI has not run (rides a train) and is the gate for those.
- `check-expected-red.sh --run` itself was not used (it mutates the shared checkout); I reproduced its mutations by
  hand in the archive, so the script's own restore step is unverified.
- Behaviour against the rebased main (migration renumber, counts 242 / 711) at integration.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: findings 1-6 fixed and measured, 18/18 controls red for the intended reason. N1 is filed for FX-2: build the lock key from the date's ISO form, not its text under DateStyle. N2 is wording only. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets (Mythos unavailable until Dec 15); after that, it rides the next train, with the 0141 renumber done at integration.
