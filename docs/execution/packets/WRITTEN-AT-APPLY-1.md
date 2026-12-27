# WRITTEN-AT-APPLY-1 — a company is never locked out of Customize because we reworded something

Status: CODE FINAL at `e4ba7fdd9`. The read of the difference `1cb5bd3e3..e4ba7fdd9` said **ACCEPT** at `e4ba7fdd9` (`reviews/WRITTEN-AT-APPLY-1-delta.md`); the wide runs it still asked for are green, with counts under Gates
CI tier: pull request
Lane 2026-12-27, `packet/WRITTEN-AT-APPLY-1` from `packet/BATCH-281` b0d18ddb2. Critical: migration `0380_approved_changes` (number taken again at the join, after SMART-LIST-1 and TICK-ACT-1) and how a stored design is proved. Design: [WRITTEN-AT-APPLY-1-DESIGN.md](WRITTEN-AT-APPLY-1-DESIGN.md), read at 0c08b1ad7: **REVISE** with two points, both cured as ruled; no second design read.
Which blocks make this, and can a company build it itself? None: no page, block, button, role or right is made. It is how a stored design is proved, the platform the blocks run on.

**In short.** Every save, review, publish and upgrade made ALL recorded changes again with today's code. One reworded button ("onto a new Invoice") and the company could change nothing any more, the upgrade included. Now a change is proved once, when it is approved. The live, stored release is where the next one starts: its bytes are proved by their digests, its root and its changes by the approval, and only the new change is applied.

## Where this stands
Both blocking points of the reads are cured. (1) A design no platform upgrade could take: `madeAsRecorded` in `apply.ts`, inside `applyOne`, serves the applied chain and the upgrade; a booking rule or class taken off later is made as recorded, and passed over only where the base refuses it. (2) What every save settles after each member, a platform upgrade settles too: one function, `settleApplied` beside `applyOne`, called by the save and by both loops of `replayCustomizationPatches`. So a company that asks by kind can take an upgrade, and rights given by name only stay so. Nothing is running and nothing is open in this lane.

## Claims
1. **Our words may change.** With every word of ours and every starting page size changed in the design a kind makes, the next change is saved, brings only itself, and the company can still be upgraded: all 104 kinds, 31 of which write words of ours (`reworded-kinds-1` to `-4`). Kinds come from the list of kinds; a new one is there by itself.
2. **The same design both ways.** A change on the stored release gives what the whole chain made again gives, byte for byte: every kind, four long chains (188 changes), one that asks by kind, one given by name only, every removal and later revision (`stored-start-*`).
3. **A removal takes off what its declaration put there, and nothing else** (`booking-take-off.ts`, `takeOffDiaries`). One that takes nothing off is refused in words (`REMOVALS`, `apply.ts`), and so is one that would take a later change with it: a class with a block or a stage limit on it (`stillStands`: no list, the declaration is made again and compared; asked of a whole chain too, now that the class is made there). That first, then the class, passes, in two changes or one, and at the next platform upgrade; so do a restriction on Overbook before a changed plan, and one lifted before its class went.
4. **Altered rows are refused** at the next save, review and publish: the design, the design with its digest, a part, the root, a change with its digest, a waiting draft, an approved release. A change planted beside the approved one is never taken for it (`written-at-apply`).
5. **The approval keeps what it approved** (`approved_changes`, written by the database whatever the caller sent). The migration fills it once for older approvals, from what people signed; what differs waits for reconciliation (`written-at-apply-signed`).
6. **Only a draft can be out of date.** If our code gives another result by now, that draft alone is refused ("Draft it again"), and drafting it again gives a new one. The same for a prepared upgrade (`written-at-apply-upgrade`).
7. **An upgrade** loads the live release, never the old chain. The person reads our newer words in the difference. Its list must be the live design's changes, when it is approved and at every load after it. Old words of ours do not stop it (`replayOnStoredParents`).
8. **IDs stay.** `change-kinds.json` pins the IDs, field types and binding versions every kind writes, and one stored change of each that must stay readable. Rewording a word that also makes an ID is red; the writer keeps the old word as the field's `key`.

## Found on the way
- **A second lock of the same sort, cured:** the compile check on stock slips knew the stages by our words "Ready" and "Discarded" (`line-stock.ts`, `lineStock.handMove`). Rewording either would have locked every company with a stock part. It reads their IDs now. Test (a) found it.
- A retired work plan kept the two booking reads it had added. Test (b) found it.

## Speed
One more change on 63 changes and 71 record types, this sandbox (4 cores), same root both ways: after a restart 62.0 + 6.6 s, now 3.7 s; with the chain kept in memory 6.6 s, now 3.7 s; a company without changes 2.7 s, as before. The head start of a save (`readyToDraft`) has nothing left to compile.

## What changed where
`customization-service.ts`: `#live`, `#compileNext`, `#reproduce`, `#reproduceUpgrade`, `#replayUpgrade`, `#state`, `#loadRelease`, the staging of drafted upgrades (`stageDraftedUpgrades`: the first this worker makes again). New: `stored-release-proof.ts`, `stored-design.ts`, `booking-take-off.ts`. `replayInSandbox` and `stepCacheHoldsChain` (APP-SIZE-1, BATCH-257) are gone with the replay; their tests now test the compile in parts. ADR-0013 amended, row 71 rewritten with the rule for writers.
**Meeting points at the join:** SMART-LIST-1 (the line after `#reproduce` in `#prepareRequest`; the loop of `apply.ts`), TICK-ACT-1 (`apply.ts`, `upgrade-replay.ts`). Then run `stored-start-*`, `reworded-kinds-*` and `UPDATE_CHANGE_KINDS=1` on `change-kind-ids` once for their new kinds.

