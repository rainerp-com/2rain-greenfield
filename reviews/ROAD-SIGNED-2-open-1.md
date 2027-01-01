Verdict: REVISE
aa0f666876ecf5d94e61dc6839c916d3e54ddfd2

Git-only read of the opening from b4a598ed739f161f4df24c5d0e9983597f3f20df against the joined road in 307 and BATCH-309 at 30e624832f.

## Must

The opening drops both upgrade_answers_closed triggers. The owner approval test in staff-owner-answers.test.ts lines 143–145 drops them again unconditionally. It will stop before the owner can approve. Remove those test drops so the test exercises the database as opened. The closed test in staff-sole-owner-upgrade.test.ts line 65 recreates the triggers with ANSWERS_SHUT.

Use a free migration number after the joined migrations. 0501 already belongs to file_missed. Keep the fixes in the 307 version of the road and carry only the opening. The decision for this opening requires ANSWERS-SIGNED-1 and both parts of ROAD-SIGNED to have passed and landed on main first. The fixed main I saw at 3a0a9fa8be did not yet contain all three.

## Should

Update the packet's later paragraph that still says this opens later, the sign-in guide and migration number together. Regenerate the joined schema snapshot and reduce the live classified count by one from the joined count. The removed control answered-before-the-sign-in can no longer trip a trigger that the closed fixture itself recreates. Keep the control on the function of 0490. Prove the owner path with the open default and the guarded path with the closed fixture.

## For the owner

The opening removes the two stops on customization_upgrades and release_approvals. It adds no function, login, right or table. A signed-in designer who can read all the affected types can answer a change in the new version. Another person approves with a passkey, or an owner can when nobody else can approve. A wanted change left out in error can hide data until a step back. No record type or page is hard-coded. I ran no tests.
