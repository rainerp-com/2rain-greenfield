Verdict: ACCEPT
87ad469e0a4b56357516eec3f801ba813e3aeb2c

# SIGNIN-YES-1, code review round 2 (only the difference since 380e138b0; code final 80a779e5b)

Read at 17528054f; the 6 lines of 87ad469e0 after it were read too: one sentence on an older assertion, and that assertion named as a second kill of `workflow-yes-pushes-nothing-off` (listed twice, the steps use up their own 16 places and the oldest drops out). No product code, nothing weakened.

By reading only: nothing was run. **B1 is closed at its cause. No silent defect of medium or higher severity found in the difference.**
Two conditions, neither a code change:
- **C1, before the merge:** the record still says "gates green in lane" above empty places (`@@GATES@@`, `@@CONTROLS@@`, `@@LEFT@@`). Fill them with real results.
- **C2, before anyone signs ADR-0073 item 1:** the record must show `signin-item-1-runtime-writes-no-evidence` red with its own sentence, "north_star_runtime may write release_activation_attempts". The ruling asked for this to be seen; it is not shown yet.

## B1: closed
- The forgery test now sets the real company, environment, person and request in the transaction, and copies a real row of that company.
- It first asks the database whether the login has the write right (whole table or any column), then accepts only "permission denied for table ...". A row rule can no longer pass for a missing right.
- It covers both logins and every evidence table. The control leaves the right in place in 0207, so the first question answers yes and the test must go red for the right reason.
- The search for back doors now also follows helper functions.

## The new rule: who may say yes
- **Where it is asked:** in the terms reader (0272 `staff_workflow_target`), so at review, at signing and again when the yes is used. The early page answer is never trusted.
- **Who started it:** read from the change documents, not from what the worker wrote. An AI employee or a scheduled robot leads back to the person it acts for; a run started by another run leads back to that run's entry.
- **Who counts as "someone else":** the same function that decides whether a person may decide this exact step. A deactivated person, one without the role or the rights, one with rights only in another company, a robot, an AI employee and a design reviewer do not count.
- **Appearing late:** the approver lock, the rights lock and the other accounts are held before counting, so a change under way is waited for. A second person who appears after the press makes the yes "not applied", with the reason.
- **Two people at once:** the run is locked; the first yes counts, the second is recorded as not applied. If both could approve, neither may approve their own entry, but each may approve the other's.
- **Nobody locked out for ever:** each change document names at most one person as starter, so two people can not block each other on the same step. When the second person is deactivated or loses the right, the starter may approve again. A second person re-enrolling a lost passkey still counts, as in 0209; the way out is to remove them as approver.
- **When the step runs** the second-person question is not asked again: a yes rightly given stays good. The person's own right is asked again.

## The rest of the round
- `staff_apply_decision` is 0209's text with exactly two additions of `workflow`; `staff_review_choices` is 0208's text with only the waiting-step places. Nothing changes for other kinds.
- Closed means not listed. Open steps come after every other decision, in 16 places of their own, so they push nothing off.
- A lapsed yes is recorded once as not applied, in words made for a step. Only creates can be signed.
- No new right for any login; the two new functions are taken away from PUBLIC. No migration or command opens the kind.
- Every mutated text in this packet's controls, and in the re-pointed controls of OWNER-SEAT-3, SOLE-OWNER-APPROVAL-1, X42-S0 and X42-S2, is in its file exactly once. No control is left pointing at replaced text.

## Notes, not blocking (N1 to N4 before anyone opens the kind)
- N1. `staff_workflow_choices` still takes the newest 64 waiting runs of all companies before asking who may decide. With 64 newer steps in company A, a person of company B does not see theirs. Filter first, or page.
- N2. When a second person exists, the starter's step disappears from their page without a word, and they can not decline there (the database would allow it). Show it as "waits for another approver".
- N3. When the second person is only re-enrolling a passkey, the page says "someone else can now approve it", which is not true at that moment. 0209 has a better sentence.
- N4. A date step whose date was written by the engine has no source entry, so nobody counts as its starter and anyone with the right may approve alone. The run belongs to the workflow, so this fits the wording of the rule; say it in the record.
- N5. The walk back through workflows stops after 8 runs, and a longer chain then counts as nobody's own. Refusing would be the safer end.
- N6. No control removes the lock on the other accounts, and no test has a second person arriving in an open transaction. Nor is there a test with a second person who has rights only in another company. All three read correct.
- N7. The changed line in `standing-authority.test.ts` asks about an operation called 'none', which answers no for everybody. It weakens nothing (the old line did the same), but the real proof is the new control `workflow-yes-never-a-robot`.
- N8. Still open from round 1 and named in the record: a yes is bound to the figures, not to the entry's later state; two equal questions then two equal steps; IDs shown on the page.

## Joining
- Any other packet that replaces `staff_apply_decision` or `staff_review_choices` must start from the text in this migration, or "not applied" and the 16 places are silently lost. At 0293 the five re-pointed controls must follow the file's new name.

## Not verified
- No test, control or gate was run by me; whether the controls go red is judged from the text. No real passkey device. Nothing before 380e138b0 was read again.
