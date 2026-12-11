GO
(GO for intake, profiling, the mapping plan, the review screen and the eval. AIM-7b and the money half of AIM-8 are HELD until amendments 22-26 and 28 are met. Only the test data, and with one stated risk the file-checking code, can start today; see BUILD ORDER.)

Read of origin/packet/AI-IMPORT-DESIGN @ 82ad03b82 (2 docs files, 467 lines, no code) on base origin/packet/TRAIN-3 c3910fd26 (tip now 5ea65f0fd, a docs commit on top; migration top 0140; origin/main aae9fe1a0). Also read: AGENTS.md, ONBOARDING-IMPORT-1.md :60-194, INTEGRATIONS.md sections 2-6 and 10, AI-EMPLOYEE.md sections 6-7 and its taint rows, and tonight's design reads for INTEGRATIONS, FILL-FROM-FILE, AI-EMPLOYEE, ACCT-DOC-POSTING and ACCOUNTING-STATUS-1. Read-only; nothing edited, no pnpm, no checkout, no subagents.

1. GENERIC BLOCKS AND REUSE: yes in shape
No one-off screen and no per-business code: one import project, one review Task, schema changes only as an ordinary Customize change set, writes only through the ordinary gateway. 33 cited files exist on TRAIN-3 (semantic-operation-gateway.ts was not confirmed; the INTEGRATIONS note places it under packages/runtime). Checked and true: CSV limits 1 MiB / 200 / 64 / 16 KiB (record-import-csv.ts:12-17); suggestImportMapping (record-import-mapping.ts:28); unique source index (0107:59-62; the note says "~:52"); ledger.openingNotYet (0102:312); OPENING reason (inventory-posting-capability-executor.ts:70); DRAFTER_KINDS (ai-draft-kinds.ts:176); convertMember (ai-draft.ts:1152); draft / approve / activate / rollback (customization-service.ts:1838, :2281, :2447, :2624); 90 s compile (sandbox.ts:25, cited :23); tenantAuthored (targets.ts:374); archiveInverse (reversibility.ts:57); upload caps 20 / 40 MiB (documents.ts:36-37).
Wrong, duplicated or not yet generic:
a. Limits. Section 2 says AI-IMPORT "raises nothing" over FILL, but D5 asks 10 MiB per file and 10 000 rows per table. FILL's FileTable is 2 MiB, 5 sheets, 500 x 64. The 0107 artifact table has a 1 MiB CHECK (0107:20). documents.ts:38 caps a tenant at 100 MiB, and 20 files x 10 MiB is 200 MiB.
b. Opening positions rest on INT-7's "lift" and an "opening clearing" account. The INTEGRATIONS read held INT-7 and rewrote it (its amendments 14-18): one opening engine, role opening_balance, no new role.
c. Possible second copies, each to be reused or justified in one line: import_decisions (staff decision proofs, 0055); import_model_calls (FILL's fill log, FILL A8); the mapping table on the review screen (INT-3's confirm screen); the 0107 Task screens.
d. Name law (first-party-names.policy.json): layout recognisers and "open invoices go to the open-item writer" must bind by declared role, never by a first-party type name in postgres-provider or a migration.
e. No statement that the new screens and operations are declared surfaces listed in capability-children.ts (INTEGRATIONS amendment 2, ACCOUNTING-STATUS-1 amendment 17).
f. INT-2 is missing from the prerequisites although section 2 relies on its items and Needs attention list.

