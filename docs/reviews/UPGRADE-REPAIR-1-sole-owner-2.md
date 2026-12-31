# Second read of SOLE OWNER UPGRADE of UPGRADE-REPAIR-1, at 0872f23360 and 898ef1de6e, by the same reader

ACCEPT WITH MUSTS (one, words only; no migration, no new ruling)

Read at 0872f23360 and at the tip 898ef1de6e. All by reading; nothing was run.

MUST
1. The 3a sentence is true, but nobody gets to see it.
 - Scenario: the owner and the only second approver have both changed the design, which is ordinary. `staff_review_choices` (0276) swallows every refusal, so a new version neither may approve is missing from both lists. Decisions says "No decisions available." (staff-identity-http.ts:94). Customize says "Whoever may approve it finds it under Decisions" (customize-upgrade-answers.ts:22).
 - The sentence only comes to an owner who types the preparation ID by hand, and I found no page that shows that ID. The company stays on its old version and is sent to an empty list. ADR-0006:185 ("The page says so") and staff-signin.md:162 claim more than happens.
 - Smallest cure: add to the `waits` notice something like "Whoever made one of your changes cannot approve it, except an owner when nobody else can approve. If nobody finds it there, name another second approver who made none." Adapt upgrade-stands.test.ts:58 and make both documents say where it stands.

1. THE MUSTS, EVERY WAY IN
 - Must 1 is cured. Review, press and verifier ask through `staff_release_target`, the row through its trigger, and all use the same `staff_upgrade_replays_live`. Both sides are lists of the same two keys, compared in order.
 - Several upgrades: the walk takes the last upgrade's whole list and stops at its base. Later changes have higher fences and follow it.
 - Step back: only forward activations from the parent revision count, with falling fences. An upgrade prepared from a release that is no longer live is refused.
 - Same fence: the approved order is kept (`place`). A set of changes is one patch, so nothing can get mixed up.
 - Must 2 is cured: sentence, link and help say "second approver", and a test has a design reviewer present. Must 3a: see above.
 - Rightful owner refused? Only in rare cases, always on the safe side: an older approval marked unclear (0390), or an approval outside the staff sign-in where two drafts gave the same release.

2. IS 3a SAID ONLY WHERE TRUE? Yes.
 - A design reviewer is not counted for an upgrade. A third approver without changes switches it off. Somebody in recovery with a change counts, rightly; without one, the recovery sentence comes, but it speaks of "your own change".

3. THE WORDS fit. The design keeps its sentence, link and button; the upgrade has its own sentence, link, help, button, row title and heading. The history ("approved on ... by the only person who could approve it then") stays true later.

4. NEW HARM, CONTROLS
 - I found no new harm in the cure.
 - All 16 controls on 0447 and 0448 find their text exactly once at the tip; the two rewritten ones keep their block ends balanced. `upgrade-nothing-beside` and `upgrade-row-asks-again` fit their claims and name the right failing assertion.
 - Everything in ruling 4 is there: the Decisions test in a browser, the second upgrade, the reversed twin, the drafted change beside it, both ADR points, staff-signin.md.

5. CAN 488543ba99..898ef1de6e LAND AS ONE PIECE? Yes, once the must is in, and only as the whole piece.
 - 0872f23360 cannot land alone: its snapshot already holds the 0447 functions that only 898ef1de6e brings. At the tip the snapshot's function bodies match both migrations.
 - A trial merge with BATCH-296 (c110f6b0bc) conflicts in one place: `CLASSIFIED` in expected-red-live-target.test.ts, 2960 against 2952. By arithmetic it becomes 2959 (seven new controls); the test must confirm it.
 - BATCH-298 also uses 0447 and 0448. Whoever lands second renumbers the control lists, ADR-0006:160, ADR-0081:459, the packet records and the code comments too.
 - The new tests' groups 910 to 915 are in ci.yml, package.json and run-matrix.sh.

SHOULDS
 - Press overtaken by an approver who made a change himself: the receipt still says someone else can now approve.
 - Recovery sentence for an upgrade: "this new version" instead of "your own change".
 - staff-sole-owner-upgrade now also opens a browser and ships a second version, but its estimate is still 240 s: measure it.
 - A test with a change of the company between two upgrades; today that order is only read.

NOT CHECKED: no test, control, database or type check was run. In the trigger and SLICE 1b I only skimmed the last commit's changes; the two last trigger musts are yours to confirm. BATCH-297 to 299 were not trial-merged.
One thing about the rules: the trial merge (`git merge-tree --write-tree`) left a few unreferenced objects in `.git`. No branch, index or file changed; git clears them itself.
