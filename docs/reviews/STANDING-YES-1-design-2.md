# Second read of the design of STANDING-YES-1, DESIGN 2 at c1b5b0b5ef, by the same reader

ACCEPT WITH MUSTS (three; all fit on the page and in slice 2. Slice 2 is not done, and slice 3 not designed on it, until 1 and 2 stand.)
Code read at aa2877782a, page at c1b5b0b5ef. "interpreter" = packages/postgres-provider/src/module-runtime-interpreter.ts, "canonical" = packages/canonical-model/src.

**MUSTS**
1. **"Set a field" is the whole Edit of a record, and nothing says which fields.** The program sends any field in `patch` (workflow-sdk.ts:595, 636). The catalogue says "one field, never an amount" (step-catalog.ts:1980), but only a linked step is held to that. Section 7 is a list of operations, not of fields.
   - One yes "Edit customers, 50 a day, no amount" lets code raise a credit limit (other people's orders then pass), lift a credit hold, or change the default tax code (closed by ruling 6), payment terms or a price. It can also tick the yes-or-no field that shows a record to everyone outside (outside-view.ts:740-762), or change "do not touch" itself.
   - Two yeses pass the limit: Edit the amount to 5.00, move with 5.00 counted, Edit it back to 5,000.00.
   - `givesRight` is "no" for `move`, `setField` and `changeLink`, though a stage or a yes can open a record outside, and a link can name who sees it as their own (`ownRelationId`, role-reads-schema.ts). The contract digest does not notice when a field gets such a meaning later.
   - Cure: the terms NAME the fields; anything else in the patch waits for a person. Use the judges that exist (canonical/app-alone.ts, `gateIds`, `fieldIsWorkedWith`), not a new one. Never: tax, currency, unit, what shows a record outside, "do not touch", a field another live yes counts by. An amount only as the measure of that same yes. A field something works with: only by name, with that said at the signing. The meaning of the named fields and of the move's target stage goes into the contract; `givesRight` becomes `design`.
2. **A plain move or Edit can reserve or free stock in its own transaction, and slice 2 counts nothing of it.** A company's "Lines take stock" names moves that place and release a hold. The move writes the reservation (interpreter:16029, `applyLineStockHold`), and what it frees goes to the next record waiting (`passOn`, just below). Saving a line changes the hold too (interpreter:18425-18475). `proposalProblem` (canonical/workflow-rests.ts:47) does not ask about this, so 50 "Confirm" moves a day with `none` can reserve the whole warehouse. Section 10 says `design`, "whoever has not looked counts it as yes", but no step in sections 3 to 5 looks.
   - Cure: `_prepare` and `take` work out money, stock and right for THIS act on THIS type. "Yes" without a fitting measure is not signed. For slice 2 it is enough that moves which place or release a hold, and Edits or new lines of such records, wait for a person; later `quantity` may read the reservations.
3. **The guards for `ask:` are not tied to the record, and "a key derived from it" cannot be asked in SQL** (my old must 6, half cured). The derivation is in TypeScript. `workflow_proposal_done` copies the changed record without comparing it with the proposal's `record_id` (0394:239-274). So a taken-over page server can use one lease on ANY record of the type, past "do not touch". `standing_yes_kept` can also be made to run early (our own commit does `SET CONSTRAINTS ALL IMMEDIATE`, record-writer-transaction.ts), and something written after it.
   - Cure: `take` writes the allowed pairs of operation and key on the `standing_yes_asks` row, as 0363 does with `line_keys`. The record must be the proposal's own, or for a new one the record it is made from (as `daily.otherRecord`, 0255:346). After the figure was checked, the guards refuse any further audit row under that lease.

**1. My nine musts and the rulings**
- Musts 1, 2, 3: cured by waiting (section 9). 4: cured (3b). 5: cured (section 4 step 3; the marks are in the catalogue). 6: half, see MUST 3. 7: cured (section 2), but the contract misses what MUST 1 names. 8: cured (sections 2, 5), with one gap: an EMPTY amount field is not in the list of refusals; say "no figure: a person". 9: cured ("Ends by").
- Rulings 2, 3, 5 to 10: done. 1 and G wait, rightly. 4: half. 11: done, but I do not find DOOR-2's "what apps did" and "far more than usual" on the page.

**2. The new mechanisms**
- (a) Two logins: no act doubled or lost; the proposal row decides, and a person can always take it first. To say: one process holds both logins, so section 6 must also describe both taken over together. After the third lost lease nobody holds a lease to call `_waits`, so `claim` writes the reason itself (0255:293-330 does). Who hands the robot the plan (`workflow_proposal_rows` tells it nothing)? `answered_by` must be the robot, or 0394 never ends the proposal.
- (b) MUST 3.
- (c) Counter: signing again gains nothing. But the day's row has no measure, currency or unit: signed again the same day in another currency, the sums mix. Keep the sum per measure and currency or unit, the count over all.
- (d) Not tried again: safe, but it stops rightful ones. What only came after the day was full never goes tomorrow, and a new signature sends all of it at once. Tell "the day is full" from "refused"; hang `standing_yes_asks` on proposal AND authority.
- (e) Digest: right. Leave words out by named keys (label, help), never by "is a text": a fixed text that an act WRITES is no word. A new field on the same type ends its Edit's yes; harmless, and gone with named fields.
- (f) One table for each measure: right, with the empty amount (point 1) and the early run (MUST 3) closed.

**3. What else a move, a field or a new record sets off**
- In the interpreter's path I found no posting, no stock movement and no email in the same transaction, only holds (MUST 2) and following records. Followers not listed wait for a person: right. Moves with an approval, steps or `opens` are refused (workflow-rests.ts): right.
- Billing marks: a billed line cannot be edited where a lock is declared (`requireNotInvoiced`): right. But a stage decides what may be billed and seen; the signing should name what the target stage opens.
- `makeRecord` takes only the source record from the program, and only a button that makes its record once: right.

**4. Table, rows not checked last time**
- Right: archive and restore (a workflow may prepare them, an app may not ask), an app's new record, `makeRecord`, `makeSlip`, `billLines`, `billTime`, `handOver`/`return`/`collect`/`endLost`/`moveBooked` (not prepared yet), `dateLot`/`holdStock`/`addCode`/`makeCode` (not prepared).
- Wrong: `move`, `setField` (MUSTS 1, 2). `fillLines` says money "no", measure `none`, but it writes lines with amounts (gateway, `binding.amounts`): make it `design`, with a figure.
- Doubtful: `markSent`, `takeBackSent`. The catalogue itself says "a person says what they did themselves" and "a person says what they know". Under a standing yes, code would testify for a person: preparing yes, slice 3 no.

**5. For the company, not us**
Which fields (within MUST 1's "never"). Whether what did not fit in the day goes on tomorrow or waits. Whether what already waits at the signing goes at once, with the number shown. The rest is safety, and ours.

**SHOULDS**
- `_go_on` is on the pages' login with no signature, yet section 6 says that server cannot "start a yes again": make it a signed decision, or say it can lift a stop.
- Section 7, "every operation that a person has to confirm for its own sake", read literally also closes slices 3 and 4: say which confirmation is meant.
- Write on the page that an ask without a mark counts as `person`.

**Not checked:** how followers' keys are made; whether an approval falls when an Edit comes after it; whether an outside view changes at once with its field (read in the design checks, not the SQL); the SQL of slice 2 (not written). No tests, no database, nothing changed.
