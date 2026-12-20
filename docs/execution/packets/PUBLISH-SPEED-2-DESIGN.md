# PUBLISH-SPEED-2-DESIGN — Faster publishing, release verification unchanged (design only)

Status: BUILT (design only)
CI tier: full https://github.com/arpabove/arp/actions/runs/50611346376
Base `2ed329b85` (`origin/packet/PUBLISH-SPEED-1`). No runtime code, no migration, no permission, no Critical path edited.
Output: [PUBLISH-SPEED-2.md](../designs/PUBLISH-SPEED-2.md) (250 lines).

## What exists, what is missing, the slice (20 lines)

- Exists: verification runs the plan one scenario at a time (`compiler/src/verification.ts:186-208`), then
  archives every probe record one at a time, newest first (`release-verification-service.ts:1898`).
- Exists: a reviewed `changeSet` of 2-16 members already publishes as one release (`customization/src/patch.ts:750`).
  Approval binds the whole compiled diff (`release-diff-binding.ts:31`).
- Exists: results are already sorted by scenario id (`verification.ts:207`). Document-number sentinels are
  hashed per record (`module-runtime-interpreter.ts:7253`).
- Measured, new: verification holds **no** read snapshot, so the earlier record was wrong on this. Trust
  evidence inserts do **not** serialise. Cleanup takes 3,106-3,207 audited archives, about 47 s here.
- Measured, new: under the only sound isolation rule, 91% of scenario time falls in one group, so
  concurrent scenarios gain at most 1.10x.
- Missing: an order-safe concurrent cleanup; sets larger than 16 members with a preview per member and an
  independence check against every author; refusals that name the member.
- Smallest slices proposed: C (`PUBLISH-SET-1`, `-2`): the chain needs 1 verification instead of 15.
  A (`PUBLISH-SPEED-3-CLEANUP`): cleanup in dependency order on 3 workers, about 2x on cleanup.
- Follow-ups listed: B (`PUBLISH-SPEED-4-EXECUTOR`, `-5-GROUPS`), only if revisited; set membership for
  the four excluded kinds; a fingerprint over each scenario's whole closure (research).

## Claims

1. Option A is measured (M1-M4): 1.5-1.9x even with a naive order. The safe order comes from the storage
   relations. Each record goes through the same get and the same audited archive. A refusal or timeout
   fails the release; nothing is retried.
2. Option B: each item the brief named is settled with a file reference (reads, isolation, foreign rows, the three caches,
   the tokens, the sentinel, evidence order, cleanup order, locks and timeouts, connections, trust inserts).
   Recommendation: do not build it now.
3. Option C covers the preview, the independent approval and the verification. A set with one refused
   member publishes nothing, and the refusal names that member.
4. Verifying only what a change can affect is rejected with reasons. M6 found 97% of fingerprints
   unchanged, but a fingerprint does not cover what the scenario runs against.

## Decisions

1. B is recommended against, from M5's measured footprint, not from principle. The executor hygiene
   (`-4-EXECUTOR`) may land on its own.
2. The existing single deadlock retry on the live write path stays. It re-runs one idempotent key and is
   not a timeout retry.
3. Probes ran as uncommitted edits to the verifier and two scratch scripts. All were reverted (`git status` clean before commit).
4. Node 22.23.5 was used, not the 22.22.2 pin. No measurement here is a digest.

## Measurements (sandbox; throwaway probes, none committed)

- Serial: scenarios 50.1 s at install and 42.4 s at approval; cleanup 47.0 / 47.4 s (get 8.5-9.0 s,
  archive 38.0 s), Node CPU 19.5 s, mean busy backends 0.52-0.56.
- Cleanup on 3 workers (2 runs, 4 verifications): 25.4-31.3 s, 21% order refusals (retried only in the
  probe), lock waits in about 5% of busy samples, no trust insert ever waiting.
- Profile of serial cleanup: Node idle 64%, socket writes 4.0 s, GC 1.1 s, catalog scans 0.6 s.
- Footprint model (change 14): over all relations, 10 groups, largest 91%. Over required relations only, 19 groups, largest 53% (unsound).
- Plan from change 13 to change 14: 1,193 fingerprints unchanged, 33 new across 3 entities.

## Controls

None: design only, no silent-harm claim is built. Each build packet's expected-red controls are listed in the design.

## Gates

- `check-records.sh` exit 0 (build mode; 194 report-only findings, none on this record after the CI tier line); Prettier clean on both files; `regen-shared --check` current.
- The probe ran `combined-business-publish-13` 4 times in the lane (1/1 each, with instrumentation).
- Not run: full CI, typecheck of committed code (unchanged), unit suites (no code changed).

## Test it yourself

1. Read section 0 of the design, then the "Recommended order" and the five owner questions at the end.
2. To check M1, put a temporary `console.log` in `SemanticVerificationExecutor.execute` that prints whether
   `heldSnapshots.getStore()` is set for the pool. Then run
   `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/combined-business-publish-13.test.ts`.
   Expect `false`.
3. To check the cap behind the 15 releases: `grep -n MAX_CUSTOMIZATION_CHANGE_PATCHES packages/customization/src/patch.ts`.

## Filed

- PUBLISH-SPEED-1's record calls the candidate view's read scoping snapshot state. M1 shows there is none (corrected in the design, section B).
