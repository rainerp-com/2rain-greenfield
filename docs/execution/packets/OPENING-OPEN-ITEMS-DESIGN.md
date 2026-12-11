# OPENING-OPEN-ITEMS-DESIGN — unpaid invoices and bills from the old system enter the books once, at cut-over

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration, no tests · Critical paths touched: none · stops: none taken (four named, note §10).
Base `origin/packet/TRAIN-3`. Note: `docs/design-notes/OPENING-OPEN-ITEMS.md`. Charter: ACCT-DOC-POSTING design read
amendment 22 (and 18, and the stranded-payment gap of its section 2), `origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea7902`.

## Summary
An opening item is an ordinary record of any declared open-item type (built-in or Customize), created open by a
declared carry-in operation with the amount still owed at cut-over, whose posted position is one `opening` entry
(control account vs opening balance equity) dated the cut-over day. A seal checks the totals to the cent and closes
the books through the cut-over day. Adopt mode fixes the stranded payment.

## Claims
1. One generic block: `openItems[].carryIn`, binding `openItem.carryIn/v1`, no first-party name in SQL (note §2).
2. No new writer: carry-in calls `ledger_write_entry` once; `opening` may touch a control role only for reason `openItem.carryIn` (§3).
3. I1: at seal, Σ carried outstanding per currency and direction = the old system's declared control balance, exactly (§4).
4. I2/I3: GL control at the cut-over day equals I1; opening equity nets to zero or to an exact acknowledged residual (§4).
5. I4: nothing dated on or before the cut-over day posts after the seal; ordinary pre-start issues still refuse (§4).
6. I6: aging equals the control for every day after the seal; the stranded payment refuses by name until adoption (§4, §5).
7. Existing rows: none migrated (ADR-0066); migrations only add.

## Decisions
- The earlier ONBOARDING-IMPORT-1 and LEDGER-REPORTS-1 open-item cut-over passages are consolidated here; this note wins where they differ (date of entries).
- One entry per item (writer allows one call per transaction; void mirrors a whole entry).
- Carried items have no lines and no tax; total = balance = outstanding.
- Void of a carried item mirrors its opening entry; dated the cut-over day before the seal, the commit day after.
- The seal reuses `ledger_set_closed_through` and adds a sealed flag that survives a reopen.
- No design skill exists under `.agents/skills/`; followed `mission-cadence` and the ACCT-DOC-POSTING note's shape.

## Slices (each about one day; all Critical; serial with posting-kernel lanes)
- OO-1 CARRYIN-KERNEL: one migration (tables, writer admissions, disposition reason, apply check, void mirror, number guard). After ACCT-DOC-CORE.
- OO-2 CARRYIN-OPERATION: schema, compiler, Customize member, executor (create, adopt), unapply guard, IMPORT join. No migration. After OO-1.
- OO-3 CUTOVER-SEAL: one migration (declared controls, seal, books-start guard), company-page panel. After OO-2.
- OO-4 CARRYIN-FIRST-PARTY: built-in types declare carry-in, labels, demo journey. No migration. After OO-3 and ACCT-DOC S1/S2.

## Controls (named for the build; silent-harm only; note §6)
- OO-1: manual opening line on AR; opening dated off C; opening after seal; booksNotStarted end treated as posted; pre-seal void dated today; concurrent duplicate carry-in; cross-company carry-in; tax leg on a carry-in.
- OO-2: adopt with outstanding ≠ balance; unapply of a pre-start application.
- OO-3: 1-cent control mismatch seals; manual entry dated C after seal; books start after an unposted issued item; seal with unadopted items; unacknowledged residual; exact-money cases.

## Gates
`scripts/check-records.sh` (docs-only commit). Design read owed before any build.

## Owner and accountant decisions (Recommended)
- D1 Opening entries dated the cut-over day (books start − 1). D2 Carry only what is still owed. D3 Keep the old number.
- D4 Unapplied payments/credits carried as credit items. D5 No tax on carry-in; credits choose their tax code.
- D6 Void after seal = never owed (opening equity); write-off = credit note to bad debt. D7 Seal is one-way (owner).
- D8 Non-zero opening-equity residual only by exact acknowledgment. D9 Each currency carried and tied out separately, no FX.
- D10 Aging by original due date. D11 A person confirms; the assistant prepares.

## Test it yourself
Read note §0 and the worked example in §4; each build slice gets its own block.
