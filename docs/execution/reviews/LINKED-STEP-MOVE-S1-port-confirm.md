VERDICT: MERGE (no fix items). By reading only: the port's full CI and expected-red replay have not run yet (record says "CI pending"); the train's run is the proof.

1. Move and Return both still do exactly what their reviews say: the port only placed the two side by side, and one action still carries one linked step, never both.
2. Nothing was invented in the conflict fixes and no limit was raised; the only numbers that moved are bookkeeping (migration 0141, reader rung 109, test shards, counts that follow the added tests and the one new table).
3. Every safety control of the linked-step packets still points at real code exactly once, and no other packet's control lost its target; I did not run them, so wait for the train's green CI and control replay before calling it done.

====================================================================
WHAT WAS READ
====================================================================
Head 0f7b3d981 = 188bb5274 (Move, reviewed tip c5ab5d476 + record) + merge 8c9e536b1 of TRAIN-3 c3910fd26 + merge d9b3e6f36 of
LINKED-STEP-TESTS-1 90fe174ef + record commit (LINKED-STEP-MOVE-S1.md only).
Read in full: the record (port section included), Move's confirm with its ruling, the S2 record, the TESTS-1 record, and Return's
review and confirm with its ruling. Return's two review files are NOT on this branch or TRAIN-3; read from origin/packet/LINKED-STEP-S2
(04da100c6). Move's first review and design read were searched for Return / train / renumber conditions, not re-read in full
(nothing beyond the renumber notes the confirm repeats).
Both merges read as remerge-diffs (every conflict hunk). Head vs TRAIN-3 read line by line for: the six named conflict files, the
interpreter, apply/linked-step.ts, compiler.ts, release-verification-service.ts, tenant manifest, the architecture tests, and every
changed (not purely added) line of surface-runtime.ts and semantic-operation-gateway.ts. Files that exist only on Move's side
(admission, trust service, serving-gateways, 0141, Move tests and fixtures) were shown byte-identical to the reviewed pre-port tip
rather than re-read. Snapshots by git archive; no checkout, no pnpm, no PostgreSQL, nothing edited.
Not verified: db/schema.snapshot.json content, typecheck, any test or control run.

====================================================================
1. BEHAVIOUR
====================================================================
Return (S2), against its review and confirm (pin 70d04ad63, the commit TRAIN-2 merged):
- The pin's migration (0138 there, 0139 here), runner, PostgreSQL test, web review file and fixture are the same blobs on TRAIN-3;
  TRAIN-3 changed none of them. At the head 0138, 0139, 0140 are byte-identical to TRAIN-3. The S2 branch's later commits are the
  two review files, a merge of main and a rung renumber the train redid itself (now 108): no code the train lacks.
- 0141 replaces none of 0139's functions and creates nothing it defines; none of 0138-0140 redefines booking_endpoint,
  booking_projection or booking_require_permission, which 0141 calls.
- Review's "which booking / double return / unit left out / same guards / permission and company / one transaction": the booking
  path of the runner is the S2 text. Head vs TRAIN-3 is additive: runLinkedSteps gains one line (skip a move step);
  previewLinkedSteps takes the move branch only when operationKind === 'move'; prepareLinkedSteps keeps "alreadyOut /
  alreadyReturned attest nothing" and adds the move case and Move's kind check. No time, quantity or reason is added to the Return
  command; linkedStepBooking's id/revision/outcome compare, the permission check on both branches and the company check are untouched.
- Interpreter: runLinkedSteps is called with the same nine arguments as on TRAIN-3 and its runs go into A's change document first.
- Gateway: a review with no move line passes through #reviewLinkedMoves unchanged; the UI-only channel allow-list is unchanged.
- Confirm's ruling (keep the trade-off: latest real return wins over a later cancelled or no-show booking): the ORDER BY is in the
  unchanged 0139; T19h and TESTS-1's T19i pin it.
- Admission sentences are S2's ("Hand over or Return ...", "cannot hand over or return a class booking"); notOut kept; rung 108 asked.
Move, against its confirm (items 1-8 and "asked properties"):
- 0141_linked_move_runs.sql is byte-identical to the reviewed 0138. linked-step-admission.ts, trust service, serving-gateways,
  linked-move-fixture.ts, postgres linked-step-move.test.ts: identical to the pre-port tip.
- runLinkedMove, readMoveTarget, refusalForMoveCode (allowlist, null otherwise), #runLinkedMove, the hooks and withLinkedMoveChanges
  are the reviewed text: found by the link, company compare, reviewed revision to the writer, epoch lock, decision on the write
  client, A then B, any refusal raises, B's occurrence under B's action.
- Once-only: join key and deferred trigger unchanged; already-moved still attests and moves nothing.
- linked-step-review.ts, surface-runtime.ts, linked-step.ts, apply/linked-step.ts, render.ts, linked-step-runner.ts,
  release-verification-service.ts and the Move/Return tests at the head equal LINKED-STEP-TESTS-1's earlier resolution (f2208542)
  byte for byte. The interpreter, compiler.ts, reader-rungs.ts and the gateway differ from it only by other TRAIN-3 packets' lines
  (nested aggregates, division, link-set comment); their linked-step hunks were read against TRAIN-3 directly.
Together:
- CompiledLinkedSteps and ReviewedLinkedSteps both stay .max(1). The reviewed token is a union told apart by `expect`
  (move/alreadyMoved vs handOver/alreadyOut/return/alreadyReturned); a token of the wrong kind for the release's step is refused `stale`.
- Customize picks "move" only for a transitionStateEffect operation; Hand over/Return must be registeredCapabilityEffect with a
  booking binding (linkableBooking), so a Return can never be written as a move step or the reverse.
