VERDICT: FIX

Reviewed: origin/packet/OO-1 at 74f4ebf80 (OO-1's own commits da16cb7bb..74f4ebf80; stack base origin/packet/TRAIN-3 5ea65f0fd), by git archive. THE BRANCH MOVED DURING THE REVIEW: tip is now 9f3fe42c4 (merges OO-2a fix round c0fafdb27 and ACCT-DOC-CORE 5f59e9bb7, plus one new OO-1 commit). I diffed 74f4ebf80..9f3fe42c4: migration 0142, test/postgres/open-item-carry-in.test.ts, OO-1.expected-red.json and the record are byte-identical, so findings 1-5 apply to the tip; finding 6 is about the new commit.
Read: AGENTS.md section 5 (gates, evidence depth) only; docs/execution/packets/OO-1.md; design note OPENING-OPEN-ITEMS.md at afcac907d (not in this tree); the design read result (amendments 1-10, 19) and its log; migration 0142 in full; function diffs against 0103 (writer), 0102 (void path), 0141 (deferred check); the carry-in PostgreSQL test in full; all 43 expected-red entries targeting 0142.
Not run: no PostgreSQL suite, no expected-red run, no unit run. Controls were checked statically (all 43 `original` texts occur exactly once in 0142; each of the 13 OO-1 mutations traced by hand to the assertion it names). M = db/migrations/0151_open_item_carry_in.sql, T = test/postgres/open-item-carry-in.test.ts.

FINDINGS

1. M:546-553 (comment M:539-542; record claim 9). A legacy number below the series' start is refused as "taken" although nobody has it and the series can never issue it.
   What is wrong: the guard treats every series-shaped number below `next_value` as already issued. That is true only from `start` upward. `number.start` may be 1..1,000,000,000 (packages/canonical-model/src/open-item.ts:284), the counter is created at `start` (0076:191-194), and `start` is frozen once the type is live (`openItemRoleChange`, open-item.ts:1581-1622), so 1..start-1 stay free for ever. Amendment 5 refuses only "a legacy number already issued, or one ... at or above its next number".
   Failing example: a type declared with prefix FN, minimumDigits 6, start 1000 precisely so old numbers stay free; nothing issued. Carry in old invoice `FN-000071`: 71 < 1000 -> `openItemCarryIn.legacyNumberTaken`. With start 1 the same number refuses `numberInSeriesRange`. So an old invoice in the series' own format can never be carried in, whichever start the owner chose.
   Also: the hint prints `next_value - 1` (T:643 asserts "numberInSeriesRange: 0"); "set your first new number above 0" says nothing. N must be the legacy number's value, and since `start` is frozen after activation the text should not promise a remedy that no longer exists.
   Fix: `legacyNumberTaken` only when the value is between `start` and the counter's last value (or present in `platform.open_item_issued_numbers`); admit a value below `start`; `numberInSeriesRange: <legacy value>` at or above next. Add a journey on a fixture with start > 1 (below-start carries; the series then issues `start`) and a control on that admission.

2. M:594-599 runs before the handler at M:600-606. A second carry-in of the same record does not refuse by name; `openItemCarryIn.alreadyCarried` is unreachable.
   What is wrong: the writer is called before the `BEGIN ... EXCEPTION` block. An adopted record is still open, its issue disposition is still `booksNotStarted`, and its balance still equals the confirmed amount, so a second call reaches `ledger_write_entry`, whose insert hits `ledger_entries_carry_in_key` (M:72-74) or `ledger_entries_document_key` (0079:254) outside the handler.
   Failing example: adopt the stranded 60.00 invoice, then adopt it again with a new request key (a double click once OO-2b exists): the caller gets a raw "duplicate key value violates unique constraint" (23505), not `alreadyCarried`. Nothing double-posts (claim 7 holds), but the refusal is unnamed, M:605-606 is dead, and no test exercises it (T has no second carry-in of one record).
   Fix: before the writer call, refuse `alreadyCarried` when a carry-in row exists for this entity and record; keep the indexes as the concurrency backstop. Add the journey asserting the name and an unchanged entry count.

3. Evidence gaps against the record's claims (AGENTS section 5: one discriminating red per silent-harm claim; elsewhere tests).
   a. Claim 8, M:530-538 (counterparty live, and in the item's company when company-scoped): no test and no control. The fixture's account type is not company-scoped, so the `AND p.legal_entity_id=$4` conjunct never executes. This is the company wall (note I7), a silent-harm claim. Example to add: carry into company A an item whose counterparty belongs to B, or is archived -> `counterpartyUnavailable`, journal unchanged; control: drop the conjunct.
   b. Design read amendment 8 names a red for OO-1 ("adopted taxed invoice voided, assessment not live"). OO-1.md:50 asserts the executor already withdraws and adds no test; "Filed" covers red 12 only. Add it or file it by name.
   c. Claim 5, M:518-519 `adoptMismatch`: tested, no control. Silent harm if lost (adopt a 100.00 invoice with 40.00 already applied for 100.00: AR 100.00 against aging 60.00). The note assigns red 7 to OO-2; say in the record that OO-2b carries the control, or add it here.
   d. No test at all for `alreadyPosted` (M:509), `figuresInvalid` (M:512-515), `linesRefused` (M:522-528), `modeInvalid`, `scaleExceedsCurrency` (T:543 `120.005` refuses as `amountMismatch` because the column rounded it first). M:509 looks backed by the later `dateNotBeforeStart` check (a posted issue is dated on or after books start), so it is a naming gap unless a document date can be edited after issue, which I did not check. `figuresInvalid` is the only guard that a create's total equals its balance: one test is owed.

4. M:39-40, M:544-546. Legacy numbers are compared without trimming.
   Failing example: `INV-71` and `INV-71 ` (trailing space from a spreadsheet export) fold to different values: the same old invoice carries twice, AR 240.00 for a 120.00 debt, until the seal's tie-out (OO-3) catches it. `FN-000001 ` also passes the series guard at M:546 and later sits beside the series' own FN-000001.
   Fix: refuse leading/trailing whitespace by name in the function (and `CHECK (legacy_number = btrim(legacy_number))`), or apply btrim in `legacy_folded` and the series match. Number over 120 characters and source key over 200 currently surface as raw CHECK failures; name them.

5. RULING NEEDED (orchestrator), not a lane defect: M:50, M:55-56, M:59-62. A voided carry-in keeps its legacy number and source key for ever. The note's section 3 specifies exactly these unconditional keys and the immutable table, and 0076 already says a void keeps its number; but design read amendment 4 presents the pre-seal void as the correction step and amendment 23 makes import undo "pre-seal voids".
   Example: carry INV-80 for 80.00 instead of 800.00 (source key `old:INV-80`), void it before the seal, carry INV-80 again for 800.00: `legacyNumberTaken`; with the source key: `sourceKeyTaken`. An undone import cannot be re-run with the same keys.
   Options: (a) keys apply to live carry-ins only (a once-settable void marker on the row, both unique indexes `WHERE` it is null); (b) rule that a voided number stays burned and say so in the refusal text and in AIM-8. Either way decide before OO-2b/AIM-8 build on it.

6. Tip 9f3fe42c4 vs the record. Commit 9f3fe42c4 adds production TypeScript: packages/postgres-provider/src/composed-application-runtime.ts:1929-1933 (`assertAgentOperationsPlannable` skips operations bound `openItem.carryIn/v1`).
   What is wrong: OO-1.md still says "OO-1 changes no TypeScript outside test/" (line 65-66), "nothing else in the kernel changes", record-claim head dbe597b3 and a `changedPaths` list without this file; the commit message says "Bridge disclosed in OO-1" and the record does not disclose it. The commit changes one file and adds no test: with the `continue` removed, nothing in OO-1 reds (the failing boot it fixes is not pinned).
   Fix: record the bridge (what it skips, owner OO-2b removes it), update record-claim head and paths, re-state the gates on the merged tip, and add one unit test: a release declaring a carry-in passes the plannable check, and an ordinary unplannable operation still refuses.
   Also: M:1 cites `docs/design-notes/OPENING-OPEN-ITEMS.md`, which is not in this tree; and the record's unit-test count (1453/1475, "nine bound moves" red) predates the merges at the tip (CORE's bcbfba7dd changed that test), so the Gates section describes a tree that is no longer the head.

FOR THE OWNER
The carry-in posts the right amounts on the right day; I found no path that loses or invents a cent. It should not merge yet: an old invoice numbered like the new series can never be brought in, a repeated carry-in fails with a database error instead of a plain refusal, and the wall that stops one company's item being carried against another company's customer has no test.
One decision is yours or the orchestrator's: whether a carry-in voided to fix a typo may be re-entered under its real number (today it cannot).

## Orchestrator ruling (2026-12-11)
FIX: all six findings, plus a ruling on 5.
(1) A legacy number below the series start is accepted as a carry-in (it was never issued by the series); the hint names the real next number.
(2) A second carry-in of one record refuses with alreadyCarried, decided before the writer runs; test and control.
(3) The listed tests and controls, including the counterparty and company wall and the amendment 8 red.
(4) Legacy numbers are trimmed and compared case-exactly after trimming, and the series guard sees the trimmed value.
(5) RULING: before the seal, voiding a carry-in releases its legacy number and source key, with the release recorded as a change fact, so a correction or an import undo can be re-entered, per amendments 4 and 23. After the seal, they are frozen.
(6) Test the new composed-runtime bridge, and refresh the record, the record-claim and the gates to the real tip.
Reviewer: Fable 5.2 (money: opening receivables; Mythos unavailable until Dec 15).
