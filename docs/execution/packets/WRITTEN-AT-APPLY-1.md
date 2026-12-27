# WRITTEN-AT-APPLY-1 — a company is never locked out of Customize because we reworded something

Status: code reviews REVISE at 787b3b69a, two blocking points being cured
CI tier: pull request
Lane 2026-12-27, `packet/WRITTEN-AT-APPLY-1` from `packet/BATCH-281` b0d18ddb2. Critical: migration `0380_approved_changes` (number taken again at the join, after SMART-LIST-1 and TICK-ACT-1) and how a stored design is proved. Design: [WRITTEN-AT-APPLY-1-DESIGN.md](WRITTEN-AT-APPLY-1-DESIGN.md), read at 0c08b1ad7: **REVISE** with two points, both cured as ruled; no second design read.
Which blocks make this, and can a company build it itself? None: no page, block, button, role or right is made. It is how a stored design is proved, the platform the blocks run on.

**In short.** Every save, review, publish and upgrade made ALL recorded changes again with today's code. One reworded button ("onto a new Invoice") and the company could change nothing any more, the upgrade included. Now a change is proved once, when it is approved. The live, stored release is where the next one starts: its bytes are proved by their digests, its root and its changes by the approval, and only the new change is applied.

## Claims
1. **Our words may change.** With every word of ours and every starting page size changed in the design a kind makes, the next change is saved, brings only itself, and the company can still be upgraded: all 104 kinds, 31 of which write words of ours (`reworded-kinds-1` to `-4`). Kinds come from the list of kinds; a new one is there by itself.
2. **The same design both ways.** A change on the stored release gives what the whole chain made again gives, byte for byte: every kind, four long chains (188 changes), every removal and later revision (`stored-start-*`).
3. **A removal takes off what its declaration put there** (`booking-take-off.ts`, `takeOffDiaries`); one that takes nothing off is refused in words (`REMOVALS`, `apply.ts`).
4. **Altered rows are refused** at the next save, review and publish: the design, the design with its digest, a part, the root, a change with its digest, a waiting draft, an approved release. A change planted beside the approved one is never taken for it (`written-at-apply`).
5. **The approval keeps what it approved** (`approved_changes`, written by the database whatever the caller sent). The migration fills it once for older approvals, from what people signed; what differs waits for reconciliation (`written-at-apply-signed`).
6. **Only a draft can be out of date.** If our code gives another result by now, that draft alone is refused ("Draft it again"), and drafting it again gives a new one. The same for a prepared upgrade (`written-at-apply-upgrade`).
7. **An upgrade** loads the live release, never the old chain. The person reads our newer words in the difference. Its list must be the live design's changes. Old words of ours do not stop it (`replayOnStoredParents`).
8. **IDs stay.** `change-kinds.json` pins the IDs, field types and binding versions every kind writes, and one stored change of each that must stay readable. Rewording a word that also makes an ID is red; the writer keeps the old word as the field's `key`.

## Found on the way
- **A second lock of the same sort, cured:** the compile check on stock slips knew the stages by our words "Ready" and "Discarded" (`line-stock.ts`, `lineStock.handMove`). Rewording either would have locked every company with a stock part. It reads their IDs now. Test (a) found it.
- A retired work plan kept the two booking reads it had added. Test (b) found it.

## Speed
One more change on 63 changes and 71 record types, this sandbox (4 cores), same root both ways: after a restart 62.0 + 6.6 s, now 3.7 s; with the chain kept in memory 6.6 s, now 3.7 s; a company without changes 2.7 s, as before. The head start of a save (`readyToDraft`) has nothing left to compile.

## What changed where
`customization-service.ts`: `#live`, `#compileNext`, `#reproduce`, `#reproduceUpgrade`, `#replayUpgrade`, `#state`, `#loadRelease`, the staging of drafted upgrades (`stageDraftedUpgrades`: the first this worker makes again). New: `stored-release-proof.ts`, `stored-design.ts`, `booking-take-off.ts`. `replayInSandbox` and `stepCacheHoldsChain` (APP-SIZE-1, BATCH-257) are gone with the replay; their tests now test the compile in parts. ADR-0013 amended, row 71 rewritten with the rule for writers.
**Meeting points at the join:** SMART-LIST-1 (the line after `#reproduce` in `#prepareRequest`; the loop of `apply.ts`), TICK-ACT-1 (`apply.ts`, `upgrade-replay.ts`). Then run `stored-start-*`, `reworded-kinds-*` and `UPDATE_CHANGE_KINDS=1` on `change-kind-ids` once for their new kinds.

