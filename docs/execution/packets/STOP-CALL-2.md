# STOP-CALL-2: what the read of STOP-CALL-1 left over

Status: BUILT, CODE FINAL
CI tier: pull request
Branch `packet/STOP-CALL-2` from `packet/STOP-CALL-1` 322fb33361. No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO.** No page, list or button is touched; this is the platform's own worker for chats. No type, trade or company is named.

## In plain words
1. **Two Undos at the same moment** (two tabs). Both were taken; one word stayed unread that nobody finds, and the worker went round until somebody pressed Stop. Now the second reads "Nothing to undo now."
2. **A question that never went out** because a Stop came first cost the company nothing, but counted against the limit of the chat. Now it counts nowhere. One that did go out still does.
3. **An answer that was paid for** was forgotten in the chat's own sum when a Stop refused it and the database failed in the next moment. Now it is kept and written at the next try, which follows at once.
4. The test of what a broken-off call costs also holds it to the most that call can have cost, and a loose comment stands where it belongs.

## How
- `assistant-runs.ts`: whether the chat rests is asked again on the locked run, where the word is written.
- `metering.ts`: `NothingWasAsked`, thrown by `limitedModel` alone, which knows that nothing was sent. It is called `AbortError`, as before. Whatever else is thrown after a Stop may have been sent, and is charged: never too little.
- `run-worker.ts`: `discard` puts the amount of the queue beside before it talks to the database.

## Controls (`test/evidence/STOP-CALL-2.expected-red.json`, 4)
`sc2-unasked-is-charged`, `sc2-two-undos`, `sc2-paid-and-forgotten`, `sc2-counted-twice`; and `sc1-stop-while-reserving` follows its new text. Each run red for the reason it names, and restored, here.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- PostgreSQL, 0 failed: `agent-run-worker` 27 (one new; two parts say more), `agent-run-store` 13, `staff-assistant-spending`, `staff-customize-page` 3.
- Seen red before the cure: two Undos (both 200), the charge for what was not asked, the paid answer that was forgotten.
- Unit: `openai-model` 5 (one new), `agent-run-state` 21, `agent-run-talk` 11, `connector-secrets` 15. Both type checks, eslint, prettier, `regen-shared`, `check-expected-red.sh`, `expected-red-live-target`: clean.
- Not run: the whole suites, a real AI service.

## Not covered

- If the database is still away at that next try, the amount is lost for the chat's own sum, as before. The company's money is settled apart and is right.
- If the connection is lost in the very moment the amount is committed, it can be written a second time: too much for the chat's own limit, never for the company's money, which is settled apart.
- The far rarer moment the read names, an Undo whose card is written by a Stop while a second one comes in, is closed by the same question on the locked run; it was not tried by itself.

## Test it yourself
1. In a chat let the AI rename something. Open the chat in a second tab. Press Undo in both at once: one says "Undid", the other "Nothing to undo now.", and the chat rests.
