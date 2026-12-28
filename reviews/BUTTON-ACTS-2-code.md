Verdict: ACCEPT
1cc47ff9273814b71249f1e58371431c5f51ed18

Range: `git diff ab3646f0b6..1cc47ff92` (ab3646f0b6 is BATCH-283, joined into the lane at 4c10eb8bf5): 150 files, +9713/-5427.
By reading with git only. No test, gate or database was run, so nothing here says that something is green.
The branch has moved on since: 356563b206 (115 lines of controls and one label in `link-later-clicks.test.ts`). It is outside this verdict; only its file list and that one label were looked at.

## Blocking

None found.

## Filed

F1. Merge review: every filled-in link reads "not shown to you", also for the owner. FIX BEFORE JOINING; small.
- Where: `packages/postgres-provider/src/record-sides.ts:127-136`. A link counts as hidden when it has a record ID and no label. A get never gives a label for a stated link: `module-runtime-interpreter.ts:26459-26485` always answers `label: null`, and nothing fills it in later (`ReleaseRoutingQueryGateway` passes the call on). The other callers take the ID and ask the name for themselves.
- Case: two entries of Harbour Paint, one with salesperson Ana and one with Ben. The owner presses Merge duplicate, Review. Salesperson reads "not shown to you" on both sides. The owner cannot see that the two differ, on a yes that cannot be taken back once stock moves.
- Why not blocking: it shows too little, never too much; the merge page before had no side by side; the yes still binds both revisions (`planDigest`), so what is written is right.
- Cure: read the names of the IDs with `readRecordLabels` as this person, and call only `UNOPENABLE_RECORD` hidden. Add one test with a filled link, for the owner and for a person who may not open it. The tests assert plain fields only (`merge-records.test.ts`), which is why this passed.

F2. Settle before the first real company: buttons nobody can place in the real sign-in.
- Where: `db/migrations/0392_closed_parts_together.sql:16` keeps `engineAction` closed in `addPopupActionRevision`; no change brings Merge duplicate, Date of a lot or Take an expired lot, and their old forms are gone.
- Case: a worker of Harbour Paint is refused lot X at shipping and is told to give the yes with a button that nobody there can add. A company whose customer links were set up before this has no "Customer access" button, so an open invitation cannot be revoked from its record.
- The lane says this itself, the brief kept closed things closed, and no company is live (ADR-0066). Hence filed.
- Cure: let the switch or change that turns the act on bring its button, let an upgrade add it for what was set up before, or open these entries (the owner's call).

F3. Date of a lot says more than it does.
- Where: `packages/canonical-model/src/step-catalog.ts:1373` says `compared: 'underLocks'`; `platform.stock_lot_date_set` (0393) is not given the day that was shown.
- Case: Ana reads lot X as 1 May and says yes to 1 June. Between the last look and the write Ben sets 1 July. Ana's day replaces it unread. The history keeps both; the old form compared nothing either.
- Cure: hand over the shown day and compare it under the lock, or say `before` with the sentence.

F4. A file named by the page is honoured for the reminder too: `packages/postgres-provider/src/send-paper.ts:84,237`. `sendReminder` gives no proof, so a value there can only be forged. The database compares version, digest, template and record under the lock, so no other file can leave. Cure: honour it for `emailPaper` only.

F5. A long link name can make a choice unusable: `customer-access-action.ts:40` joins definition, version and predecessor (74 characters besides the definition), and `step-engines.ts:571` refuses a choice over 200. The ID pattern has no length in it. Case: a link definition ID above about 126 characters could not be replaced. Cure: a short key per offer, or a higher limit.

F6. A right lost between the look and the write in "clock in someone" and in the change of place comes as a general error, not as the old sentence (`clock-named-action.ts:223-232`). Nothing is written. Cure: tell it as `notAllowed`.

F7. Two presses of one lot form at the same moment with different lots: the second insert does nothing (`ON CONFLICT DO NOTHING`, 0393) and is told as done for its own lot. Needs an altered form. Cure: compare the stored row with what was asked.

F8. A company that fixes the address on its email button makes it unusable for people who send by the role tick, because a typed address is refused to them. Say so in Customize.

F9. Wording: "Mark as sent" (`apps/web/src/surface-runtime.ts:5423-5424`) and the lot sentences name our label where the company renamed the button or has none.

F10. Record: status still "BUILDING" and Gates is a placeholder. Fill in before joining.

Debt the lane names, still there: the customer statement by email and "Links to send again" keep hand-made pages; the lot rule of a company stays on its page. RULE ZERO work for a next lane, not new here.

## What was tried and held

- Rights: `mayPress` asks the engine's whole right at the offer, the look and the yes, before and after reading. A forged link, record, company or invitation is refused, and tests forge both the review and the yes, on types nobody named.
- Change a link and Kept at: the right of the link that was answered is asked; the write is rehearsed; the seal is compared at the commit.
- Email: sent once by receipt and lock; a hidden address stands in no part, digest, hint or answer; a forged file fails in the database.
- Mark as sent and taken back: right to issue, grant bound to the input, send number compared.
- Customer access: only what `contactAccess` offers; no secret or link on the page; the yes stays at the sign-in. All seven acts are there.
- Expired lot: the key of the form is unique per company, person and key; a repeat tells only the caller's own.
- Merge: archive and edit rights, open work, stock and owed credits compared again under both locks.
- Fill lines: digest and claim compared by the write.
- RULE ZERO: entries of the one catalogue, on made-up record types, renamed and moved, also at 360 px. No page or engine that knows one type was found.
- Tests: no skip added, no test file deleted. Assertions of the deleted forms moved to the buttons; "a form names exactly what it may" became "a yes names exactly what was typed".

## New grants, migrations and permissions

Migration 0393 only.
- `request_key` on `platform.stock_expired_yes` and `platform.stock_lot_dates`, with two partial unique indexes.
- `platform.stock_lot_date_set(...,uuid)` and `platform.stock_expired_allow(...,uuid)` replace the older signatures; new `platform.stock_lot_form_did(uuid)`. All three SECURITY DEFINER with their own check, revoked from PUBLIC, EXECUTE to `north_star_runtime`.
- No new role, permission, account or tax. New surface reader 280.

## Not read

- `ci.yml`, `db/schema.snapshot.json`; `component-registry.ts` only in part.
- `staff-identity-http.ts` and the `/customer-links` page (not changed by the lane).
- The two joins as such.
- Fully: test helpers, older controls that moved, and the test changes for lots, clocks, kept at, credits owed and the customer link in the browser; these were only searched for dropped tests and assertions.
- 356563b206, except as said above.