## Blocks that exist near this one
None is made or widened. The nearest: Customize itself, "Take back", the platform upgrade, the review and Decisions.

## Controls (`WRITTEN-AT-APPLY-1.expected-red.json`)
Permissions and company separation, one for each silent harm: `altered-stored-release-is-refused`, `altered-stored-change-is-refused`, `another-companys-release-is-no-start`, `a-publish-that-differs-is-refused`, `the-live-root-is-the-approved-one`, `an-upgrade-leaves-nothing-out`, `a-plan-taken-off-ends-overbooking`, `a-removal-without-effect-is-refused`, `a-class-is-not-taken-off-with-its-block`, `what-is-live-names-the-changes-it-came-from`, `signed-terms-decide-at-the-migration`.
Taken out: `every-kept-release-is-proved` (APP-SIZE-1). It guarded the replay of the live chain, which is gone; the first and fifth above guard what stands in its place.

## Gates
Run in the cloud sandbox on the final code, `e4ba7fdd9`, Node 22.22.2:
- Unit 7,908 of 7,908, compiler 241 of 242 and integration 484 of 486, none red at the first run (the others, 1 and 2, are skipped).
- The two new chains in `stored-start-chains` are red before the cure ("another design from a platform upgrade than from the chain") and green now. The `settleApplied` on the authoring parent (`original`) is not told apart by a test: tried once by hand with a parent, both chains give the live design with it and without it.
- PostgreSQL: `written-at-apply-upgrade` and `put-back-upgrade`, green. Control `lcr4-born-marked` (LABOUR-COST-1) follows its line: RUN, red and green again. The texts of all 8,404 are current. Types, `regen-shared --check`, and lint and format on the changed files are clean.

On `501f87810`, before that commit, by the session before:
- Unit 7,906 of 7,906, compiler 248 and integration 484, none red. Five unit and three compiler tests were red first and green when run again: seven of them need Node 22.22.2 or our zone data, or were timed beside three other runs.
- The three new cases (Overbook restricted and then a changed plan; a restriction lifted and then the class; the opened limit) are red on the code before the cure (c44f61c3c7), as the review said, and green now.
- PostgreSQL, all green: `written-at-apply`, `-upgrade`, `customization-boot-and-record-upgrade`, `-equipment-upgrade`, `-label-upgrade`, `booking-set-customize-retire`, `resource-allocation-part-1`, `customize-ready-to-draft`, `put-back-upgrade`, `staff-upgrade-settles`. Not run again on this code (green before it): `written-at-apply-signed`, `customization-live-draft-and-purchase-order`, `-live-approval-and-owner`, `-world`, `staff-review-requests`, `staff-review-recovery`, `migrations`, `application-grants`.
- Controls: the three that touch this cure RUN, red and green again (`a-plan-taken-off-ends-overbooking`, `a-removal-without-effect-is-refused`, `a-class-is-not-taken-off-with-its-block`); the texts of all 8,404 are current. The other eight ran before it.
- Types, `regen-shared --check`, and lint and format on the changed files are clean.
- Architecture: green but for tests of the lock and the containers, which this sandbox cannot run. For the orchestrator, by name. `dependency-boundaries`: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition". `repository-hygiene`: "matrix lock and legacy-process waits fail busy at their bounded deadline". `test-lock-observability`: "each derived container-bearing entry point takes the exclusive lease", "the matrix downgrades only after its last container-bearing suite", "a refused entry point has not touched its evidence", "the workspace-local contracts entry point locks before it prepares". All eight fail or hang the same on c44f61c3c7.

## Test it yourself
1. `node --import tsx --test test/unit/stored-release-proof.test.ts test/unit/stored-parents.test.ts` (10 s): each altered row, by name.
2. In Customize of a company with changes: restart the server, open Customize, save a small change. It takes one compile, however many changes are live.
3. Change a label in `packages/customization/src/apply/lifecycle.ts` (`'Status'`), restart, save again in the same company: it works, and the old label stays. Change it back.

## Filed
- Where the new base no longer carries a class that was taken off, a limit or a restriction recorded on it in between is still a conflict, as before this packet.
- **After taking back a change that added a text field to a built-in record type, no change that needs storage can be published** ("managed catalog is not attributable"): the column stays, and the search column of that table no longer matches the live design. It is so on the base too (tried on b0d18ddb2). It announces itself, but it stops the company; a lane of its own is owed.
- A condition on a booking cannot be taken off while a plan with overbooking stands on the same resource ("revision" refusal); take the plan off first. So on the base.
- A step's word on who has the unit (`keeps`) goes back to what its own change said. A step the shipped app itself brings has no such change; none does today.
- The same change drafted before and after we changed our code stands twice in the list; the older one says "Draft it again" when it is opened.
- Whoever OWNS the database and rewrites fitting rows together is not found (design, section 1). Keeping the upgrade's digest in the approval, and comparing with the signed terms, would make it harder.
- From the two code reads, not blocking: a limit on how many designs `replayOnStoredParents` makes; reworded words on the prefix of a change's own case; a long chain with a change from before an upgrade; new parts linked to a live release lock it; in demo mode a change planted before the approval is taken as history; no way but by hand out of "waits for reconciliation"; a block on the units of a class cannot be taken off once the unit is also booked by name; a draft is compiled twice, for the save and for the review.

## Decisions
- `approved_changes` is a column on the approval, not a table: the row is already immutable, scoped and read with the live release.
- A company without changes starts from the shipped design as it is written, as before, so it is no slower.
- The test that models a change of a newer version (`customization-boot-and-record-upgrade`) now alters that version's approval too: altered alone, it is an altered row.
