Verdict: REVISE
bcfaa62806f9f50357ec5c5c1e1e2ff85ab95c81

Second read of the repairs since 9b6e55f655. Git only. This is the check that remains closed to users.

## Must

A button can make another record of its own type. `document-generation.ts` lines 1060–1070 allow a return visit from a visit once it has moved on. Give the visit a once button, a link to the visit that requested it, an Undo and a cancellation from New. Make the return visit. Cancel it. The original visit can now make another in the store. The check can still say that button is used.

With Undo, `config-blocks-flow.ts` lines 604–629 ask for who made the linked visit. `config-walk.ts` lines 436–438 and 679–682 mark the new visit and its source. Lines 1453–1459 and 1475–1493 use the same key for both purposes. Line 1652 deliberately skips releasing the source when both visits have the same type. A generated visit moved on to a later stage can also be mistaken for one which already made a visit of its own.

Give these two facts separate places on each visit and follow the link back to the original. Or say this chain is not followed. Prove both replacing the cancelled return visit and making a third visit from a live second one. No migration is needed.

## What the repair does cover

With different source and target types the stage rule now matches 0308. It uses live actions, ignores self-loops, keeps a return to an active first stage and a mixed-entry stage occupied, and releases a blocked end. Both ordinary and linked moves update occupancy. Old origin survives. The new unit case checks the stage classifications. A real trace of release, reuse and undo is still useful.

A per-line button no longer marks the source used. Lack of room in the walk is treated as a limit on what it follows. The added proof writes a second part after the first press. The booking alternative now needs a definite return. The split proofs retain the calls and assertions of the earlier workflow and stock cases. I did not run them.

## Separate permissions question before opening

The prior warning is real. Migration 0217 lines 47–78 moves the holder to a different stored role key when a permission is removed. `projections.ts` lines 2803–2809 copy the excluded key unchanged. `current-policy.ts` lines 649, 981 and 1062–1079 compare full keys. `config-check.ts` lines 866 and 889 strip the versions from both. Keep an action's permission while removing another permission. A holder on version two can press when only version one is excluded, yet this check can say nobody may press.

Compare full stored keys for action exclusions when the holder version is known. When it is not known, report the uncertainty. Verify with a holder actually moved between versions. The existing case in `config-check.test.ts` lines 76–108 uses one version. This finding calls for evidence about live permissions before anyone relies on this check. It does not authorize changing grants.

## For the owner

The check reads general stage and booking declarations. It adds no database function, table, role, login or right. It can give wrong advice about a second press or a person's rights. It changes no record or posting.
