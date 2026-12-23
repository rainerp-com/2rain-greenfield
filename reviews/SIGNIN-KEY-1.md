Verdict: ACCEPT
0c0ea75939fbacbbf47ceaacb3b80c926474fbbc

# SIGNIN-KEY-1, code review round 2 (only the difference since 642873ad5; code f2d9162c7 plus the later fixes up to the tip)

By reading only: nothing was run. **B1 and B2 are both closed at their cause. No silent defect of medium or higher severity found in the difference.**
Condition before the merge: the record says "gates green in lane" above empty places (`@@CONTROLS@@`, `@@GATES@@`). Fill them with real results.

## B1, a marked change goes live: closed
- The review and the approval now build the text through one function, `withAssistantNote`.
- The approval reads the stored mark itself, for the change that review is about, never from the caller. Only the verifier login may ask, and only for its own company. The question is asked only for a signed approval, so the local demo's approval is not touched.
- The test goes the whole way: the assistant's form, a second person's signature, the verifier, live. Its control leaves the sentence out in the approval and must fail with the approval service's own words.

## B2, the chat has its own opening: closed
- A new table per company environment, append-only and empty as shipped. An open row must carry the ruling, the day of the written agreement and the role of who agreed; the database itself refuses an open row without them. Only the installer's command writes it.
- The database refuses every chat call without an open row, before the limit is looked at. Settings copied to another company open nothing there. Closing works at the next call.
- Tests: limit without opening, no call; another environment's opening, no call; opened, works; closed again, no call; each missing part of the agreement refused by the command.

## Who sees it
- Only people who already hold the environment-wide right to change the application. SQL asks this at every page that would draw the panel, every request and every model call. Others get no panel and "not found". A right that ends in the middle stops the next call.

## The rest of the round
- Other failures in a chat turn show a plain sentence; the limit and the closed chat keep their own words. Sign out ends only the own conversations, at once.
- The operations page says what to do before going back a version, and the ERP prints only the host its words go to.
- The missing controls are there. `sk1-runtime-sets-the-limit` now also opens the row rule, so it is genuine. All 18 texts are in their files exactly once.
- New rights, all named in the migration: three functions for the ERP login, one for the verifier login. No table right.

## Notes, not blocking
- N1. The mark is still a hidden form field that a person can leave out. Named in the record.
- N2. What was read before a right ended stays in the conversation and goes along with the next question. Named in the record.
- N3. "Another company" in the tests is another environment of the same customer. The key covers both, so this reads correct.
- N4. The ruling is free text. The operations page forbids a name for the role; say the same for the ruling.

## Joining
- **With SIGNIN-PAGE-1, by hand:** give `draftingModel('change')` the signed-in person at each request; let `AssistantSpendingStop` pass PAGE's `plainlyFailing` and `speakingPlainly` with its own words; take PAGE's reader for `STAFF_ERP_ASSISTANT` (it knows `changes`). One test after the join: limit 0, "Describe a change" makes no call and says why.
- Text conflicts with PAGE: `pilot-composition-root.ts`, `staff-main.ts`, `component-registry.ts`, `staff-signin.md`, `package.json`, `reachability-producers.ts`, `staff-browser-fixture.ts`, `staff-deployed-processes.ts`.
- With SIGNIN-YES-1: `expected-red-live-target.test.ts` and `tenant-completeness.manifest.json`; add up the counts. Both have a migration 0272.
- The record names one architecture test that is red here ("one bounded download"): shard 302 is one too many. It must be solved at the join, not relaxed.

## Not verified
- No test, control, browser or provider was run by me; whether controls go red is judged from the text. Nothing before 642873ad5 was read again.
