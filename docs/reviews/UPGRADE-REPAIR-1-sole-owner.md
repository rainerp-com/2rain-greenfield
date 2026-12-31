# Read of SOLE OWNER UPGRADE of UPGRADE-REPAIR-1 at 67ad84eb02, by a reader who wrote none of it

ACCEPT WITH MUSTS

I found no way for somebody who must not approve to get through in the real sign-in. Three things should change before 0448 lands, because a landed migration can only be corrected by another one.

**MUSTS**

1. **The SQL does not prove "exactly the live changes, and nothing else".** It proves none fewer and none altered. It does not prove their order, nor that nothing is added.
   - **Order.** 0448 lines 46 and 56 compare two unordered objects (`jsonb_object_agg`).
     - Scenario: the runtime login may insert upgrade rows (0032). It writes a twin row beside a prepared upgrade, with the same source and result and the list [B,A] instead of [A,B]. This is the attack `test/helpers/planted-upgrade.ts` already builds, there with a shorter list.
     - The terms join (0301, `staff_release_terms`) names no upgrade ID, so it can pick the twin, and the new check says yes. Go-live (`#activate`) does not compare the list again.
     - Afterwards `#state` compares in order (customization-service.ts, about 8990-8998) and refuses every later design change: "the live upgrade does not carry the changes of the design it came from".
   - **Something added.** `staff_release_terms` also lists every change whose `resulting_release_id` is the new version. `staff_upgrade_replays_live` looks only at `patchIds`, so a drafted, never approved change tied to that release passes and stands in the terms the owner signs. `staff-second-approver.test.ts` 575-605 already builds this row. The design inserter (0301, about line 590) refuses the same overlap.
   - **How bad.** It needs the runtime login. Foreign content cannot get in this way in the real sign-in: the worker remakes the upgrade and compares list and root before putting it up (`#reproduceUpgrade`, 8092), and only the verifier login may insert the preparation (0207). The twin risk existed before with a second approver. But the order, the comment in 0448 and ADR-0006 all say "exactly" and "nothing else", and that is not true yet.
   - **Cure.** `live_changes` returns an ordered array (by fence, then place in the list), compared directly with the array of `approved_changes`. Add `AND NOT EXISTS` a change whose `resulting_release_id` is the candidate. One test for each.

2. **The page names the wrong way to get a second person.** 0448 line 98 ends "name a reviewer", and staff-identity-http.ts 305-310 adds "Invite the person on Staff first, then name them a reviewer here on Decisions."
   - A design reviewer may never approve an upgrade (0192, `staff_customize_approver_authority`, about 243-249; also said in 0200).
   - Scenario: she invites Sam and names him design reviewer. Sam is not offered the version, and she reads again that she is the only one. The right button is "Name second approver".
   - The same holds today for a company that already has a design reviewer: the owner approves the version alone and reads "You are the only person who can approve changes", which is not true there.
   - Cure: for an upgrade, end the sentence with "name a second approver", with matching link and help text (the page cuts the sentence by a fixed pattern, so change both). Say in ADR-0006 that a design reviewer does not count for a new version. Test it with a reviewer present.

3. **Two people who both made changes: nobody can approve, and the owner is told the other one can.** "Could somebody else approve" (0209, `staff_design_approver_rows`) asks only for the right to approve, not whether that person wrote something in it. For a design that was enough, because every change was the owner's. For an upgrade it is not.
   - Scenario: the owner names Sam second approver, and Sam makes one change that goes live. At the next version Sam is refused as an author of a replayed change, and the owner is refused because Sam counts.
   - The deadlock existed before. New is the sentence (0448 lines 106-109): "someone else can now approve changes, so this change waits for them to approve it on Decisions". The ways out are a third approver, or removing Sam as approver and approving alone.
   - Cure now: a truthful hint for that case (the page already shows `HINT`): everybody who can approve here made a change that is in it, so name another approver.
   - Who should decide in that case is a question for the owner. His three terms do not cover it, so do not widen it without his word.

**SHOULDS**
- docs/operations/staff-signin.md line 162 still says "Platform releases and upgrades always need a second full approver".
- ADR-0006 lines 112 and 149 still say upgrades are unchanged and "Follow-up, not built"; point both to the new amendment.
- The button says "Approve my own change", the Builder heading "Changes approved by their own author", and the Decisions row is titled after the company's own old changes. For a new version all three mislead.
- The history says "the only person who can approve", in the present tense. Once a second approver exists it reads wrongly: "could approve then". It gives no name (the approval row has it).
- If all live changes are by people who left, the owner approves in the ordinary way, as before: no sentence and no record that nobody else checked. Say so in the ADR, or show it there too.
- The row trigger's new check (0448 lines 136-137) has no test or control: removing it turns nothing red.
- The changed conditions in staff-decisions.ts and customization-service.ts are never used by an upgrade in a test. The maker is the runtime, so the older condition already lets it through.

**CHECKED AND RIGHT**
- **Who.** The owner's seat, no AI employee, no workflow robot, a person in recovery counted, invited and suspended people not, all through the unchanged `staff_sole_owner`. Two owners: each counts for the other if they may approve.
- **Same answer everywhere.** Review, press and verifier use one function under the approver lock. The row asks again for the seat, nobody else, and the replay. A second approver after the press makes the decision "not applied", for good (0276 kept that branch).
- **What goes through.** Refused: a changed text, a missing change, a drafted or stepped-back change in the list, one of another environment, an upgrade whose source is no longer live. If the live release moves, the terms are gone, because pointer and fence are bound. `live_changes` follows the same path as `readCustomizationLineage` and gives no answer where an approval is unclear. By reading, a second upgrade on top of a first one works.
- **Platform release that is no upgrade.** Untouched; it is the kind `release`.
- **Old rule.** The newest earlier versions of both replaced functions are those of 0209. I compared them line by line and every difference is meant. Owner, search_path, SECURITY DEFINER and rights are as before; the three new functions are closed to everybody but the owner role.
- **Record.** The digest covers `ownApproval`; the departures of the last 30 days are carried for upgrades.
- **Controls.** All re-pointed ones still prove their claim, and `sole-owner-no-upgrade` says the new rule. Controls still naming 0209 mutate functions that were not replaced.
- **ADRs.** Both quote "Yes, allow it" and the terms correctly; only the "nothing else" claim goes too far (must 1).

**CLAIMED, NOT SHOWN BY THE TEST**
- The press uses a session written by SQL and a direct call, not a passkey in a browser. The Decisions list, link and button are not opened for an upgrade.
- "Somebody who left" is an author ID overwritten in the database.
- No test for: a second upgrade after a first, a stepped-back chain, a design reviewer present, a person in recovery, or an upgrade with answers.

**LANDING**
- It needs slice 1: the test uses `shipped-version.ts` and the notice. The SQL needs nothing from 0447; only the shared manifest, packet record and suite lists touch. Renumbering is safe if the manifests that name the 0448 file move with it.
- By the lane's own record, `expected-red-live-target` is red on the base because of three BATCH-296 controls, so it cannot be green until those are classified.

**NOT CHECKED**
- I ran nothing: no test, database or type check. All of this is from reading.
- The commit after this one (SLICE 1b, ba087e03ac), and slice 2's answers beyond the few lines here that mention them.
- That a later appointment or removal voids a stored approval of an upgrade: I read it in ADR-0006 and a test, not in the kernel.
