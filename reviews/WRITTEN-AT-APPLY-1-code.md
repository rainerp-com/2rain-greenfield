Verdict: REVISE
787b3b69a7045a88e7ae3a0704ec5d7818bf213f

Code review, difference b0d18ddb2..787b3b69a. Read with git only; no test was run. The direction is right and nearly all of it is well built. One blocking point, in the removal of a reservable class. The rest is filed.

## Blocking

**1. A reservable class can now be taken off while a rule still stands on it. The rule goes with it, cannot be set again, and the next platform upgrade is stopped.**
`packages/customization/src/booking-class.ts:255-260` (the removal goes straight to `takeOffBookingClass`), `packages/customization/src/booking-take-off.ts` (`takeOffBookingClass`, drops the nine operations with everything later changes wrote on them), `packages/customization/src/apply.ts` (the "takes nothing off" guard does not see it: something was taken off).

Before, all changes were made again without the class. The rule then found its class gone and the save was refused: "The booking of Equipment type carries the rule that blocks Equipment. Remove that rule first, then remove the booking." (`booking-rules.ts`, the anchor check; `test/unit/unit-down.test.ts`, "removing the class that carries a member block is refused"). That refusal lives only in the making of the RULE. From the stored release the rule is not made again, so nobody asks. The old test stays green because it still makes the whole chain.

Example A (a unit that is down). A rental company reserves by "Equipment type", its units are "Equipment", and "In repair" blocks a unit. The block is written on the class's operation (`memberBlocks`). Later the order also books Equipment by name, and the owner takes the class off.
- The save is accepted. The block is gone, and the database reads it from that operation only (`0131`, `booking_block_operand`), so a unit in repair can be booked by name. The review does show one line, "Removes the status block on Equipment", but the owner did not ask for it.
- It cannot be set again. The page offers a new rule, but the history still holds the old one, so `applyBookingRule` refuses it (`prior?.choices`). It cannot be removed either: `draftResourceBlock` finds no current rule.
- The next platform upgrade makes the whole chain on the new base, without the class. The rule finds no anchor there, and the stored parent does not help, because the conflict is on the new base. The upgrade is refused every time. That is the lock this packet is to end.

Example B (booked at quote). A class role is limited to the stage Reserved (`limitBookingStates`, as in `rental-discovery-steps.ts` S13b). The class is taken off and declared again. Its Hold comes back without the limit, so quotes book units; a new limit is refused with "already has a booking rule".
The same holds for an eligibility rule on the class's Hold.

Claim 2 of the record ("every removal both ways") does not see this: `stored-start-removals.test.ts`, "a reservable class", takes off a class with nothing on it.

**Cure (one).** In `applyBookingClass`, before `takeOffBookingClass`: refuse when an earlier change that still stands (declared, not itself taken off) rests on one of the class's operations or slots: a block rule by its anchors, an eligibility rule by its hold, a stage limit by its slot. For the block use the sentence that exists; for the others, name what stands and say to remove it first. Do the same inside a set, where removing the rule before the class must pass. A form that needs no list: compare each operation about to be dropped with what the declaration itself wrote, and refuse when they differ.
**Test.** In `stored-start-removals.test.ts`: class with a block, class with a stage limit, class with an eligibility rule. Taking the class off is refused from the stored release AND from the whole chain; rule first, then class, is accepted both ways. This is bookings, so one control: without the check, "the class was taken off with its block". No new design read is needed.

## Question 1: my design points

| Point | State | Test that fails without it |
| --- | --- | --- |
| Blocking 1: a removal takes off what it names | Cured for the block, the plan with overbooking, eligibility, and a class with nothing on it. **Open for a class with a rule on it** (above) | `stored-start-removals`; controls `a-plan-taken-off-ends-overbooking`, `a-removal-without-effect-is-refused` |
| Blocking 2: approvals from before | Cured: filled once from the signed terms; what differs waits for reconciliation | `written-at-apply-signed`, control `signed-terms-decide-at-the-migration`; `written-at-apply-upgrade` (a company as the migration finds it) |
| Stored design converts back to its bytes | Cured, asked in the worker at every start (`candidate.ts`, `startOf`) | No test of the refusal itself; every kind passes through it in `reworded-kinds-*` |
| An upgrade's list is the live design's | Cured (`#reproduceUpgrade`) | control `an-upgrade-leaves-nothing-out` |
| Old words never stop an upgrade | Cured (`replayOnStoredParents`) | `stored-parents`, `written-at-apply-upgrade` |
| A stale prepared upgrade stands in the list | Cured: newest first, the first that is made again is staged | Approval of the stale one is refused and ours is found (`written-at-apply-upgrade`); I found no test of the staff worker's order with two prepared upgrades |
| Work after an upgrade and after taking back | Cured | both database tests |