2. INVARIANTS: good on tenant scope, exact decimals, plan digest and no hard delete; eleven gaps
Fourteen reds are planned and well chosen. Missing or wrong (each needs a test and an expected-red):
- Dry run in one transaction for the whole batch cannot work for money. The ledger writer refuses a second entry in one transaction (ledger.oneEntryPerTransaction, 0103:35-37). ONBOARDING requires each open item to be its own job and its own rolled-back rehearsal, stock locks taken right after BEGIN and before any savepoint, and stock and journal lock orders never mixed in one job (ONBOARDING-IMPORT-1.md:137-145). So section 15 question 1 is a correctness question, not a speed one.
- Nothing twice has three holes. (i) The key contains the mapping revision, so a corrected mapping imports the same rows again (INTEGRATIONS amendment 13: identify a row by file digest + row). (ii) The link kind contains the file sha256, so a re-export with one added row links nothing: it duplicates wherever the target has no unique key and refuses row by row where it has one. (iii) "Import again after undo" replays the same keys and meets the 0107 unique index: it either returns the old receipts and writes nothing, or needs a batch generation the design does not have.
- Rows with no source key use the row ordinal: a re-sorted file duplicates. ONBOARDING requires a durable source key for carry-ins.
- D12 merges two source rows into one record. The link table is unique both ways and ONBOARDING refuses duplicate source keys in one upload.
- Money to the cent is partly circular: a code-summed source total is the sum of the same rows that get imported. It proves nothing was lost in the import, not that the file was complete. Reconciliation must run on the open-amount column, never on the gross.
- Stock to the unit is absent: no quantity reconciliation per item and location, no base-unit rule, no red. Only the value total is reconciled.
- Locks: import.closedPeriod is a refusal with no red; nothing covers a books or stock close between rehearsal and commit, or a rehearsal grant presented at commit (both are ONBOARDING controls).
- Double posting: no red for a second opening batch, a file batch plus a QuickBooks run for the same cutover, opening items writing tax facts, or stock value entering the books twice (once by opening stock, INV-VALUATION amendment 35, once by the stock line of a trial-balance file).
- Model context: claim 6 says "never secrets", but D4 sends whole PDF and image bytes that code cannot strip, and D14 keeps the password column in stored files for as long as the batch lives. The canary covers another tenant, not another company of the same tenant.
- Reds missing for stated invariants: N5 has a red for an edited mapping only, none for a changed file digest or a changed release root; N8 (limits hold) has none.
- Undo: the built-on check and the inverse writes must hold the same locks as the writers they race; no red for a payment applied during undo. Whether a reversed opening entry frees the once-per-company cutover is not stated.

3. MIGRATIONS: safe by default
AIM-1 adds six new platform tables with forced row security and no runtime grant. With no import project nothing changes. No production tenant exists (ADR-0066). Conditions: AIM-1 must not alter 0107's tables, CHECK or index (INT-4, ONBOARDING S2 and ACCT-BANK-1-S1 own those); AIM-5's settings keys default to today's behaviour (a person approves, a person commits); the import action shows only to someone who holds the create grant; a derived import of a posting type stays refused.

4. PACKET SPLIT: not parallel as drawn, and four packets are over a day
Must be serialised:
- AIM-3 after AIM-4. AIM-3's gap list is built from the newField outcome that AIM-4 adds to the proposer, and AIM-4's plan revision stores AIM-3's patch id. Not parallel.
- AIM-2, AIM-3, AIM-4, AIM-9: one strict recorded-model fixture set and one corpus directory. A prompt change in one invalidates the others' recordings.
- AIM-1, AIM-5, AIM-8, AIM-10 with each other and with INT-2/3/4/5/10: apps/api composition root and route table, component-registry.ts, capability-children.ts, release app JSON, engines.manifest. "No packet mounts a module" is not accurate; build side by side, land one at a time.
- AIM-1 with INT-1a (it references the run and link tables) and with FILL s2a (the one parser module). AIM-4 with INT-3 (proposer file). AIM-5 with AI-EMPLOYEE S1, FILL s4b, INT-3 and LEARN (ai_settings keys).
- AIM-6 with INT-4 and ONBOARDING S2 (record-import-rehearsal.ts, record-import-jobs.ts).
- AIM-7a, AIM-7b, AIM-8: the commit path and the batch-members writer. Serial, in that order.
- AIM-7b with every ledger and inventory-kernel lane (opening engine, ACCT-DOC-CORE/RECEIVABLES/PAYABLES, INV-VALUATION, GL-CLOSE-FX, INT-7, INT-11).
Size: AIM-1 (six tables, intake, ten detectors, three vendor layouts) is two days: split. AIM-5 (four-part screen, decisions, settings) is two days: split. AIM-6 is two things: split. AIM-8's undo alone is a Critical day: split from the report. AIM-9's corpus is a day of its own. The rest are about a day.

