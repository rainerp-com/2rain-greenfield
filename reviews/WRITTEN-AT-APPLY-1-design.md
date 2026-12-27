Verdict: REVISE
0c08b1ad72677701c31bff710939399eaba1e831

Design read of `docs/execution/packets/WRITTEN-AT-APPLY-1-DESIGN.md`. By reading only; nothing was run. Short names: SVC = packages/postgres-provider/src/customization-service.ts, C = packages/customization/src, M = db/migrations.

**The direction is right.** Prove a change once, then start from the stored live release: this is the correct cure, it takes away the lockout, and against tampering it is stronger than today, because the stored design's own bytes are hashed at every load for the first time (`#loadRelease`, SVC 7286-7395, never does it). Two points must be cured first. Both have a small cure; put them in the record and go on, no second design read. The code review checks them.

## Blocking

1. **Taking off a booking rule would do nothing.** For three kinds a removal works only because the whole chain is made again. The recorded removal itself changes no design: `applyBookingRule` returns at once when `choices` is null (C/booking-rules.ts:996-999), and so does `applyBookingClass` (C/booking-class.ts:254-257). What takes the rule off is that `chainDecisions` marks the EARLIER change as retired, so the replay does not write it (C/apply.ts:753-775; booking-rules.ts:1005; booking-class.ts:267). The apply loop knows this: it goes on from a finished design only if no earlier decision moved (C/apply.ts:865-872). The design hands the earlier changes over "as history" and never applies them again, so the stored design keeps the rule.
   - Example: "Pump" may be overbooked by people who hold "Overbook Pump". The owner takes that plan off, in one set with a new field. The set publishes. The Overbook button and its permission stay active and people go on overbooking; today they are retired (`retireOverbookTwins`, booking-rules.ts:1185). The history now says "retired", so a second removal is refused as stale (996-999) and the rule can never be taken off again. At the next platform upgrade the full replay takes it off after all.
   - Changing a rule breaks too: it is recorded as remove plus declare in one set (booking-rules.ts:917-934), and the new declaration is refused because the old rule still stands (1035, 1060).
   - No comparison catches it. Draft, review and publish all start from the same stored release and agree with each other. Section 6 did not meet it: the worked cases of these kinds only declare (test/unit/customization-upgrade.test.ts:1096, 1097, 1588), and the removals are tested by full replay only (2130-2134, 2263; resource-allocation.test.ts:426-434; booking-slot-tracked.test.ts:473-487). The stored chains I could count (compile-perf, stored-reads) hold no removal at all.
   - **Cure:** a removal takes off, from the design it is given, exactly what the declaration it names put there. That declaration is in the history. It covers: the predicate on its anchors, the plan on every Hold, the Overbook action (retired, never dropped), what `growAvailability` and `saySteps` wrote, and the nine class actions. On a full replay it finds nothing to take off, so old chains keep their bytes. And one general guard in the start from a stored release: if the new change moves the decision of any earlier change to "retired" and that kind has no such take-off, refuse in words; never apply it as "nothing changed". Test (b) gets, for every kind with a removal or a later revision, the pair and the "remove and declare again in one set" (plan with overbooking, answered steps, a second role on the same unit, a class), compared with the replay.

2. **Approvals that exist already have no `approved_changes`, and the design does not say what happens to them.** Section 1 says that a change which is not in the approval "is never taken for the live one". Read literally, every company with one published change loses its history the day the migration runs: "the recorded release has a missing patch" (SVC 7960-7975) on every save and upgrade. That is the lockout this packet removes, for everybody at once. The other reading, "empty means do not ask", leaves the row "a recorded change altered with its digest" without any guard for all older changes, and an upgrade replays those bytes into permissions and money.
   - Example: a company published "narrow See cost to Office" last week. After the migration that approval holds nothing. Either the company can save nothing, or its owner of the database rewrites that change with a fitting digest and nothing notices.
   - **Cure:** the migration fills the column once for every existing approval, by the same function the trigger uses, with the rule switched off and on again as 0035 and 0037 do on this same table. Where a signed decision exists, take the digests from its terms: they already hold patch and digest (M/0301_role_choices.sql:703) and are older than the migration. If row and signed terms differ, the approval is marked for reconciliation, not filled. After that, empty is never "fine": it is refused. One test starts from a database of the base with a published change and an approved upgrade, migrates, then saves, publishes, upgrades and takes back.

## What may be built now
- Slice 1 (IDs, field types and binding versions pinned, stored changes still parse): at once, as it stands.
- The proof of a loaded release (digest of the design, every part hashed, parts exactly the manifest's list, root equal to the approval's): at once.
- "Draft it again gives a new draft", for changes and for upgrades: at once.
- The removals of point 1: at once, and first, because old chains must still give the same bytes.
- Test (b), widened as in point 1: before the switch.
- The switch in `#reproduce` and its callers: only when 1 and 2 are in.

