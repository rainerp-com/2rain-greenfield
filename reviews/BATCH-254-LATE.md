Verdict: ACCEPT
66bd5ac12b91ff683418b872f9ea4610e9f4d7a7

Reviewed: only 27350d567..66bd5ac12 (779fc4567, a7000a33c, bc89604b0, 59c7d270a, 66bd5ac12), by reading; one small Node 22.22.2 script for the closed-browser question.

## Blocking defects
None.

## What was asked, and the answer
- Rights no longer held: no. Every round is a new `withReadSnapshot`, which runs `entry.run` again: the session is looked up again, the release, grants and policy version are read again, and the epoch memo belongs to that one snapshot. A page leaves only if the live policy version equals the one it was read at, so no part of a discarded page is reused.
- Kept waiting instead of refused: no. Only `ReadSnapshotPolicyChangedError` and `POINTER_CHANGED_DURING_LOAD` can make the probe say yes. A person whose right went away gets their own refusal from the very next round. Signed out or expired throws `AuthenticationRequiredError`, which is never retried: 401 at once.
- A role edited again and again: after the go-live the first fence differs for the rest of the request, so such edits also count as the go-live. Bounded: no new round starts 8 s after the first failure.
- Repeated effects: none that matter. Map handles are issued while rendering, after `finishReads`, so only for the page that is sent. Tour memory, the clock cookie, the assistant panel, status and body all come after the loop. Denial rows can be written once per round, as already happened with two attempts: each is a real refusal with its own request id. Lost denial evidence still fails the page (not an error the probe accepts).
- Held connection or session: none in the pause. The snapshot is abandoned and its connection returned before the error leaves `withReadSnapshot`; the probe's own short transaction ends before the 250 ms wait.
- Many people at once: each policy change discards at most one reading per request, so a go-live costs each open page about one more reading, not 8 s of polling. Readers take no lock the switch waits for that they did not take before.
- Browser gone: `response.destroyed` turns true (checked with a dropped socket) and the loop ends within one round; the late write to the closed response throws nothing.
- `asked` by error object: sound. It lives for one request. Both errors are made new each time; a repeated object could only repeat a "yes", and time still ends it. A new error thrown when time is up is asked once by `failedPage`.
- Other callers: unchanged. Only the ordinary page GET is wrapped. Previews and saves (POST), task steps, fragments, go-live settings, guide and withdraw keep their paths; `failedPage` gives the same answers as before.
- 8 seconds, and slow readings: enough. The clock starts at the first failure, not at the start of the request, so at least one more round always runs, however slow a reading is (as long as patience is above 0). The verified go-live commits its policy change once (0192 and 0217 triggers on the verification receipt), so the next round is clean.
- The original failure is cured: the 503 proves the probe said yes, and that is exactly the case now read again. See note 1 for what really happened there.
- (a) `customizableRecordTypes` is the old code moved out unchanged: same filter, parent link, order. `customizationTargets` uses it for its own list, so the two cannot drift. `pairedBuilderEntity` keeps every other check, and the server's own checks on a draft are untouched.

## Controls
- `b254-page-read-through-go-live`, `b254-page-reread-only-for-go-live`, `builder-refuses-closed-type`: genuine. Each text occurs once, removes what it names, and fails with the declared message. Green on GitHub (51196509219, 51191753764).
- `updated-never-hides-a-refusal`: same mutation (the page says "being updated" whatever the probe answers). Green on GitHub in 51196509219.

## Not blocking
1. The reason given is not accurate (comment at `readThroughGoLive`, the test's comment, the record, the commit message): "a go-live changes the policy more than once". I found one policy commit in a go-live. The other change in `customize-release-switch` is most likely the test's own: `approveSubmittedField` adds a new reviewer (role, then membership, `provisionDecisionMembership`) just before the design goes live. Suggested words: "a change of rights and a go-live close together". The cure is right either way.
2. The record still says "No control entry changed after `f83789661`". That is now false: three entries are new and one is re-pointed. Its count of 175 and its list leave them out, and "Run red and restored here: the seven of BATCH-254" should name the two new ones and run 51196509219. Correct it in the final record commit.
3. `ERP_PAGE_FAILED` is now also logged for a page that is shown a moment later. The probe's comment ("every error that would leave a person without their page") and the operations text should say so.
4. `a sent form is not repeated` never reaches `readThroughGoLive` (a form takes another path), so it would stay green without the `GET` test in the loop. That test is only a second guard; harmless.
5. No test for: browser gone during the wait, session ended during the wait, a right removed during the wait. Read as correct above.
6. `goLivePatienceMs` bounds the start of the last round, not its end: with very slow readings the wait is longer than 8 s.

## Join notes
`BATCH-254.expected-red.json` gains two entries, `GO-LIVE-WAIT-1.expected-red.json` one new text, unit-1 one file (`customize-open.test.ts`, last in the package list, the producer list and hygiene). Later batches must take the new `failedPage` line, or the re-pointed control will not find its text.

## Not verified
No test was run. `customize-release-switch` (shard 174) at this SHA is for the pull request's own full run. The error text of the three failures is not in the CI log, so note 1's sequence is from reading the code and the test, not from a trace.
