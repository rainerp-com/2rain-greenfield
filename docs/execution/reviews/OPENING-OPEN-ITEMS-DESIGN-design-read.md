GO
(GO with 24 amendments. The shape is right; three kernel details cannot work as written and are fixed inside OO-1. Nothing here is parallel: it is one chain.)

Read: packet record and docs/design-notes/OPENING-OPEN-ITEMS.md at afcac907d; base origin/packet/TRAIN-3 5ea65f0fd; ACCT-DOC design read ec3ea7902; ACCT-DOC-CORE c928c240d with its migration 0141 (built, not on main); GL-CLOSE-FX, AI-IMPORT, INTEGRATIONS, BILL-CLAIM records; ACCOUNTING-STATUS-1 design read; ADR-0093 sections 6 and 8; AGENTS sections 6-7.

1. GENERIC BLOCKS AND REUSE: yes, with four overlaps to remove
- Generic: one `openItems[].carryIn` declaration, one binding, by canonical ID, usable from Customize (`declareOpenItemCarryIn` beside `declareOpenItem`), no first-party name in SQL. No second writer: one `ledger_write_entry` call per item.
- Every citation I checked exists and says what the note says: writer 0103:21 (one call :36-38, mirror must be kind posting :40-51, dates :72-74, manual/opening refuse control :94-95, posting admits control only for openItem.issue/void :102-107); 0102:312 `openingNotYet`; 0102:430/573; 0102:539-545; 0103:213-215 and :253-265; 0083:123-144 and :159; 0083:312-331; 0076:124-156 and :178-201; 0074:156-165 and :428; 0071:273; gateway :667 and :1693; apply.ts:369; open-item executor :63-82.
- One citation is already superseded: ACCT-DOC-CORE's 0141 replaces `open_item_verify_post` (:116), `open_item_post_plan` (:173), the binding and facts functions. It does not touch the void function or the writer. OO-1 edits 0141's versions.
- Overlap 1: `ledger_cutovers` copies `books_start` (already on `ledger_companies`) and needs a row for companies that already started, against "only add". Overlap 2: three reconciliation stores for the same totals (`ledger_cutover_controls`, INTEGRATIONS 3.6, AI-IMPORT N4). Overlap 3: three designs lift `openingNotYet` (X36, INT-7, this note's rules 2b/2c) and no packet builds it. Overlap 4: the seal's checks are GL-CLOSE-FX CLOSE-2's readiness checklist under another name, and "the Cut-over panel on the company page" is a one-off screen.
- Stale: the note says no AI-IMPORT branch existed. It does, and it still says "INT-7 builds it, Dr AR / Cr opening clearing at books start"; its undo "reverses the opening entry".

2. INVARIANTS: right in intent; three do not hold as designed, and several have no red
- Pre-seal void "dated C" cannot post. A mirror must be kind `posting` (0103:41) and a posting before books start refuses (0103:74, 0102:541). Red 8 cannot pass.
- The number guard stops a series for good. The allocator moves the counter, a refusal rolls it back, the next issue draws the same number (0076:191-200), and numbers are gap-free.
- Lock order contradicts itself. Writer rule (c) must read the cut-over row after the company row (lock 3); the seal locks them the other way round. ADR-0093 section 6 says close "locks one row and nothing else".
- Void of an adopted item: "tax withdrawal is a no-op" leaves its real tax assessment live (ACCT-DOC amendment 20 keeps that red).
- I3 speaks of a "home currency"; none exists until GL-CLOSE-FX D1 is ruled.
- Red 5 does not discriminate: with the closed-through step removed, a manual entry dated C still refuses at 0103:74.
- Unique legacy number per company and type refuses two suppliers who both sent bill "1001".
- After the seal there is no way at all to add a forgotten unpaid invoice or bill (issue refuses before books start; carry-in refuses after seal; manual journals refuse control accounts).
- No red for: I2 (`glMismatch`), seal racing an in-flight carry-in, payable and credit-side signs (every red is a receivable debit), role/subledger mismatch on the new opening admission, `undeclaredCurrency`, post-seal void date, replay making a second entry.
- Stock is not touched (opening stock is ONBOARDING S3). "To the unit" does not apply here.

3. MIGRATIONS AND EXISTING TENANTS: safe, with two conditions
No production tenant (ADR-0066); additive tables; `opening` entries cannot post today, so the date and seal rules change nothing that works. Conditions: (a) the deferred-check change must not newly refuse an application between two ends that are both unposted, which works today for every declared type (0141:127-132); (b) the rename `unpostedEnd` -> `carryInRequired` is a declared exception to ACCT-DOC amendment 7 (amendment 18 wins), recorded.

4. PARALLEL SPLIT: honest (serial), not day-sized
Same files, must be serialised:
- OO-1 x ACCT-DOC-CORE (0141): stack on c928c240d. OO-1 x BC-1/BC-2, x GL-CLOSE-FX FX-1 and REVERSE-1 (`ledger_write_entry`), x the opening-journal packet and INT-7 (0102:312), x ACCT-DOC S1/S2.
- OO-2 x ACCT-DOC-CORE and S1/S2: open-item-schema.ts, open-item.ts, reader-rungs.ts, open-item-capability-executor.ts, semantic-operation-gateway.ts (CORE edited all five), capability-children.ts. OO-2 x INT-7 (both set `joinsRecordWriterContext` on the same executor). OO-2 x any lane taking "schema v7".
- OO-1 x OO-2: the kernel reads the compiled binding, so the declaration must exist first (CORE shipped both in one packet for the same reason).
- OO-3 x CLOSE-1 (bookkeeping/definition.ts, books Tasks, `ledger_companies`, the books-start function) x the statements/tax-return mount (bookkeeping/reports.ts, release JSON).
- OO-4 x S1 x S2 x S3 x BC-4: release JSON, sales and purchasing definition.ts, seed.ts, goldens, name-law baseline.
Size: OO-1 about two days as written, 1.5 with amendments 2, 3 and 5. OO-2 about two days: split. OO-3 1.5 days, one with amendment 12. OO-4 one day.

5. OWNER DECISIONS
- D2, D8, D10, D11: sensible. D11 matches the standing ruling (a person confirms; an "assistant may confirm" setting is a later kernel ruling).
- D1 date = day before books start: sensible, agrees with LEDGER-REPORTS-1:83. ACCOUNTANT. ADR-0093 section 8 says "at books start" and "live position", so it needs a dated ADR amendment (amendment 21).
- D3 keep the old number: sensible. LAWYER/ACCOUNTANT: a carried invoice has no lines, tax or registration number, so it must never print as a tax invoice. Owner picks the first new number.
- D4 unapplied payments as credit items: ACCOUNTANT (customer deposits are often a liability, with tax on deposits).
- D5 no tax on carry-in: sensible. ACCOUNTANT: GST/PST on credits against old invoices; bad-debt relief; sales made in 2rain before books start must be in the old books and returns.
- D6 void after seal hits opening equity: ACCOUNTANT.
- D7 one-way seal: too strict as written (amendment 13). OWNER.
- D9 each currency on its own, no conversion: ACCOUNTANT, and it meets GL-CLOSE-FX FX-1 (amendment 19).

6. CONTRADICTIONS
- GL-CLOSE-FX I7 (only Close and Reopen move closed-through, each audited, setter revoked) and ACCOUNTING-STATUS amendment 10 (close refuses a date before books start): the seal calling the setter with C breaks both.
- AI-IMPORT AIM-7b/AIM-8, INTEGRATIONS INT-7, ONBOARDING S4: date, account name, builder and undo differ from this note.
- ADR-0093 section 8 mechanism and section 6 lock rule (above).
- Budgets: the 90 s / 1 GB compile limits are untouched by OO-1..3 on fixtures; OO-4 enlarges the first-party release. TRAIN-3 round 1 went red on the PostgreSQL shard budget. The packet record is inside the 80-line limit. A two-day OO-1 sits on the two-day branch limit.

AMENDMENTS (each build packet carries the ones that name it)
OO-1 CARRYIN-KERNEL
1. Base on ACCT-DOC-CORE c928c240d plus OO-2a; edit 0141's versions of the deferred check and plan; merge only after CORE lands; take the next free migration number at the train.
2. No `ledger_cutovers` table. Put `cutover_sealed_at` and the seal grant on `platform.ledger_companies`, the row every writer already locks FOR SHARE. C is computed as books_start - 1. The seal takes that one row FOR UPDATE and reads every sum after it holds the lock. Red: a carry-in in flight while the seal runs is either counted or refused, never missed.
3. The seal does not move closed-through. The sealed flag plus the existing before-books-start refusal already stop every entry dated on or before C. Replace red 5 with: after seal, a posting-kind and a manual entry dated C both refuse and the journal is unchanged.
4. Pre-seal void of a carried item: state the kind and reason. Kind `opening`, reason `openItem.carryInVoid`, dated C, admitted by the writer only as the mirror of that record's carry-in entry, with its own unique key (one per record). Post-seal void: the existing posting/`openItem.void` mirror dated the commit day. Reds: red 8 as written; a second pre-seal void posts nothing; a post-seal void is dated on or after books start.
5. Do not add a refusal to `open_item_allocate_number`. The carry-in refuses a legacy number already issued, or one inside the type's own series at or above its next number (`openItemCarryIn.numberInSeriesRange`, "set your first new number above N"). Red: after a refused colliding carry-in the series still issues its next number.
6. Legacy-number uniqueness for payable types is per counterparty (two suppliers may share a bill number); receivable stays per company and type.
7. Deferred check: refuse only when the two ends differ (posted vs books-not-started), by the new name. Two unposted ends keep applying as today. Record the rename as the one exception to byte-identical. Red both ways.
8. Void of an adopted item withdraws its existing tax assessment and posts no tax leg. A created carry-in has none. Red: adopted taxed invoice voided, assessment not live.
9. Carry-in refuses while C is later than the company's today (`openItemCarryIn.cutoverNotReached`).
10. Add reds: opening line on a control account whose role does not match its subledger; one payable and one credit-side carry-in with exact signs; replay with the same request key makes one entry.
OO-2 CARRYIN-OPERATION
11. Split. OO-2a (first, start now): schema, compiler binding, `declareOpenItemCarryIn`, compile refusals, older-reader refusal by name; take the next free schema version at build, not "v7" by assumption. OO-2b (after OO-1): executor create and adopt, review preview, unapply guard, `joinsRecordWriterContext` (this packet owns it; INT-7 reuses it), capability-children entry. Reds 7 and 11 in OO-2b.
OO-3 CUTOVER-SEAL
12. The seal preview is one ledger read (declared vs carried vs GL per currency and direction, residual, unadopted count) shown through the existing books Task and review surface beside Books start, not a bespoke panel; register its checks in CLOSE-2's checklist when that lands. It is the only tie-out for opening receivables and payables: INTEGRATIONS 3.6 and AI-IMPORT N4 read it.
13. D7: add "Unseal" in the Reopen shape (owner permission, typed reason, one audit row), allowed only while no period after C is closed. Without it a forgotten opening invoice can never be entered. A late opening item after the first close is a follow-up needing the accountant. Stop for the owner's ruling on D7 before building this part.
14. I3 is per currency: opening equity nets to zero in each currency, or the person acknowledges the exact residual per currency. No "home currency" wording until GL-CLOSE-FX D1 is ruled.
15. Add reds: `glMismatch` (an entry on the control account that bypasses carry-in), `undeclaredCurrency`, seal vs in-flight carry-in (amendment 2).
16. Guard 6 refusal text names the two exits (choose a later books start, or void and re-issue after books start). Guard 5 text names the adopt step.
OO-4 CARRYIN-FIRST-PARTY
17. A carried item never renders as an invoice or bill document: detail, print, customer link and statement show "Balance brought forward" with the old number and original gross. Red: document generation on a carried invoice refuses or prints the brought-forward form.
18. Measure the Customize sandbox compile (discovery subtests 48-50) before and after; the 90 s and 1 GB limits do not move; register PostgreSQL files inside the shard budget (ACCT-DOC amendment 16). Re-run reds 1, 2, 6, 7, 12 plus the payable sign red on the shipped release.
All OO packets
19. FX seam: whichever of OO-1 and GL-CLOSE-FX FX-1 lands second adapts. After FX-1 a foreign carry-in needs a rate and home amount at C; until then foreign carry-ins post in their own currency only. Say so in the record.
20. One confirmation per item is unusable past a few dozen items. The list-bound single decision (ONBOARDING S4 / AIM-7b) is required before the first customer and is named in the order below.
Orchestrator
21. Write the dated ADR-0093 section 8 amendment (opening items dated books start - 1; position fixed at carry-in, later changes posted by their own documents). Take D1 as Recommended now, flagged for the accountant, reversible before the first customer. Lanes do not edit the ADR.
22. Name one owner for the non-control opening journal (the `openingNotYet` lift). Recommended: LEDGER-REPORTS-1 S2 as a one-day packet OPENING-JOURNAL, serial on the writer, carrying rules 2b and 2c. INT-7 does not lift it.
23. Corrections to sibling designs before their builds: AI-IMPORT AIM-7b depends on OO-3 and OPENING-JOURNAL (not INT-7) for open items, dates C, account role `opening_balance`; AIM-8 undo of opening positions = pre-seal voids, refused after seal. INT-7 shrinks to reading QBO, mapping and calling carry-in and control-put. ONBOARDING-IMPORT-1 and LEDGER-REPORTS-1:91 yield to this note on date.
24. GL-CLOSE-FX CLOSE-1 keeps I7 unchanged (amendment 3 removes the conflict) and treats a sealed company's C as the floor for Reopen.

BUILD ORDER
Wave 1 (start now, one lane): OO-2a declaration half, on ACCT-DOC-CORE c928c240d (under a day). Nothing else in this design can run beside it. Owner and accountant answer D1 and D7 during this wave.
Wave 2 (serial): OO-1 CARRYIN-KERNEL, stacked on OO-2a (1.5 days); it may start the moment OO-2a's binding compiles and merges after CORE lands.
Wave 3 (serial, after OO-1 merges): OO-2b executor (one day). OPENING-JOURNAL may run here, serial with every writer lane.
Wave 4 (after OO-2b and the D7 ruling; serial with CLOSE-1 and the reports mount): OO-3 CUTOVER-SEAL (one day).
Wave 5 (after OO-3, ACCT-DOC-RECEIVABLES and ACCT-DOC-PAYABLES): OO-4 CARRYIN-FIRST-PARTY (one day).
Wave 6 (before the first customer): batch carry-in through the import job (ONBOARDING S4 / AIM-7b), then INT-7 for QBO.
Kernel chain, one at a time: ACCT-DOC-CORE -> OO-1 -> (BC-1, FX-1, OPENING-JOURNAL, S1, S2 in the orchestrator's order).

FOR THE OWNER
The design is right: an old unpaid invoice or bill comes in once as an ordinary record, for the amount still owed, through the one existing posting path, and any business type built in Customize can use it.
One piece can start today. The generic part is about four more working days in a single chain; the built-in invoices and bills then wait for the Sales and Purchasing switch-overs, and importing a whole list in one confirmation is a further piece needed before the first customer.
Two answers are needed from you with your accountant this week: opening entries dated the day before the books start, and whether a sealed cut-over can be unsealed (I recommend yes, with a reason, until the first month is closed).
For the accountant and lawyer: customer deposits carried in, tax on credits against old invoices, foreign-currency balances, and that an old invoice must never be re-printed as a tax invoice.

NOT VERIFIED: whether OO-1's fixture tests can be built without OO-2a's compiled binding (assumed not, from how CORE was built); AGENTS.md beyond sections 6-7, its headings and size rules; the plan beyond :692-694 and a keyword scan (I found no open-items cut-over passage in it); 0141 beyond its function list and the deferred check; ONBOARDING-IMPORT-1-s1 and LEDGER-REPORTS-1-s1 branches; MULTI-ENTITY, INV-VALUATION and PROCURE-TO-PAY notes; whether a series' first number is owner-settable today; whether books start may be set in the future; day estimates are judgement. Tax and legal points are for the accountant and lawyer, not rulings.

## Orchestrator ruling (2026-12-11)
GO, 24 amendments adopted. This is the single opening engine: INTEGRATIONS INT-7 and AI-IMPORT AIM-7b/AIM-8 money half use it and are held behind it. Wave 1 launched now: OO-2a declaration half, stacked on packet/ACCT-DOC-CORE (one lane; nothing else beside it). D1 opening entries dated the day before the books start and D7 a sealed cut-over may be unsealed with a reason until the first month is closed: taken as recommended, owner and accountant told.