- Reader rungs: DIVISION 107, RETURN 108, MOVE 109, all three registered; a release asks for each it declares.
- Release verification keeps S2's line conditions and adds Move's (a move line on a fresh record must be linkEmpty).
- B's page block: booking runs and move runs are read separately; S2's heading "Linked steps" kept.

====================================================================
2. CONFLICT RESOLUTIONS (was anything invented?)  -- no
====================================================================
- linked-step.ts: both constants and both helper functions kept whole; the conflict was adjacency only.
- linked-step-runner.ts: union type; the three "attest nothing" cases OR-ed.
- linked-step-review.ts: `wrongState` and `rule` fall through to S2's "could not be returned / handed over" sentence. Before the
  port they fell through to Move's "could not be handed over"; these two outcomes never occur on a booking line (move lines use
  linkedMoveLine), so no visible wording changed.
- render.ts: removed move step -> Move's sentence; removed booking step -> S2's returns / hands over sentence.
- document-posting-engines.ts, reader-rungs.ts, package.json, ci.yml, run-matrix.sh, reachability/hygiene/lock tests: lists unioned.
- T19h's two-line narrowing (`'bookingId' in reviewed`) is a type guard around the same assertion.
- TESTS-1 merge: the port side kept everywhere (0141 not 0140, shard 77 kept); its 0140 copy of the move migration is gone.
Note, not a port change: Move's M10 rule ("a move that does a linked step is pressed by a person only") and the re-declared
contact_decision_edge apply to every linked step, so they now also cover a move carrying a Return step. That is Move's reviewed
wording ("a stepped move (any kind)"); it only refuses customer-Decide and capability-driven moves.

====================================================================
3. EXPECTED-RED CONTROLS
====================================================================
Linked-step packets, counted by script at the head: MOVE-S1 15, S2 4, S1 14, TESTS-1 10 = 43 entries, plus the six X14 edge
controls repointed to 0141. Every `original` occurs exactly once in its named file; every kill test file and kill title is present;
no SQL control carries a $n.
- S1 and S2 manifests are byte-identical to TRAIN-3; TESTS-1's to its branch; MOVE-S1's differs from TESTS-1's only by 0140 -> 0141.
- The six X14 edge controls and linked-move-decide-edge target 0141, the last definition of contact_decision_edge (only 0127 and
  0141 define it; no TRAIN-3 migration does). The eight X14 controls still aimed at 0127 mutate other functions, not the dead copy.
- TESTS-1 supplies the review's real C1/C2/C12 (linked-move-guard-read-set, -parent-guard-behaviour, -workflow-once) in
  linked-step-move-controls.test.ts on shard 83; the old three are relabelled Company / Epoch lock / Found by the link.
Whole repository (Move confirm F10): all 152 manifests, 1937 entries at the head vs 1912 on TRAIN-3. No entry that counts once on
TRAIN-3 fails to count once at the head; none is missing. 12 entries could not be counted on either side because their files
(apps/api, apps/web release and browser fixtures) were outside my snapshot; the port does not touch those files.
Not replayed here. TESTS-1's record says its 10 were killed locally before the port; none has run on this head.

====================================================================
4. LIMITS
====================================================================
None raised. Checked head vs TRAIN-3:
- Linked steps per move: .max(1) on both schemas, unchanged.
- CI job timeouts: same set, same count (30). Shard budget 480 s and single-file ceiling 1100 s unchanged; estimates file unchanged.
  Shard 80 = 380 s (S2's file went 300 -> 380 with TESTS-1's five added tests), shard 83 = 240 + 150 = 390 s; both under 480.
- Test timeouts: none added (S2's 1_800_000 was already on TRAIN-3). No skip/todo/only added. No S2 assertion removed; T19d's
  bare rejects became a typed match (stricter).
- CLASSIFIED 693 -> 696 (decide-edge +1, TESTS-1 +2) and expectedTableCount 241 -> 242 (linked_move_runs) are exact-match counts
  that follow real additions; CI's regen-shared --check verifies the first. The hand-reviewed unclassified list is unchanged.
- Reserved shards: 78, 81, 82 (plus 55, 67); 77, 79, 80 correctly released.

====================================================================
5. FOLLOW-UPS (none blocks)
====================================================================
F1. Gate at the train: full CI green on this head, schema check green, and an expected-red replay of the MOVE-S1, S2, S1 and
    TESTS-1 manifests. The record's Status is AMENDED / CI pending until then.
F2. Return's review files (LINKED-STEP-S2-review.md, -confirm.md, commit 04da100c6) are still only on packet/LINKED-STEP-S2. Its
    ruling said they reach main with the next train carrying a LINKED-STEP packet; TRAIN-3 and this branch do not have them, and
    the TESTS-1 record cites the confirm. Bring them in with this train.
F3. Record wording is stale above the port section: the header and claim 1 still say rung 107 (now 109); "Migration 0141 (next on
    origin/main; S2 also takes 0138)" and the Decisions line "re-declared in 0138 ... point at 0138 ... CLASSIFIED 680 -> 681" read
    as current. The S2 record on the branch still says rung 106 and "0138". Tidy when the train lands.
F4. No test names rung 109 by number: Move's unit test checks the floor by the constant, and the rung registry test names neither
    the Move reader nor 109. A wrong renumber would be caught only by whatever checks rung uniqueness in CI; not traced here.
F5. Carried, unchanged by the port: Move confirm F4-F9, TESTS-1's "Filed" (a closed parent refuses a stepped move as `stale`), and
    Return's wording items, including the comment "a 103 runtime would refuse it at review", which its review called inaccurate.

## Orchestrator ruling (2026-12-11)
MERGE. Move (with LINKED-STEP-TESTS-1) rides TRAIN-5 with the TRAIN-3 drops; the train full CI and expected-red replay are the proof.
