# X4-DATE-TRIGGERS targeted check 2 (Codex gpt-6.2-astra, read-only, round-2 tip 3fa5691a1)

FIX

- **Item 1.** `db/migrations/0084_scheduled_field_registrations.sql:352` An engine sets a 10:00 anchor at 09:00. A clerk edits another field at 10:30. The 11:00 poll uses 10:30 as `entered_at` and silently skips the reminder. Persist the timestamp when the stored anchor changes.
- **Items 1 and 2.** `db/migrations/0084_scheduled_field_registrations.sql:379` A clerk resaves an unchanged 10:00 anchor at 10:05 while the worker is down. The generic writer records the field in the patch, so the next poll replaces the original entry time and turns an armed reminder into `past`. Require an actual value change in both document checks. `packages/postgres-provider/src/module-runtime-interpreter.ts:8657`
- **Item 2.** `db/migrations/0084_scheduled_field_registrations.sql:400` A clerk sets the date at revision 1. An engine changes only the status at revision 2 before the first poll. The revision gap discards the clerk’s document, so the reminder fires under the automation principal. Retain the source revision for the field across unrelated writes.
- **Item 2, locked re-check.** `db/migrations/0084_scheduled_field_registrations.sql:458` After paging, an engine clears the anchor and a clerk restores it. If firing waits on the clerk’s row lock, `FOR SHARE` can return the restored row while `newer_write` still sees the pre-commit document snapshot. The occurrence then uses the old principal. Lock the record first, then query its anchor write in a separate statement under that lock.
- **N1.** Items 4 and 6 close. Both native types are range-checked before `to_char`, and invalid registrations compare calendar ID and version together. `db/migrations/0084_scheduled_field_registrations.sql:309` · `db/migrations/0084_scheduled_field_registrations.sql:421`
- **N2.** Item 5 closes for ordinary operational failures. If storing a value refusal itself times out, the handler throws the original value error, hides the timeout, and rolls back healthy work in the claim. Roll back to the row savepoint again and surface both errors after commit. `packages/postgres-provider/src/workflow-consumer.ts:707`
- **N3.** If the earliest 64 due rows repeatedly fail during firing, each poll retries the same batch and later healthy reminders wait until a slot opens. A retry timestamp would let those reminders advance. `packages/postgres-provider/src/workflow-consumer.ts:937`
- **N4.** Item 3 remains the pre-existing same-ID, two-company attribution gap. This check was read-only.

## LEAD-C rulings (2026-11-29), fix round 3 (last round on this mechanism)
- R1 PRINCIPLE (safest): a reminder that should fire must never be skipped silently because the worker lagged. "Already past at entry" (starts nothing) applies ONLY when the write that CHANGED the anchor value is positively identified (a document whose change for the field has old value != new value) and that write's commit time is already after the due instant. In every other case, the registration ARMS and fires (late if the instant has passed; mark it late in the occurrence or skip reason so it is visible). Activation never bursts (unchanged: registrations derived by the activation backfill stay the activation rule).
- R2 (items 1, 2b): every document check (entry time and causation) requires an actual VALUE change of the field, not only the field named in the patch; a resave of the same value changes nothing.
- R3 (item 2c): the source revision and document for the field are retained on the registration across unrelated later writes (engine status changes do not discard the clerk's document).
- R4 (item 2d): the firing definer locks the record row FIRST, then reads the anchor's write in a separate statement under that lock (no stale snapshot of newer_write).
- R5 (N2): if storing a value refusal itself fails, roll back to the row savepoint again and surface both errors after commit; healthy rows in the claim are kept.
- N3 (64-row head-of-line retry) and item 3 stay OWED before first tenant.
After round 3, the final check judges only the round-3 diff; hardening notes go to Owed, not another round.
