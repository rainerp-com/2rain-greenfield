Verdict: ACCEPT
b9cfb4fcafe14b43f23c8be7c851b8c6f791909e

# SIGNIN-PAGE-1, code review round 2 (only the difference since b53e3945e)

By reading only: nothing was run. **B1 is closed at its cause, in all three places. No silent defect of medium or higher severity found in the difference.**
Condition before the merge: the record still says "controls and older tests still running". It must show the real results, with the five new controls red for their own sentences.

## B1: closed
- One question, `namesUnavailable`, walks the whole change. It refuses any ID that belongs to a type the person may not read, and any record type that does not exist, with the same sentence: "There is no such record type here."
- It is asked before a posted draft, before the assistant's draft is saved, and for a saved change: that one is no longer listed, opened or sent, and its review request is hidden too. A send token taken earlier does not help.
- The test compares the answer for the hidden type with the answer for a type that is not there: equal, apart from the form token. No new row, no label, no token.
- Each of the three places has its own control, and its text is in the file exactly once.

## The rest of the round
- `customize-no-approve-answers` now fails with a sentence of its own. The two missing controls are there: the page without the author right, and another person's send token. The second author in that test may really change the application, so only the token stops them.
- Pasted changes (`shareImport`, `shareDraft`) are unknown actions here. Staff roles stay with their own form.
- A failure that is not the service's own refusal shows one plain sentence; the reason goes to the log. The model gets only the code of a refusal, not its words.
- The local demo keeps Approve: only a service that sends for review loses it. No migration, right or grant was added.

## Notes, not blocking
- N1. `own()` reads the newest 50 saved changes. A request for review on an older one is no longer shown to its author. Read by the request's own IDs.
- N2. The time per page on a full company is still not measured (327 ms for two refused posts is the small fixture).
- N3. A label that contains the text ":entity." is refused as an unknown type. Harmless.

## Joining
- **With SIGNIN-KEY-1, three things to do by hand:**
  1. "Describe a change" must use `draftingModel('change')` **with the signed-in person**. `describe` takes no person today; without this the calls are not counted.
  2. `plainlyFailing` turns every model error into "The assistant is not available right now". It must let `AssistantSpendingStop` through, and the stop needs a code starting with `CUSTOMIZE_`, or `speakingPlainly` hides it again. Otherwise a person never learns that the limit is reached.
  3. `STAFF_ERP_ASSISTANT` must know `changes`, by this packet's reader.
  Text conflicts: `pilot-composition-root.ts`, `staff-main.ts`, `component-registry.ts`, `staff-signin.md`, `package.json`, `reachability-producers.ts`, `staff-browser-fixture.ts`, `staff-deployed-processes.ts`. Both packets also add shards 302 and 303: add up the times.
- With SIGNIN-KINDS-1 (not merged, its code was not final): `openReviewKinds` reads its table, `changeIsOpen` uses its `everyKindOpened`, and sets stay closed here. Read that join again: it decides which kinds open.
- With SIGNIN-YES-1: only `ci.yml`.

## Not verified
- No test, control or gate was run by me; whether controls go red is judged from the text. Nothing before b53e3945e was read again.
