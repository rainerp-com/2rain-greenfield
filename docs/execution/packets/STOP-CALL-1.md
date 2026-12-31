# STOP-CALL-1: what a Stop leaves behind in a chat with the AI

Status: CODE FINAL
CI tier: pull request
Branch `packet/STOP-CALL-1` from `packet/BATCH-296` 2639fb7c11. No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO.** No page, list or button is touched; this is the platform's own worker for chats. No type, trade or company is named.

## In plain words
1. Somebody presses Stop just while the program reserves the money for a question to the AI service. The question went out all the same. Now it does not, and nothing is charged.
2. The second adapter, used for trials only, missed a Stop that had come before it began. Now it sends nothing.
3. After a Stop the next words of the person are never counted as read by mistake. That rule stood where old chats are opened too, so a chat in which it had happened once could never be opened again. Now it is asked only where something new is written, and old chats open.
4. An answer that a Stop broke off has cost money. It did not count against the limit of the chat. Now it does.
5. Somebody takes a change back and presses Stop at that moment. The change was taken back, and nobody said so. Now the person reads "Undid: ...", and the AI is told as well.

## How
- `staff-assistant.ts`: the signal is asked again after the reservation, which is then settled at 0. `openai-model.ts`: it is asked before anything else.
- `run-state.ts` folds a "read" after a Stop as it did before 2639fb7c11; `agent-run-store.ts` (`add`, `addTogether`) refuses to write one, on the locked run.
- `run-worker.ts`: what a refused note says was spent is kept, and `discard` writes it with what stood in the queue, once. The queue is not written before the call: the word that was stopped would count as given.
- `stopped()` adds the card of an undo whose deed is found done. It undoes nothing by itself.

## Controls (`test/evidence/STOP-CALL-1.expected-red.json`, 7), each run red and restored here
`sc1-stop-while-reserving`, `sc1-stop-before-openai`, `sc1-read-after-stop`, `sc1-read-after-stop-together`, `sc1-old-history-shut`, `sc1-broken-call-costs-nothing`, `sc1-undo-untold`.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- PostgreSQL: `agent-run-worker` 26 (one new: an undo that a Stop overtook; the cost of a broken-off call in "Stop, then do this instead"), `agent-run-store` 13 (one new), `staff-assistant-spending` and `staff-customize-page`; none failed.
- Unit: `openai-model`, `agent-run-state`, `agent-run-talk`, `connector-secrets` 51. Both type checks, eslint, prettier, `regen-shared`, `expected-red validate` (9,400): clean.
- Not run: the whole suites, a real AI service.

## Not covered
- What a broken-off call cost is an estimate, as before: the service does not say it.
- If the process dies between a broken-off call and the next write, that amount is lost, as every amount not yet written is.
