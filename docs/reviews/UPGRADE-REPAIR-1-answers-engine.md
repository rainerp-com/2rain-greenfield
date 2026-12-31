# Read of the engine of UPGRADE-REPAIR-1, slices 2 to 5, at e3a5a3859c, by the reader of the design

ACCEPT WITH MUSTS

Everything below is from reading at e3a5a3859c; no test was run. CS = packages/postgres-provider/src/customization-service.ts, C = packages/customization/src.

**MUSTS**

M1. A place that is answered a second time ends in a dead end (nothing lost, but stuck).
- Steps: V2 does not fit "Crate count"; the company answers "Trays"; it goes live. V3 brings its own "Trays", so the same place is asked again. They answer "Boxes" and row R2 is made. They close the page, or the application restarts, and open "Read the new version".
- Why: `withAnswers` replaces the answer of a place, so R2 has as many answers as the live version. But the code compares places or counts:
  - `#answersBefore` CS:2360-2374 drops every place that is in the live answers, so R2 is replayed without "Boxes" and refused.
  - `#askedAgain` CS:2042 (`<=`) returns null, so "Answer again" says stale. Answering afresh is refused at CS:2423 as "Somebody else answered".
  - `#activate` CS:8393 and `#reproduceUpgrade` CS:9084 (`>`) take it for "nothing new": the go-live does not ask again, and the role keys are not passed.
- R2 can be approved only on the page shown right after the press (or by the staff worker). Otherwise the way out is another change of the company.
- Cure: one helper "answers that are not in the live ones", comparing canonical bytes as `answersNotAsked` in sandbox-chain.ts already does. Use it in these spots and at CS:2129. Test: the same place answered in two versions.

M1b. The second question shows the wrong change (same cure round).
- `upgradeAsks` reads `recorded(place)` (C/upgrade-asks.ts:130, 209): the change as first drafted, not the one that stands there by the live answer. `fitForm` offers another part only where the change names what the finding is about (C/change-to-fit.ts:114).
- Steps: in V2 they pointed a change at part B. V3 takes B away. The recorded change names A, so no other part is offered. For a kind that `cannot` be left out, the page says no answer fits, and the company stays on V2.
- Cure: take the member from `answeredMembers` with the live answers, for the form, the title, `fills` and `takenOff`.

M2. Whoever answered is no longer the maker once the worker prepares again.
- Steps: Anna, who wrote none of the changes, answers V2. The company publishes something else, or V3 comes and asks the same. `#prepareReplay` takes her answers again (CS:2641-2650) and writes the new row with `author = given?.author ?? context`, the service itself (CS:2867).
- `staff_upgrade_made_by` and `staff_release_target` (0448) ask only `authored_by`, so Anna may approve her own answers.
- This way also skips the whole `if (given)` block (CS:2698-2767): replacement checks, the owner's seat for approvals, what is opened by name, roles handed on.
- The record (line 59) says such answers are "offered again"; the code prepares with them.
- Closed in the real sign-in today, but 0448 lands now. Cure: only pre-fill the questions, as the record says. Or keep who answered in the payload, let 0448 ask that, and run the same checks.

M3. The questions are worked out inside the release lock and inside the one 90-second compile, for every company whose upgrade is refused, from the day this lands.
- `#prepareUpgrade` holds `withReleaseScopeLock` (CS:2375). On a conflict `compileChain` calls `asked(request)` before it returns the findings. `upgradeAsks` replays the whole chain once a round, and at least once more for each question (`settle`). An upgrade is never split into parts (sandbox-step-cache.ts, `if (request.upgradeBaseRoot ...) return compile`).
- If it passes 90 s, `SandboxFailure` is no "known" error (CS:2441), so `UPGRADE_PREPARATION_FAILED` comes back and nothing is recorded: the company loses the report it gets today, and the worker tries again, each time holding the lock.
- The record (line 71) says the questions are worked out without the lock and that the time with 60 changes "is measured and written down here". The first is not so; the number does not stand there. How long it takes I did not measure.
- Cure: record the report first; ask in a second sandbox request without the lock; if that fails, the report stands. Measure 60 changes.

