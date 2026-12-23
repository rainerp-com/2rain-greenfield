# SERVICE-DUE-1 — Something is due again after so many days or so much use, for any record type

Status: BUILDING (first slice)
CI tier: pending full
Branch `packet/SERVICE-DUE-1` from `packet/BATCH-257` 0a19fed0e. No permission, grant or role added.

## Start
- **Exists, reused:** one declaration per Customize change kind, giving the form and the AI drafter (`change-kinds/descriptor.ts`); a button that creates a linked record and copies fields and links (`declareDocumentGeneration`, `docgen-capability-executor.ts`, once per source under a lock); stages on owner-built types; number and date fields; the company's business day; a page over all types reached from the menu (`/?openAccounts`).
- **Missing:** nothing says "due again"; no number is known as a meter, so a lower reading is stored without a word; a follow-up button is either once for ever or on every press, never "once until the last one is finished"; no list of what is due.
- **Slice:** (1) one new change kind: on any owner-built record type, due again after an interval of days or months and/or use, constant or from the record's own field. (2) A meter is read from the linked records that carry a reading and a day (a return, a check, a job, a plain reading). A lower one needs a reason; "new meter" starts anew. (3) Due is worked out when read. Last done is the latest finished follow-up, so undoing or correcting that record corrects it; nothing is copied back. Shown on the record and in one "Due" page. (4) The existing create button gets "again when the last one is finished".
- **Left for later if the slice grows:** list filter, the note beside a booking, the warning at a move (needs BOOKING-EDGES-1, not in this base).
- **Why a new kind:** no existing kind carries an interval, a meter and a last-done source; the button is a widened existing kind.