5. OWNER DECISIONS
Sensible as recommended: D1(a), D2(a), D3, D6, D7, D8, D9, D10, D11, D13.
Change: D5, start at FILL's limits until the parser takes a limit parameter and the storage caps are settled; 120 s is fine for masters only. D12, an exact duplicate asks the person like any other; no automatic merge.
OWNER MUST CHOOSE (two of tonight's rulings pull apart): D1(b)/(c) and D2(b) follow the standing rule "restrictions are owner settings" and the revised AI-EMPLOYEE note (per-kind passkey-proved owner opt-in, section 7; tainted-run setting, section 12.3). The INTEGRATIONS read ruled the other way for mappings: I5 stays, "a person confirms every mapping, as the owner said on 2026-12-11", and whether a non-money mapping may ever run unconfirmed is an owner question, not built now (its line 52 and amendment 10). So the note's request to reword I5 is refused until the owner says so. Until then build (a) only. If the owner allows more, it needs two switches, not one: an import always reads file text, so it is always "tainted" and still asks until tainted runs are also set to "trust". D2(c), commit money without a person, also contradicts ACCT-DOC-POSTING amendment 15 (the kernel requires a person, 0083:158): not built without a kernel ruling.
ACCOUNTANT: the cutover date and what an opening batch may contain; the cost used for opening stock and which account takes the other side; whether stock value comes in through the stock file or the trial balance (never both); whether a batch may be called complete when the file has no total of its own; what undo of a posted opening does to a period already reported; tax owing at cutover (opening items must carry no tax).
LAWYER: D3 and D4 (customer names, emails, prices and whole scanned documents sent to the AI provider); D14 (how long uploaded files holding personal data and passwords are kept, and deleting them on request); the QuickBooks, Xero and Sage terms on exporting data and showing it to an AI model.

6. CONTRADICTIONS AND LIMITS
- INTEGRATIONS read line 52 and amendment 10: I5 ("a person confirmed it") stays. Section 2 tension 1 and D1(b)/(c), D2(b)/(c) contradict it (see 5).
- INTEGRATIONS read amendments 14-18 (INT-7 held, one opening engine, opening_balance, joinsRecordWriterContext narrowed to a bound run) and ACCT-DOC-POSTING amendment 22 (the "opening open items" packet): AIM-7b as written depends on what those reads removed. "Clearing nets to zero" holds only when a full trial balance including equity is in the batch.
- INTEGRATIONS amendment 13 (row identity without the mapping; "jobs of 200 under one run" does not fit 0107 unchanged: one job per artifact, 1 MiB cap) and amendment 7 (record write and link row in one transaction; the link decides first): section 7's key formula and commit shape contradict both.
- Maker and checker: the maker of a release cannot approve it (release-approval-service.ts:678-683). N1 drafts "in the person's name" and section 5 has the same person "approve once". Signed-in mode also needs a passkey proof (0055). A one-person business may be unable to approve its own import changes.
- Compile: every plan with schema gaps costs one sandbox compile, up to three with repairs; unticking a change re-plans and compiles again. COMPILE-PERF-1 measured 47-52 s locally and 88-109 s on CI against the 90 s limit, and each added type and field lengthens every later compile.
- AI budget: USD 2.00 per project next to the USD 1.50 conversation cap; the note does not say whether the drafter's repair calls, the PDF reads (20 files x 20 pages) and the profile call share one meter.
- AI-EMPLOYEE read: the assistant is wired only in LOCAL_DEMO and the runner is off outside the demo. Each record must say AI-IMPORT is demo-only until sign-in closes.
- Plan :2751-2753: a posted receipt import is "a privileged, explicitly designed operation rather than generic CSV insertion". Consistent only while opening positions go through their own writers.
- PostgreSQL shard budget: no packet names its shard (TRAIN-3 round 1 went red on this alone).
- Record length: the packet record is 64 lines, inside 80.
- No contradiction with ACCOUNTING-STATUS-1 beyond its amendment 17 (item 1e above).

AMENDMENTS (each build packet carries the ones that name it)
All packets
1. Name law: no first-party type or operation name in postgres-provider, a worker or a migration. Vendor layouts and "this file feeds the open-item writer" are data bound by declared role.
2. Every screen is a declared surface and every new operation is listed in capability-children.ts. State in the record: demo-only until sign-in closes.
3. Name the PostgreSQL shard and seconds for each new test file. Build side by side, land one at a time (finding 4).
4. One recorded-model fixture set, keyed by purpose, owned by AIM-2; a later packet adds recordings and never re-records another's.
AIM-0 (new, tests only)
5. The Harbour Supply files, the two extra businesses and their gold labels, with no product code. Add: a second company of the same tenant holding its own C-001; a file with no key column; the same customer list re-exported with one added row; a stock file in a non-base unit.
AIM-1 (split: AIM-1a migration, intake and project; AIM-1b code profiler as a pure function with no database)
6. Do not touch 0107's tables, CHECK or index. State where the bytes live and the cap they sit under (per file, per project, per tenant); either stay inside FILL's FileTable limits or raise them through a limit parameter in FILL's one parser module, never a second parser.
7. AIM-1b marks, per money column, whether it is gross or still-open, and whether the file has its own total row. Dates that could be day-first or month-first are never guessed. Reds as planned (exact decimal, subtotal rows) plus: a re-sorted keyless file is flagged as having no stable row identity.
8. A secret-shaped column is dropped from the stored profile and from samples; the stored file is retired when the project ends (D14 becomes "kept until complete or abandoned, then retired", pending the lawyer).
AIM-2
9. One model call per project, on one spend meter shared with the drafter's repair calls and the PDF reads; state the cap arithmetic against USD 1.50 and 2.00. With D4 on, the screen says a scanned file is sent whole and cannot be checked for secrets. Red: another company's labels and records never enter the request.
AIM-4 (before AIM-3)
10. Owns the newField outcome and the gap-list type. Uses FILL's fillableFields; no second copy.
11. Rows are identified by file digest + sheet + source key, without the mapping revision. The link kind is the table's meaning (target type + key column), not the file sha256, so a second export links to the same records. Red for each.
12. A table without a source key may create masters only after the person ticks "duplicates cannot be detected". Documents and money rows without a source key are refused.
13. Exact duplicates ask the person (no automatic merge). A status column on an existing type maps only to states reachable without effects; an import never fires a posting, booking, approval or signing step, and never writes signature, consent or approval fields (red).
AIM-3
14. One compile per plan revision. Unticking edits the plan and compiles once at Approve. Record the measured sandbox compile before and after on the Harbour Supply plan; the 90 s and 1 GiB limits do not move, and a red there is a stop.
15. Closed-kind and compile-gate reds as planned, plus: the compiled diff of an import change set leaves role grants, validations, workflows, posting and templates byte-identical to the parent.
AIM-5 (split: AIM-5a decisions and settings, Critical; AIM-5b the screen)
16. Name the maker and the checker against release-approval-service.ts:678. If the importing person is the maker, the screen hands the change to a second approver; if the drafter identity is the maker, say so and prove it. Passkey proof in signed-in mode. Red: the same person drafts and approves.
17. Reuse the staff decision proof for import_decisions, or say in one line why not. ai_settings keys follow AI-EMPLOYEE's shape; defaults equal today's behaviour.
18. Build D1(a) and D2(a) only. D1(b)/(c) and D2(b) are not built until the owner rules on I5 (finding 5); if allowed, they are wired when AI-EMPLOYEE S7 lands and the screen states that tainted-run handling must also be "trust". D2(c) is not built.
19. Counts and money show the source of each total: the file's own total row, a figure the person typed from the old system's report, or "sum of rows, not independently checked".
AIM-6 (split: AIM-6a apply the release and re-validate; AIM-6b dry run)
20. Dry run is staged, not one transaction: masters and non-posting documents in one rolled-back transaction per job with a planned-key overlay for references across jobs; anything that posts is rehearsed one item per transaction, after its masters are committed, under a rehearsal grant that cannot be used at commit (red). Reviewed counts must equal committed counts (red). Reds for N5: a changed file digest and a changed release root each refuse commit with zero writes.
AIM-7a
21. Record write, link row and batch-member row commit in one transaction; the link decides "already imported" before the key. Each batch has a generation so a re-import after undo is a new attempt, never a replay of old receipts. State how jobs of 200 sit beside 0107 (INTEGRATIONS amendment 13 owns that change). Reds: commit twice; lost response then two racing retries; corrected mapping; import after undo.
AIM-7b (HELD)
22. Depends on the one opening engine (ADR-0093 section 8; ACCT-DOC-POSTING amendment 22) and ONBOARDING S3, not on INT-7. Uses opening_balance, adds no role and writes no posting code.
23. Each open item is its own atomic job; one ledger entry per transaction; stock locks taken first; stock and journal work never share a job.
24. Add the stock invariant: per item and location, imported base-unit quantity equals the file's, to the unit; unit conversion only through a declared unit; value per currency. Reds: quantity off by one; a non-base unit; a closed stock period between review and commit.
25. Reds: a second opening batch posts nothing; a file batch and a QuickBooks run for the same cutover; opening items write no tax facts; stock value cannot enter the books by both the stock file and the trial balance; books closed between review and commit; plus ONBOARDING's eight silent-harm controls by name (ONBOARDING-IMPORT-1.md:177-186).
26. "Complete" needs an independent total for every money file (amendment 19); "opening_balance nets to zero" is checked only when a full trial balance is in the batch. A held money batch blocks books close.
AIM-8 (split: AIM-8a report; AIM-8b undo of masters and documents; AIM-8c undo of money, HELD with 7b)
27. The built-on check and the inverse writes run under the same locks as the writers they race. Red: a payment applied during undo. Links are marked released, never deleted.
28. State with the opening engine whether a reversed opening frees the cutover for a second import, and what undo does once the period is closed (refuse).
AIM-9
29. The CI gate adds: zero wrong "gross versus open" calls, zero wrong date-order calls, zero secret columns sent.
AIM-10
30. After AIM-5b. The chat hand-off opens the import Task and carries no file text into the conversation.
Other notes (docs, whichever branch merges second)
31. INTEGRATIONS I5 is not reworded (owner question, finding 5); AI-EMPLOYEE S12 pointer; ONBOARDING S3 defines the inverse of an opening stock adjustment (section 15 question 2: yes, S3 owns it). Add INT-2 to the prerequisites.

BUILD ORDER
Wave 1 (start now, in parallel):
  - AIM-0 fixtures and gold corpus (tests only; no dependency).
  - AIM-1b code profiler, pure, coded against the FileTable shape in FILL's note section 4 and placed so it adopts FILL s2a's type when that lands (FileTable is not built on any branch I confirmed). If the orchestrator will not accept that risk, AIM-1b moves to wave 2.
  - Docs: fold amendments 1-31 into the note; rewrite section 7 (key, staged dry run, opening engine).
  Owner answers D3, D4, D5, D14 and the I5 question (may the AI ever apply or commit without a person), with the lawyer for D3, D4 and D14.
Wave 2 (after INT-1a and FILL s2a are on main): AIM-1a.
Wave 3 (after FILL s1a): AIM-2.
Wave 4 (serial; after INT-3): AIM-4, then AIM-3. AIM-9's gate runs beside them and lands last.
Wave 5 (after AI-EMPLOYEE S1): AIM-5a, then AIM-5b, then AIM-10.
Wave 6 (after INT-4 and ONBOARDING S2): AIM-6a, then AIM-6b.
Wave 7 (serial; after INT-2): AIM-7a, then AIM-8a and AIM-8b.
Wave 8 (HELD; ledger and stock lane, alone): the opening engine and ONBOARDING S3 first, then AIM-7b, then AIM-8c.
Realistic length: about 14 working days of lanes after the prerequisites, not 7.

FOR THE OWNER
The design is the right shape: one import block for any business, the AI proposes ordinary Customize changes, and nothing reaches your data except through the same doors a person uses.
Only the test data and the file-checking code can start today; almost everything else waits on four other pieces that are designed but not built (the file reader, the connection tables, the AI settings, the opening-balances engine).
Importing unpaid invoices, opening stock and opening balances is on hold: it must use the single opening-balances piece the ledger ruling already describes, and the design's "import twice writes nothing twice" promise has three holes that the amendments close.
You need to settle one thing yourself: tonight's connections review kept "a person confirms every import mapping", while this design lets you switch that off; until you choose, the AI always asks. Your accountant should decide the cutover rules (opening stock cost and where it sits in the books), and your lawyer should confirm that customer files may be sent to the AI provider and how long uploaded files are kept.

NOT VERIFIED: most line numbers in the note's section 1 beyond those listed in finding 1; the location and content of semantic-operation-gateway.ts; who is recorded as maker of a 'conversationalAi' draft, and how a one-person business approves a Customize change today; the AI-EMPLOYEE-S1 and FILL-FROM-FILE-1-S1 branch code (only the design notes and reads; a git read of the FILL branch was blocked); LEARN-1 read :73; GL-CLOSE-FX, MULTI-ENTITY, INV-VALUATION and REPORT-BUILDER beyond grep hits in their reads; whether any prerequisite landed on main since aae9fe1a0 (no gh call); the north-star plan beyond :2751-2753 and :3064-3067; provider behaviour for PDF table extraction; day estimates are judgement; scripts/check-records.sh was not run. The INTEGRATIONS read file changed while I was reading it; I cite its text as of my last read.

## Orchestrator ruling (2026-12-11)
GO for intake, profiling, mapping plan, review screen and eval; AIM-7b and the money half of AIM-8 HELD until amendments 22-26 and 28 are met (opening balances use the single opening engine). Wave 1 launched now from origin/packet/TRAIN-3: AIM-0 (fixtures and gold corpus), AIM-1b (pure profiler coded against FILL note section 4 FileTable shape; the stated risk is accepted for speed, it adopts FILL s2a type when that lands), and the docs fold of amendments 1-31 plus the section 7 rewrite on this branch. I5 (may the AI apply or commit without a person): per the owner rule that AI prohibitions become owner settings with a Recommended preset, it is a per-business setting whose Recommended default is "a person confirms every import mapping and commit"; the owner is told. D3, D4, D14 wait on the lawyer (customer files to the AI provider, retention of uploaded files); D5 taken as recommended.
