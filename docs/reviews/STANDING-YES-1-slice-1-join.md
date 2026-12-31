# Look at the joining of SLICE 1 of STANDING-YES-1 with BATCH-303, at f3ab7d50f8

ACCEPT WITH MUSTS (one). Commit read: f3ab7d50f8, the joining alone, against e1a12327e7 (slice 1), 87f2587939 (303 as joined) and 4c3a964272 (303 final).

By reading only. My last read of slice 1 was b9a2f913df, so I also read b9a2f913df..e1a12327e7: the cures of my three musts are right. There is also an earlier merge, 7a46d3dccf (303 at f41d3e991e), that your message does not name. It settled more of the code by hand than any other, so I read it too.

## MUST

**1. Warnings that slice 1 showed before the yes are no longer shown.**
- Where: `apps/web/src/surface-runtime.ts:18610` and `packages/postgres-provider/src/workflow-answers.ts:1620-1632`. It came in with merge 8242aba970.
- At e1a12327e7 the page "Say yes" showed everything `previewMoveWarnings` says, as the record's own page does.
- The join passes `warned: true`, always. Its reason: "They stand before the act already, and the yes is bound to them."
- That holds only where `warnedOf` asked, and it asks only behind `warnsBeforeMove` (`packages/operations-agent/src/catalog.ts:376`): a condition that warns, `nobodyHas`, agreed words, letting go of others, or stock beside the move.
- The gateway warns of more (`semantic-operation-gateway.ts`, `previewMoveWarnings`). For a prepared move without such a condition, nobody now says:
  - what is billed or not billed yet (`toldBefore`, BILLED-STANDS-1);
  - that a cancelled record is charged again from this moment (`takenUpWords`);
  - which later bookings wait (`sendsWhereLaterIsBooked`, said "whether or not the owner asked for that warning");
  - what is still on order for it (`endsOrderedFor`);
  - the credit figures where the limit refuses but is not reached;
  - "Made by the app …. Nobody has checked it." (DOOR-2).
- Example: a workflow prepares "Take up again" on a cancelled hire with price rules, and the move has no condition. The hire's own page says "Its price rules charge again from this moment…". "Say yes" said it at e1a12327e7 and says nothing at f3ab7d50f8.
- 303 alone did not say these on that page either, so this is a loss of slice 1, not of 303.
- No test shows it: `prepared-credit-words.test.ts` hands in an empty `previewMoveWarnings`.
- Smallest cure:
  - Drop the `warnsBeforeMove` guard in `warnedOf`. The gateway itself answers with nothing where there is nothing to say. The comment is then true, and the yes is bound to all of it.
  - With it, in `workflow-acts.ts:641`, say `does.worth` only where `does.warnings` does not hold it already. Otherwise it is told twice.
  - Add one test with such a move.

## SHOULDS

- **Worth told twice, already in 303:** where a move has a condition that warns and also books by a rule in another currency, `workflow-acts.ts:621` and `:641` both say the worth. The cure above ends that too.
- **A dead end that neither side knew:** a prepared payment from an account in another currency than the paper ends at "Say how much … the bank shows for it" (`cashMovedNeeded`), but "Say yes" has no box for it. Nothing is booked. It should say to do it on the paper's own page, as `asks === null` does.
- **An untrue sentence in the record** (`STANDING-YES-1.md:36`): "a Return or a slip that a workflow prepared is looked at in the same place" (41886c9612). For an act of an engine without `opens`, the gateway returns before that question (`semantic-operation-gateway.ts:3525`), and acts with `opens` cannot be prepared. The ordinary press is no different, so only the sentence is wrong.

## THE FIVE QUESTIONS

**1. Slice 1.** Apart from the must, nothing is lost.
- The three cures stand: `prepared-act-gateway.ts:171` and `:212`, `workflow-answers.ts:1233` and `:1248`, and `CREDIT_APART`. The first file is identical to e1a12327e7.
- `neverAlone` is on the same four acts, with its closed list in the test. No act that may be prepared gives a right.
- The word is `preparesMore`, asked in SQL when an act is put on the list, when it is taken, and at the door of outside apps. It is unchanged.
- One hint now has the words of 303; the meaning is the same.

**2. 298 and 303.** Nothing is lost.
- `module-runtime-interpreter.ts`, `role-choices.ts` and `no-bill-yet-twice.test.ts` are identical to 303. `step-engines.ts` only has 16 added lines. So all four late cures stand.
- The warnings 303 reads are in the digest both when the act is read and when the yes is given, together with what the person filled in.
- The worth of a posting rule and the review of an Issue were joined by hand (`pressed`). They never meet: one is for moves, the other for capability acts, and moves with further steps cannot be prepared.
- `asked-fields.ts`, `act-asks.ts` and their two tests: slice 1's wider version won. It has amount and quantity, the unit, and the company's own order. The limit on long numbers is there.

**3. The catalogue.** By my count 47 kinds are new since e1a12327e7: online payments, mailboxes, bank rows by rules, ready sets, tax returns, planning. The seven acts for currencies are new as well.
- None has `workflowMayPrepare` or `prepared`, so each is refused with "a person does it on its own page". None is open by saying nothing.
- No mark was changed on any act that slice 1 knew.
- No act of 303 needs to come off the list.

**4. The migration.**
- It states no older function whole. I worked its six exchanges out on 303's schema snapshot: each text is there exactly once, and the result equals the join's snapshot in all five functions.
- No migration from 0470 to 0488 names those functions.
- On the number hang the file name, one control (`sy1-prepares-more-closed`) and two lines of the record.

**5. Tests.**
- None is lost, dealt out twice or without a suite. The two `hosted-card` files were removed by 303 itself (86b85322cc).
- Of the assertions settled by hand, only the order of the boxes changed, and that is slice 1's own expectation. No assertion is weaker.
- I checked 243 control texts on the touched files; each stands exactly once. `CLASSIFIED` is 303's number plus one. The moved control breaks the same question as before.

## TRAPS FOR BATCH 304

- The migration must stay behind 0469 (program door) and behind anything in 304 that touches `workflow_proposal_done`, `workflow_unanswerable`, `workflow_take_proposal`, `workflow_open_proposal` or `program_ask_open`. If one of these is stated whole after it, the closing disappears without an error. `sy1-prepares-more-closed` changes only the text of `code_open`, so do not count on it for that.
- With the new number, change the path in that control and the two lines of the record. Work out again the snapshot, `CLASSIFIED`, suites 956 to 958, `ci.yml` and the unit lists.
- A new question on an act that may be prepared needs `said`; the test in `step-buttons` turns red without it. A new warning before a move has to reach `warnedOf`.
- `flowDesk` now takes `reader` before `has`; a call by position from another lane would hand over the wrong one.
- From 87f2587939 to 4c3a964272 only the record of 303 and one unit test (`g16-linked-reads-s2`) changed. Nothing there touches slice 1.

## NOT CHECKED

- I ran nothing: no tests, no types, no database. The must is read from the code, not seen on a page.
- I compared the snapshot only in the routines and their rights, and `ci.yml` only for the new suites.
- I read the inside of 303's own features only where a prepared act runs through them.