## Questions 2 to 7, short

- **Callers.** Reload of a draft, the review page, the staff request and approve use `#reproduce`: one change on the live release, root compared. Saving uses `#live` and `#compileNext`. Publish and taking back load the stored release. Sets keep their member sections. The assistant, company rules and programs come in through the same save. Each gets what it needs. Only a platform upgrade still makes the whole chain, as it must. No other use found.
- **Removals.** In a set with its own new declaration: right for the class and the plan, both tested. A plan taken off under a work plan is still refused (hours are needed). A bookable resource with a role on it is still refused by name. I found no removal refused that used to work.
- **Test (a)** covers a new kind by itself, because the case list is held to the list of kinds, and it catches a compile check that reads our words. **Test (b)** covers each kind and its prefix by itself, not a removal with something on top; that is how the point above got through.
- **Upgrade.** The person reads the newer words in the difference. A draft that waits for a second person is refused as not reproducible, its request is closed, and saving it again gives a new draft.
- **Two at once, two companies.** The lock, pointer and fence are unchanged. Every read is by company and environment, and `proveStoredRelease` asks both again.
- **Way back.** The older release does not start on the migrated database: `runMigrations` refuses a migration it has no file for. So it is a fix forward, or the backup from before. This is so for every migration, but here even an older version made to start would make every chain again and lock a company whose stored words differ. The record should say it in one line.
- **Speed.** One compile for each save, whatever the length of the chain. Hashing the parts is repeated several times in one save; small beside the compile.

## Filed

1. `replayOnStoredParents` compiles the whole upgrade once more for each change that stops, inside the company's lock. On 88 changes with many old words that can be many compiles. A limit, or giving all later parents after the third stop, would hold it.
2. `startOf` throws a plain error when a stored design does not convert back. The person would read an internal failure and the company could not save. It should be a Customize refusal that names it.
3. Test (a) changes our words after all changes of a case are made, and the next change is always one text field. A change that finds an earlier part by OUR word when it is applied (as `line-stock.ts` did in the compile) would not be red. Applying the case's own change on its reworded prefix would show it.
4. The four long chains hold no change drafted before a platform upgrade (another base), and no removal. The one database test covers a single save after an upgrade.
5. A block rule on a class's members cannot be taken off by the page once the same record type is also booked by name (`bookingRuleTargets` then looks for the unit's block only). So on the base; with the cure above the class then cannot be taken off either. A small lane of its own.
6. The comment in `sandbox-step-cache.ts` says a server compiles a draft once for save and review. The key holds `recorded`, so it is twice.
7. The record still says GATES.

## For the join

Seen at SMART-LIST-1 5cdb04474 and TICK-ACT-1 647e818d2 (which already holds BUTTON-ACTS-1 and SMART-LIST-1's part).

- **`packages/customization/src/apply.ts`, the member loop.** Theirs: `settling = settleEngineParts(...)`, `settledMembers.push(...)`, then `applyOne(settling.patch)` or its refusal. Ours: `standing` is taken before `applyOne` and compared after `outcome`. Order: settle, take `standing`, apply, refuse on `outcome`, compare `standing`.
- **Same file, before the loop.** `givenBefore = givenSources(authored)` stands beside `waitedBefore`. Keep it there: with `held` the loop always reaches the last change, so the fallbacks that call `applyCustomizationPatches` again without `held` (three of ours, one more of theirs at `gone.length && !givenBefore`) are never reached. If one were, it would apply every change again on the live design. Safest: pass `held` on in all four.
- **`REMOVALS`.** The two lanes add no kind that is passed over. After the join, check any new kind that supersedes an earlier one; without an entry its removal is refused.
- **`customization-service.ts`.** In the save, `preparePatchForRecording` becomes `recordedChange`, right after our `#live`. The second making for `withEngineButtons` calls `prepareOnce` again: keep it on `#compileNext`. `withEngineButtons` needs `prepared.live`, the parsed live release; ours is `#live`'s result. In `#prepareRequest` the line after `#reproduce` becomes `recordedChange(stored, parentDefinition)`, and must give the stored bytes back from the LIVE design as an older version worded it: add one engine button to the case of `written-at-apply`.
- **`upgrade-replay.ts`.** Only theirs changes; no overlap.
- **Migration.** Theirs take 0378 to 0380. Ours gets the next number, also in `test/helpers/before-approved-changes.ts` (`MIGRATION`), the control `signed-terms-decide-at-the-migration` and the comment in `#prepareReplay`.
- **After it:** `stored-start-*`, `reworded-kinds-*`, `UPDATE_CHANGE_KINDS=1` on `change-kind-ids`, the three `written-at-apply*` files and `unit-down`.
