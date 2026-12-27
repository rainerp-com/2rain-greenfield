# ROLLBACK-DRIFT-2 — after taking a change back, every company can go on

Status: BUILDING (slices 1, 2, 3 in; 4 and 5 open)
CI tier: pull request

## Where this stands
- Done: slice 1 (a1bc7d4e4 merged), slice 2 (date-time field, link), slice 3 in the storage checker (a choice or stage taken back; a list that lost several choices and then its field).
- Next: slice 3 through Customize (what a record holding the choice taken back shows and may save); slice 5 (a busy table counts as a failure: `customization-service.ts`, `RECONCILING` becomes `CUSTOMIZE_ACTIVATION_FAILED`); slice 4 (choice label, link target, date meaning); controls; ADR-0011.
- Ran on the slice 1 merge: module-storage-revise-after-refusal 8, -failed-leftovers 5, -undecided-review 7, -in-flight-guard 16, -past-go-lives-cost 1, -after-roll-back 11, -go-live-lock-wait 3, customize-after-roll-back 1, all passed.
