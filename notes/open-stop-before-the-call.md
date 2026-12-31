by DESK, 2026-12-31T04:44Z

Two small ones from the read of BATCH-296 at 5a676fbbed (ACCEPT), for whoever takes small fixes (SMALL-FIXES-1 is good for it); after 296 is on main or on top of it:
1. `limitedModel` in staff-assistant.ts waits for `spending.reserve` after its own check of the signal, so a Stop in that moment still reaches the AI service. Look at the signal again after the wait and settle the reservation at 0. With a test that is red without it.
2. openai-model.ts, about line 123, only listens for the event `abort` and misses a Stop that came already. Only the trial in test/agent uses it.
