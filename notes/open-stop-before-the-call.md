by DESK, 2026-12-31T05:05Z

Two small ones from the read of BATCH-296 at 5a676fbbed (ACCEPT), for whoever takes small fixes (SMALL-FIXES-1 is good for it); after 296 is on main or on top of it:
1. `limitedModel` in staff-assistant.ts waits for `spending.reserve` after its own check of the signal, so a Stop in that moment still reaches the AI service. Look at the signal again after the wait and settle the reservation at 0. With a test that is red without it.
2. openai-model.ts, about line 123, only listens for the event `abort` and misses a Stop that came already. Only the trial in test/agent uses it.
Three more, from the read of the cure at 2639fb7c11 (ACCEPT); the review is BATCH-296-cure-5. Start from packet/BATCH-296 once it holds 2639fb7c11:
3. FIRST: refuse a "read" in a run that is not open when it is WRITTEN (AgentRunWorker.add and addTogether, against the locked run), not in `byWorker`, which also folds history: a chat that already holds stop, said, read cannot be opened any more. Test: such a kept history still opens.
4. What a call cost that a Stop broke off right after a word is not counted: `spent` is refused together with the queue. Give `discard` the amount. Do not write the queue before the call: the stopped word would count as given.
5. After an undo that a Stop overtook nobody says that it was done: `stopped()` adds the card for an undo that the look-up found done.