M4. A record type whose stages were left out can never have stages again.
- `putAway` keeps the retired field `derived_state_field.<machine>` (C/put-away.ts:45-51). The machine ID depends only on the record type (C/apply/lifecycle.ts:748-749). A later `declareLifecycle` passes `lifecycleIdCollision` (it does not look at fields), and the normaliser then throws CANON_STATE_FIELD_COLLISION, because the retired field is not the derived one (canonical-model/src/normalize.ts:3235-3247).
- The person gets a technical refusal; the only way out is a step back. By reading, not tried; no test declares stages again.
- Cure: when stages are declared again, take that retired field out and carry its old stages into the new machine. At the least, say it in plain words before leaving out, and at the refusal.

**SHOULDS**
- `saysMore` (C/apply.ts:904) passes over changed text, so designs that differ only in an approver's role get the outcome "nothing": "Nothing that you see changes." can stand above "somebody may be able to do more". `decides` is right there (`stateMachines` is not in SHOWS).
- `ownPages` is in SHOWS (C/design-loss.ts:43), yet a page names the `roles` it is for. Leaving out a change that took a role away does not count as deciding by comparison; name it or say why not.
- Answers A, then B, then A again: the old row returns, but page and worker take the newest by `created_at`, so B is offered. Cure before the real sign-in opens.
- `answeredMembers` also re-reads changes made after the answered upgrade went live: stage "Ready" became "Packed" by an answer, the company later adds its own "Ready", and at the next upgrade its steps are read as "Packed". Limit live answers to changes before `liveChanges`.
- A prepared row without answers whose role is taken away afterwards: reading it is refused and answering is refused as "already". Partly there before.
- Control `answers-of-another-company` shows only another refusal code; the next check would still refuse, so its claim is wider than what it breaks.
- The check of the answers mark at each reading (CS ~10059) has no control or test.

**THE EIGHT ANSWERS**
1. Counting before storage and by trigger: built. Asking again at go-live: built, but by count (M1). Unique must-field: `cannot`, built. Owner's seat and maker: built for a direct answer, not for the repeat (M2). Correctable answers: built, except M1 and A-B-A. `takenOff` and files of their own: built. Otherwise than designed: M2 and M3, both worse.
2. Values: I found no way that loses a stored value. What is missing in the new design stays retired, a must loses its must, and a step back shows it again. The same name added again is refused in plain words for fields; for stages see M4. The materializer's one word (`lifecycle`) is compared nowhere else in that file; columns, checks, keys and the search key are compared as before. I found no other effect on ordinary changes.
3. Who: staff cannot answer (CS:2108). Answers are bound to company, source and base. An altered row is no longer a record (ID from the bytes). A sole owner still gets the December rules: exactly the live changes, asked at three places. The one hole is M2.
4. Rights: the approved text lists every answer, compares the whole designs and warns; gaps are the two design-loss SHOULDS. The mend for roles reads only role keys, by tenant and environment, on the admin login. It opens nothing.
5. Two at once, restart, a change in between, a newer version: described in tests on PostgreSQL and right by reading. Stuck in M1; nothing doubled or lost.
6. Closed in the real sign-in only in TypeScript (CS:2108); no SQL refuses a row with answers. One SQL gate before opening would be better. Live from day one: 0447/0448, preparing again, the new row IDs, and the questions (M3). Without answers the payload has no `answers` key and the replay takes the old path; byte equality I read, not ran.
7. RULE ZERO holds: no type, field or trade is named. `taken-off.ts`, `design-loss.ts` and `under-way.ts` know no upgrade (`wholeLoss` takes the two shipped designs as parameters). I found no reader of `takenOff.running` outside its own statements; what stops is worked out from the designs, so it may be stated twice.
8. Each of the 13 control texts stands exactly once. Claims no test shows: the time with 60 changes; the same place answered twice; stages declared again; the maker after preparing again; the owner's seat for staff (unreachable while closed).

**NOT CHECKED**
The page, the assistant and whether each kind says rightly what is lost (somebody else's part); 0447 again; real times; what a reader shows for an empty must after a step back; whether a replacement with swapped parts is always refused (`keepIdentities` pairs by order, suspicion only); the staff drafting service together with `upgradeQuestions`.
