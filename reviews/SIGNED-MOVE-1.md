Verdict: REVISE
5d8fd61fe2d034767afe9f76dd26cef9ead342ab

Round 2. Read: the eight own commits after e8aa77fbd, both merges (6ee09379f, 89d9cc945) and the whole guard path again on the joined tree. Nothing was run.
In short: round 1's B1 is closed at its cause and well tested. The migration is byte-identical to round 1. One new blocking defect, older than this
round: the waiting move can itself change the signed terms when its values are declared through an approval. The fix is one condition.

## Blocking

### B1. A move that waits for a signature can change the signed record in the same press, when an approval asks for the values
`packages/compiler/src/documents.ts:727` refuses only `move.argumentFields`. A move's values can also be declared on its approval:
`transition.approval.argumentFields`. The same press writes both kinds (`move-approval.ts:326`: `transition.argumentFields ?? transition.approval?.argumentFields`).
`requireApproval` writes the second form (`apply/approval.ts:207-212`), and the assistant is told to use it
(`ai-draft-kinds.ts`, requireApproval: "the values the requester enters for review and the approved move writes"). `applyGuardMove` does not look at it either.
Scenario: Order Form, Quote -> Accepted, "Accept" waits for the signature. The owner then drafts "Accept needs an approval, and the person asking enters the
Price". Every check passes and the release goes live. The customer signs a PDF that says 1,000. Staff ask to accept with Price 1,200, a colleague approves
(or the asker does, with requesterMayDecide), and Accept is pressed. In `prepareMutationOnClient` the guard reads the STORED row (Price 1,000, `patch: {}`), so
it says signed. The same UPDATE then stores Price 1,200 and the state Accepted. The record is accepted on terms nobody signed, and is now locked there.
Only "record changed since" in the Signatures section hints at it. The approver read "refused until signed on a document made from the record as it is then".
The request keeps the asked values off the record (`stagedInput`) and must match the stored revision, so neither asking nor approving ends the signature.
The code's own rule ("a move that waits for a signature changes no field itself") and the refusal for the other spelling show that this is a hole, not a choice.
The record does not list it: N3 there speaks of a LATER action. The customer-decision check beside it refuses `transition.approval` altogether.
It also shows when the approval is taken off: the values move to `argumentFields`, and that release is then refused.
Fix: refuse `move.argumentFields || move.approval?.argumentFields` in `signedMoveRefusal`. An approval without values stays allowed. Better also a plain
sentence from `applyGuardMove` and `requireApproval`, whichever comes second.
Test that catches it: in `signed-move.test.ts`, chain `[whole, requireApproval {entity, action: 'Accept', argumentFields: [the name field]}]` must be refused by
`compileDocuments` with "cannot also change fields of the record"; the same without `argumentFields` must compile; and approval first, guard second, is refused too.
Add an expected-red control that takes the new half of the condition out.

## Round 1, point by point
- **B1 closed.** `addDocumentDeclaration` no longer locks anything. The limit is written by `settleSignedTerms`, called only when a rule is added, a stage is added
  to a type with such a rule, or a slot with rules is retired. Retiring needs each waiting rule named, removes it and lifts the limit; a rule left out is
  refused in Customize and again by the compiler. The limit lives in the release and not on the records, so it holds and lifts for existing records in any stage;
  the database test does this with one Offered and one Accepted record.
- Where the limit holds: `signedStates` is right for every shape I tried. The reached stage is always closed, each stage after it is closed, the first stage never is.
  The one open stage "after" is one also reachable before signing that leads back to the waiting move, where the record waits again (true by the binder's rule
  that every move into the state is bound). If such a stage also has another exit, that exit was open without a signature from the start.
- An edit rule for another reason (lines, counted record, customer decision) is one plain comparison and is kept, also on retire. The
  booking-stage limit has the same any-of shape, but it is written on booking operations only, never on the record's update, so the two cannot be confused. A customer decision narrows the wider limit.
- Edit, link change, line create/change/archive/restore, board, bulk edit, assistant and workflow all read the same update precondition, and the evaluator handles
  "any of". `editableStates` reads the new shape by its values, so the customer-decision check is not weakened.
- N1, N2 closed in words. N3 to N5 are written as owner choices; N3 needs B1 above.

## Ways to move without a valid signature
None found. Every generic move goes through `prepareMutationOnClient`; a linked step runs the same guards and may not move a type with a sign link (M11).
Capabilities, posting engines and the customer's Decide link are closed at compile, and batch 253 changed neither `workflows.ts` nor `documents.ts`.
Void, a void beside the move, another slot, record, company, a changed record or printed line: refused, as in round 1. Older document version: refused, unless its
revision and lines equal the stored ones. A move without values runs no calculation, so a saved calculation cannot change terms in the press.
An approval on the move is consumed first and rolls back with the refusal.

## Migration (0231 here)
Same bytes as in round 1. `signature_record_lines` compared by text with 0138, still its last definition after 0230: one expression differs. The functions it calls were last
defined in 0007, 0048, 0060 and 0124, so batches 251 to 253 changed none of them; no open packet branch redefines `signature_record_lines`. Grants, search_path, VOLATILE and lock order (record, then obligation) unchanged. No new grant.

## Not blocking
- `noLongerWaitsWords`: "a person can press it with no signature" is false when the same action also waits for a second slot. Say it only when no other
  signature rule holds the action. The direction is safe.
- The retire form always promises "The review says in which stages X can be edited again". For a type with lines or a customer decision nothing changes and the review
  says nothing. The record's step 3 repeats it.
- The new `anyPredicate` limit has no test for a two-stage type (one editable stage). By reading the shape survives normalizing, so the approver is told.
- `signed-move-limit-stays`, `-slot-freezes`, `-later-state-open` and `-freeze-untold` are unit controls; the database test covers the first two claims as well.

## Controls
All 13, and the two re-pointed ones, remove what they name; each `original` occurs exactly once at this tip (counted). The re-pointed ones keep their mutation.
Four SQL controls were not run again on the joined tree; the SQL text is unchanged.

## Merges
6ee09379f: by hand only the union of lists, the file name of the migration, the three evidence paths and the classified count. No product rule changed.
89d9cc945: no hand edits. No earlier test, control or limit weakened.

## Join notes
- 0231 is also DOC-GRANTS-1's number; the record asks for 0237. Rename the file and re-point eight entries (S2, S3, and the six SQL ones here), then rebuild the snapshot.
- CONTRACT-DRAFT-1 and BOOKED-STAGES-1 still carry the older `0227_signed_move_guard.sql` and the old lock in the slot (`apply/document.ts:172` there); they must take the fixed tip, not this one.
- Rung 144 and shard 203 are provisional.

## Not verified
Nothing was run. B1 above is by reading: no check that refuses it was found in the guard binder, `move-approvals.ts`, `documents.ts` or Customize, and existing tests show
that an approval with values compiles by itself (`x30-approval-block.test.ts`, X19). Test counts and control results are the lane's.
