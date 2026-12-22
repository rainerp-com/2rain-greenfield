Verdict: ACCEPT
61146fa4a967dd7cd4948b1f3e0e81207c9ed19f

Read: 1265824f4..61146fa4a, by reading only. Nothing was run. No migration, GRANT, REVOKE or SECURITY DEFINER in the diff.
Paths below: PG = `packages/postgres-provider/src`, WEB = `apps/web/src`.

## Blocking defects
None. No silent defect of medium or higher severity was found.

## The questions asked

**`withinHeldStaffSession` (PG/request-context.ts:1189): safe as used.**
- It has one caller, PG/billing-generate.ts:801, inside the transaction that already ran the write-mode check. That check locks the account FOR SHARE and the session FOR UPDATE, so neither can be disabled or revoked until it ends.
- The inner read still calls `staff_session_principal`. Its last definition (0047) tests revoked_at, both deadlines, account status and live membership in read mode too. Only the locks and the activity stamp are left out. An expired session is still refused.
- Another person cannot use it: the held value must be the same session object as the context's own, and the SQL still requires `verified = principal`.
- If work outlived the scope, it would lose only the lock, never the check.

**The preview (PG/billing-generate.ts:346, throw at :817) stores nothing.**
- It throws before the first draft write. The coverage rows and the request key roll back with the transaction.
- `mayPrepareInCompany: true` widens nothing: Generate never calls it, the gateway first checks the operation's permission in the shown company, and the record's stored company must equal it.

**Amounts, units and days.**
- The confirmation reads the stored proposal back. The grant is bound to that record revision, and Publish refuses any other revision. Cents are not rounded.
- Every plan the new form can build is shown in the unit it charges. Richer plans: see N3.

**Authority, Customize path, owner's rulings.**
- Edit and Publish are both checked before the record is touched, and again by each action.
- Both new change shapes are rebuilt whole by the staff worker. No step of draft, review or approval is skipped.
- No industry word was found in the new runtime code. No tax, variance or currency ruling is taken.

## Other operations that would hang the same way
All are older than this packet. They are loud, not silent, but serious: the staff runtime pool has 6 connections and sets no statement timeout (`apps/api/src/pilot-composition-root.ts:94`), and the stuck transaction also holds the live-release pointer FOR SHARE, so it can hold up a go-live. Found by reading, not reproduced.

- **H1. Typing a price over a looked-up price.** The held transaction opens at PG/module-runtime-interpreter.ts:2080. `resolveStoredValues` calls `authorizeOverride` at :4904 (passed in at :2323 for the record and :2578 for its lines), which calls `authorizeResolvedOverride` at :2181. That is `packages/runtime/src/semantic-operation-gateway.ts:2453`: a policy decision with no `withRecordCompanyPolicyClient`, so PG/current-policy.ts opens a second write-mode transaction for the same session.
  Example: list price 10.00, a signed-in person types 9.00, Save waits for ever.
- **H2. Filling lines from a template when a line rule reads a linked record.** The held transaction opens at PG/module-runtime-interpreter.ts:1672. `#authorizeValidationReads` at :1764 decides on a second connection. The same call at :3130 and :3333 is wrapped, this one is not. Lines whose rules read no linked record are not affected.
- Fix expected for both: wrap the call in `withRecordCompanyPolicyClient`, as :3095 does. Test: the same step by a real staff session, with a time limit. Demo identities cannot show it.
- Looked at and clear: PG/module-runtime-interpreter.ts:1602, 2854, 3095, 3110, 3130, 3148, 3333 and PG/document-attachments.ts:1274 decide on the held client. The read-backs in custody, ledger, docgen-bill, docgen-collect and line-stock-draft run after their transaction ends.
- How I searched: a text script over every trusted transaction opened in `packages` and `apps`, following helpers by name. A callback handed over through an object could be missed.

## Non-blocking notes
- N1. PG/billing-generate.ts:1180: the preview leaves out drafted lines that confirming will withdraw. Example: 90.00 is drafted, the order is moved to next week, the review says "Nothing new to charge", and Confirm takes the 90.00 off the draft. The result is right; the sentence should say so.
- N2. For the same reason, re-drafted charges are listed as if they were extra. "Replaces CAD 90.00 already on the draft" would be clearer.
- N3. `planPriceUnit` (packages/customization/src/booked-record-draft.ts) ignores `perQuantity`, `minimumDuration`, `minimumTerm` and discounts. A 5.00 fee per unit on 20 units reads "CAD 5.00 once, at the start" but charges 100.00. The signed-in forms cannot build such a plan and the worker refuses it; a plan added by an operator can reach this page. Return null for those plans, and add a unit case.
- N4. Reviewing a price edits the record even if nobody confirms. Any unissued draft charges of that record then go stale and need Generate again. The page does not say so.
- N5. "Applies from" does not say that the price is chosen by when the billed time opens, not day by day.
- N6. WEB/surface-runtime.ts `submitRatePrice` never compares the record's company with the one in the address. A hand-made address could say "this company" about another one. Publish still checks the permission in the record's own company, so no authority is gained.
- N7. `matchesBookedRecord` does not repeat the form's rule that the booked type is owner-built and readable. An AI-drafted set could therefore book a built-in type. It still needs approval, but the comment "admits nothing the forms could not have produced" is too strong.
- N8. The price form allows 2 decimals even where the plan's slot allows more. It is refused in words.
- N9. Generate, and now its preview, uses two of the 6 pool connections. Six people at once could each hold one and wait for a second. Older than this packet, but newly reachable by signed-in people.
- N10. A price published between review and confirmation changes the drafted amount. The record says so; the draft invoice shows it before issue.

## Controls
- Script check: 345 control entries point at a file this diff changes, and each `original` occurs exactly once at the tip. The packet edits no older control file.
- The eight new controls each remove what they name. Two limits:
  - `rf1-unbuilt-change-admitted` breaks only the branch for a new invoice. The branch for an existing invoice, and `matchesBookedRecord`, have unit cases but no control.
  - `rf1-preview-amount-shown` halves the row amounts, not the total, so the total has no control of its own.
- `withinHeldStaffSession` has no control or test that a session revoked or expired before the inner read is refused. Worth adding.

## Join notes
Conflicts from `git merge-tree` against each branch as fetched during this review:
- All rows: `package.json` and `test/helpers/reachability-producers.ts`, except OWNER-DISTRIBUTION-1, which conflicts in `package.json` and `scripts/run-matrix.sh` only.
- BATCH-251L: also `ci.yml`, `run-matrix.sh`, `change-title.ts`. It uses shards 186 to 188, and this packet also takes 186.
- UNIT-STOCK-2: also `ci.yml`, `packages/customization/src/index.ts`, `serving-gateways.ts`, `semantic-operation-gateway.ts`. It also takes shard 186. Keep both gateway overrides.
- STORAGE-ON-1 and GO-LIVE-WAIT-1: also `ci.yml`, `run-matrix.sh`, `docs/operations/staff-signin.md`. STORAGE-ON-1 and OWNER-REPAIR-1 also `expected-red-live-target.test.ts`; OWNER-REPAIR-1 also `run-matrix.sh`.
- OWNER-REPAIR-1 also changes `linked-document-draft.ts` and `learn-tour.test.ts`, which merge cleanly as text. Recheck the exported `openDocument` and the button counts.

## Not verified
- No test, typecheck, control or browser journey was run. Every count in the packet record is the lane's own claim.
- H1 and H2 were not reproduced.
- AI drafter parity was read in the unit test, not run.
