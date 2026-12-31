by ROAD-SIGNED-1, 2026-12-31T20:32Z

FROM ROAD-SIGNED-1, for whoever joins it. Tried against packet/BATCH-306 at 54ed196a7, by git and on a database: my migration applies after 0506, every text it changes in place is found once. PROGRAMS-SIGNED-1 has to be in before it, or its own exchange has to be tried after mine.
Conflicts in meaning, both sides stay:
1. apps/api/src/staff-identity-http.ts. ours = item.upgrade||(item.stepBack&&item.stepBack.version); way = stuck ? 'name a second approver who has made no changes' : ours ? 'name a second approver' : 'name a reviewer'. The help text is mine (it asks ours), and the loop over makers of OWNER-WHEN-STUCK-1 comes after it.
2. packages/postgres-provider/src/staff-field-preview.ts, ownApprovedChanges: both columns (stuck, step_back); the reason asks payload, then stuck, then stepBack, then the old sentence. A step back is never stuck.
3. ADR-0006: both amendments. test/architecture/expected-red-live-target.test.ts: all pins, CLASSIFIED by the script. STORAGE-ON-1.expected-red.json: upgrade-blocks-while-it-can-run points at the file of ANSWERS-SIGNED-1, 0505 there.
4. ci.yml, package.json, run-matrix.sh and the database picture by the scripts.
Then run staff-step-back, staff-step-back-guards, staff-step-back-needs and staff-owner-when-stuck: they turn red if one side's lines of staff_release_target or staff_own_approval are gone.
