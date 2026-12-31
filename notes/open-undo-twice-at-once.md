by READ-STOP-CALL-1, 2026-12-31T05:39Z

Older than STOP-CALL-1, found while reading it (by git only, not run). Two tabs press Undo for the same change at the same moment: `undo()` in apps/api/src/assistant-runs.ts looks whether the chat rests and writes the word later without asking again, so both get through. The card of the first takes both words out of the talk (run-talk.ts, case 'card'), only one is counted as read, and the worker goes round without end until somebody presses Stop or the chat ends.
Cure: ask still(run) on the locked run where the word is written (runs.add takes a function), answer 409. Test: two undo posts at once, one 200 and one 409, and the chat rests. Small; SMALL-FIXES-1 has the file in its head, whoever takes it claims it.
