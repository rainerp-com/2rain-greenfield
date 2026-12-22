Verdict: ACCEPT
9a8c86da4f362a60fbe2379212cce9ed171cd200

Round 3. Read: the one commit after 5d8fd61fe (four files) and every place where a press can write a value on the moved record. Nothing was run.
In short: round 2's blocking defect is closed at the cause. Nothing blocks. The sections under "Round 1, point by point" are from round 2 and still hold.

## Round 2's B1 is closed (values asked for with an approval)
`documents.ts:728` now refuses `move.argumentFields ?? move.approval?.argumentFields`, for every action the rule holds. These are the only two spellings:
- `compiledApprovalBindings` (`move-approval.ts:326`) reads exactly these two, with the same `??`, and refuses a move that declares both. The compiled input of a move
  has fields only when that gives a list (`projections.ts`, `writesFields`); the gateway refuses any value outside it.
- The move's UPDATE writes the state plus the prepared values and nothing else. Without declared fields the prepared values stay empty: calculated amounts, looked-up
  prices, quantity entries and the re-derive of lines are not in the move's compiled input; saved calculations return early (one that reads the state is refused at
  drafting and approval); a document number given "at a move" belongs to an open item's issue, which is an engine action and cannot carry this rule.
- "Save, then move" in one gesture saves first, which raises the revision, so the guard refuses. A linked step writes another record, outside this record's own tree.
- The check runs on the whole package at every compile, so it holds whichever came first, and also when the approval is changed later or the release is replayed.

Test and control are genuine: the approval with a value is refused after and before the rule, with the full sentence, and an approval without values is admitted.
The control removes exactly the new half; its `original` occurs once; the mutated text gives "admitted", which is what it expects. The old half stays covered by nothing
of its own (it was so before; the same line, one more assertion would do). The classified count does not change, because it counts migration entries only.

Nothing correct is refused: an approval without values, a named approver and "the asker may decide" all pass. An action that asks for a value the document does not
print (for example "received by") is refused too, as it already was for the first spelling; the sentence says why, and the value can be entered on another action.

Small: the record's Controls line still says 13 (now 14), and its claim block names the older head.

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
- N1, N2 closed in words. N3 to N5 are written as owner choices.

## Ways to move without a valid signature
None found. Every generic move goes through `prepareMutationOnClient`; a linked step runs the same guards and may not move a type with a sign link (M11).
Capabilities, posting engines and the customer's Decide link are closed at compile, and batch 253 changed neither `workflows.ts` nor `documents.ts`.
Void, a void beside the move, another slot, record, company, a changed record or printed line: refused, as in round 1. Older document version: refused, unless its
revision and lines equal the stored ones. A move without values runs no calculation, so a saved calculation cannot change terms in the press.
An approval on the move is consumed first and rolls back with the refusal.

## Migration (0231 here)
Same bytes as in round 1. `signature_record_lines` compared by text with 0138, still its last definition after 0230: one expression differs. The functions it calls were last
defined in 0007, 0048, 0060 and 0124, so batches 251 to 253 changed none of them; no open packet branch redefines `signature_record_lines`. Grants, search_path, VOLATILE and lock order (record, then obligation) unchanged. No new grant.

## Not blocking (round 2; the first two are now listed in the record)
- `noLongerWaitsWords`: "a person can press it with no signature" is false when the same action also waits for a second slot. Say it only when no other
  signature rule holds the action. The direction is safe.
- The retire form always promises "The review says in which stages X can be edited again". For a type with lines or a customer decision nothing changes and the review
  says nothing. The record's step 3 repeats it.
- The new `anyPredicate` limit has no test for a two-stage type (one editable stage). By reading the shape survives normalizing, so the approver is told.
- `signed-move-limit-stays`, `-slot-freezes`, `-later-state-open` and `-freeze-untold` are unit controls; the database test covers the first two claims as well.

## Controls
All 14, and the two re-pointed ones, remove what they name; each `original` occurs exactly once at this tip (counted). The re-pointed ones keep their mutation.
Four SQL controls were not run again on the joined tree; the SQL text is unchanged.

## Merges
6ee09379f: by hand only the union of lists, the file name of the migration, the three evidence paths and the classified count. No product rule changed.
89d9cc945: no hand edits. No earlier test, control or limit weakened.

## Join notes
- 0231 is also DOC-GRANTS-1's number; the record asks for 0237. Rename the file and re-point eight entries (S2, S3, and the six SQL ones here), then rebuild the snapshot.
- CONTRACT-DRAFT-1 and BOOKED-STAGES-1 still carry the older `0227_signed_move_guard.sql` and the old lock in the slot (`apply/document.ts:172` there); they must merge this tip.
- Rung 144 and shard 203 are provisional.

## Not verified
Nothing was run. The lane reports the unit file 14/14 and the new control red and restored; the database test was not run again, and nothing it covers changed.
Full CI, browser and a real passkey remain as the record lists them.