## Where this stands
- **Done:** claims 1 to 8 below their tests; both rulings of the design read; the migration; the nine controls written (their text matches, none has been RUN yet).
- **To do 1** (reviews/WRITTEN-AT-APPLY-1-code.md): a removal must refuse when a later change wrote on what it would drop (a block, an eligibility rule or a stage limit on a class). One general place in `packages/customization/src/apply.ts`; tests in `stored-start-removals.test.ts`; one control.
- **To do 2** (reviews/WRITTEN-AT-APPLY-1-tamper.md): `#state` compares a live upgrade's list with the changes of its source release; test and control with a planted twin upgrade in `written-at-apply-upgrade.test.ts`.
- **To do 3:** a sentence when the stored design does not convert back (`startOf`, `candidate.ts`); the design text on staff proof and evidence.
- **Then:** run the controls (`bash scripts/check-expected-red.sh --run <names>`), architecture, integration, compiler, then "CODE FINAL" and "BUILT".
- **Ran at 787b3b69a:** unit 7,900 of 7,901 (the red one, `pack-postgres-shards`, is cured by the commit after it), types and lint clean. PostgreSQL green: written-at-apply, -upgrade, -signed, customize-ready-to-draft, customization-label-upgrade, -equipment-upgrade, -live-draft-and-purchase-order, -live-approval-and-owner, -world, staff-review-requests, -recovery, staff-upgrade-settles, booking-set-customize-retire, resource-allocation-part-1, put-back-upgrade, migrations, application-grants. `customization-boot-and-record-upgrade` was red on one SQL text and is corrected, not run since.

## Blocks that exist near this one
None is made or widened. The nearest: Customize itself, "Take back", the platform upgrade, the review and Decisions.

## Controls (`WRITTEN-AT-APPLY-1.expected-red.json`)
Permissions and company separation, one for each silent harm: `altered-stored-release-is-refused`, `altered-stored-change-is-refused`, `another-companys-release-is-no-start`, `a-publish-that-differs-is-refused`, `the-live-root-is-the-approved-one`, `an-upgrade-leaves-nothing-out`, `a-plan-taken-off-ends-overbooking`, `a-removal-without-effect-is-refused`, `signed-terms-decide-at-the-migration`.
Taken out: `every-kept-release-is-proved` (APP-SIZE-1). It guarded the replay of the live chain, which is gone; the first and fifth above guard what stands in its place.

## Gates
GATES

## Test it yourself
1. `node --import tsx --test test/unit/stored-release-proof.test.ts test/unit/stored-parents.test.ts` (10 s): each altered row, by name.
2. In Customize of a company with changes: restart the server, open Customize, save a small change. It takes one compile, however many changes are live.
3. Change a label in `packages/customization/src/apply/lifecycle.ts` (`'Status'`), restart, save again in the same company: it works, and the old label stays. Change it back.

## Filed
- **After taking back a change that added a text field to a built-in record type, no change that needs storage can be published** ("managed catalog is not attributable"): the column stays, and the search column of that table no longer matches the live design. It is so on the base too (tried on b0d18ddb2). It announces itself, but it stops the company; a lane of its own is owed.
- A condition on a booking cannot be taken off while a plan with overbooking stands on the same resource ("revision" refusal); take the plan off first. So on the base.
- A step's word on who has the unit (`keeps`) goes back to what its own change said. A step the shipped app itself brings has no such change; none does today.
- The same change drafted before and after we changed our code stands twice in the list; the older one says "Draft it again" when it is opened.
- Whoever owns the database and rewrites design, parts, manifest, root, approval, signed terms and evidence so that they agree is not found; nor were they before.

## Decisions
- `approved_changes` is a column on the approval, not a table: the row is already immutable, scoped and read with the live release.
- A company without changes starts from the shipped design as it is written, as before, so it is no slower.
- The test that models a change of a newer version (`customization-boot-and-record-upgrade`) now alters that version's approval too: altered alone, it is an altered row.
