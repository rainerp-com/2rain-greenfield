Verdict: ACCEPT
19f8ace305b335d0cfdbba4f4617cf2cb65e88a6

Independent Git read of ROAD-SIGNED-2-open against 0ec2b008cc964834e4398f079f76d2109083dd6c. This verdict covers the opening on its own base.

## Must

None left. The base carries ANSWERS-SIGNED-1 and both parts of ROAD-SIGNED, including the corrections from their joins. The records of batches 306 and 307 identify their independent reads. Migration 0512 is free on this base. It removes only the two upgrade_answers_closed triggers. The snapshot removes the same two rows. Nothing rewrites the approved 0511 functions.

staff-owner-answers.test.ts now checks for the absence of both stops before exercising the real approval path. The owner is refused while a separate approver is eligible, then the exception is recorded, then eligibility is checked again. staff-sole-owner-upgrade.test.ts restores both stops for the closed case. The guard tests also set up their own closed case. The obsolete control on the removed trigger is gone and the classified count drops by one. The control on the retained 0490 function remains.

## Should

At the later batch join, 0512 already belongs to standing stock. Renumber this opening after the last base migration and update both packets and the sign-in guide. Keep the reduction of one in the joined classified total and regenerate the snapshot. Run the owner, closed and second-approver cases on that join.

## For the owner

A designer who can read every affected type may answer a proposed upgrade in the real sign-in. Someone else approves by passkey. An owner can approve their own answers only when no other approver can. A mistaken omission can hide saved information until a step back. The opening adds no database function, table, login, role or user permission. No named page, trade or record type is added.

Each of 10,405 control originals in 879 manifests occurs once and all named test files exist. I also checked the 16 remaining entries of the changed manifest against their case names. I ran no tests or controls. The full run remains a separate requirement.