## Answers to the seven questions
1. **What the repeated making protected.**

| Threat | What catches it in the design |
|---|---|
| Row altered in the database | UPDATE and DELETE are refused by rules for every login (M/0003:200 and after, 0004:807, 0029); the ERP's login has SELECT and INSERT only, and in a pilot no INSERT on approvals or patches (0055:253-257). So it takes the database's owner. Design, parts, manifest and root: caught at load. Change bytes: caught, once point 2 is cured. |
| Release of another tenant, company or environment | Scoped reads and row security, plus the root of this environment's own approval. Caught. |
| Bytes altered between draft and approval | The change is made again at review and at publish and must give the stored root. Caught, as today. |
| Approval of one draft used for another | The approval binds target release, root and the digest of the text that was read (0004:274; 0055:304). Unchanged. |
| Compiler or worker that changed or lies | Two separate makings. The draft and the recorded making have different cache keys, because `recorded` is part of the key (C/sandbox-step-cache.ts, `shared`). Keep it so. |
| Two publishes at once | One lock, and pointer, fence and parent are read under it (SVC 5942-5985). Unchanged. |
| An old backup restored | Neither before nor now: it agrees with itself. No loss. |

   Nobody catches the owner of the database who rewrites everything so that it agrees. The design says so openly; it was so before. Yes, the stored release is bound to what the approver saw: root, diff digest and rendered text stand in one approval.
2. **The starting point.** Parsed as strictly as a made one: the parser normalizes the stored design again and refuses a difference (canonical-model/src/normalize.ts:1323-1352), and the whole design is compiled again with the new change in the worker. The compiler profile comes from the parent (C/candidate.ts, `draftProfile`), so an older one goes on. Only the chain knows: field order, `legacy` on old fields, and the retired declarations of point 1.
3. **Upgrades.** The person sees live against result, so changed words show for the first time. A change that does not fit is reported by name and stops the upgrade (C/upgrade-replay.ts); it is not dropped. The chain from before goes on as history.
4. **Callers.** The table is complete (SVC 1822, 3550, 3695, 4463, 4496, 5251, 5998, 6007, 7864) and each gets what it needs, except where point 1 bites: drafts, sets, assistant and forms.
5. **Speed.** Better on every line of the table. Nothing new grows without a limit: the history sent with a save grows with the number of changes, as today.
6. **Tests.** (a) finds a new KIND by itself: the list of cases must equal the list of kinds, in type and in test (customization-upgrade.test.ts:2693-2707). It does not find a new branch inside an existing kind; after the cure that is no lockout any more. (b) as described would show stored and made drifting apart, but not today's real difference, point 1.
7. **Order against batch 283.** None of the six lanes touches `#reproduce`. Two real meeting points: SMART-LIST-1 (the line after `#reproduce` in `#draft`, 5271, and 80 lines in the apply loop of C/apply.ts) and TICK-ACT-1 (C/apply.ts, C/upgrade-replay.ts). Join this packet after those two, then run test (b) once over their new kinds. Their migrations take 0378 to 0380 and the base already ends at 0379: take the number at the join. The freeze on words stays until this is on main.

## Filed
- `authoredOfStored` leaves out a field and changes the order, so the parser's own proof no longer covers it. Let the worker assert at every start that its result normalizes to exactly the stored bytes, and run it there, not in the server.
- Upgrade: keep the comparison of the upgrade's list of changes with the live chain (SVC 7151-7160) at approval, when the code around it goes. The ERP's login may still insert upgrade rows (0032:79), also in a pilot. One control: a prepared upgrade that leaves out a narrowed permission is refused.
- The upgrade still applies old changes to an OLD copy with today's code, to find conflicts, and stops with CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE (upgrade-replay.ts:1005-1023). A later change that had to equal our old words can still stop an upgrade there, and a company behind on the base cannot save. Give each change its own stored parent (`#origins`, SVC 7636) instead of only the first.
- Section 6 measured fresh chains only. Add a start after an approved upgrade and one after taking back.
- The trigger that fills `approved_changes` runs on the verifier's login in a pilot, which may not read patches: SECURITY DEFINER with a fixed search path, as `staff_bind_approval`. Where two drafts gave the same release, take the one the signed review names.
- The loader accepts every supported compiler profile and never compares with today's constant.
- An upgrade prepared by older code stays in the list: `#upgrades(...).find` (SVC 1875) must pick the one with the same resulting release, and the old one must not block a new review as "another review pending".
- The design does not name tests (a) and (b) or the four controls of the brief; name them in the record.
