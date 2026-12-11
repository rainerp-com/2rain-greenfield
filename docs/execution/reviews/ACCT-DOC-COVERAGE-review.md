VERDICT: FIX

Read of origin/packet/ACCT-DOC-COVERAGE @ 0f975e13d against origin/packet/TRAIN-3 @ 5ea65f0fd (7 files, +1218/-1), with the design
note sections 4 and 6 S0, design-read amendments 1-5 and 16-17 and the 2026-12-11 ruling (origin/packet/ACCT-DOC-POSTING-DESIGN).
Read-only from a git archive. Nothing run: no PostgreSQL suite, no expected-red runner, no tsc (the shared directory's node_modules
belongs to another branch, so a local run would be mixed-tree evidence). The record's 11/11 and nine MUTATION_RED are taken as read.

FINDINGS

1. MUST FIX. A withheld row still names the document through its seek.
   db/migrations/0141_ledger_posting_coverage.sql:109-111; packages/postgres-provider/src/ledger-posting-coverage.ts:27-32, 108;
   test/postgres/ledger-posting-coverage.test.ts:608-616.
   Wrong: the withheld branch emits 'seek' = [currency, day, entity, record::text]. That is the type, the record ID and the date,
   the three things claim 8 and amendment 4 say a reader without the type's read grant must not get. The provider passes it through
   in every row and again as `next`. ledger_report_page (0106:167-168) seeks on (currency, entry_number, line_number) and carries no
   source identity; this read does not follow it.
   Example: principal `books` (journal_read only) reads company A. Row 1 comes back {"withheld":true,"reason":"undeclared",
   "seek":["CAD","2026-12-10","northstar.app:entity.custom_credit_note","<record uuid>"]}. The reader now knows a credit note
   with that ID exists, its date, and that it has no journal entry.
   Why the control does not catch it: the test checks only that the keys record_id, number and day are absent; the
   coverage-rows-withheld mutation flips the CASE, so it is red either way and says nothing about seek.
   Fix: a cursor that carries no identity. The function already rebuilds the full fact set on every call, so order and seek on
   (currency, encode(sha256(convert_to(entity||':'||record::text,'UTF8')),'hex')) and return only that pair, for withheld and
   visible rows alike (the visible row already carries its own identity fields). Narrow the provider's seek tuple to match. Add to
   the withheld subtest: JSON.stringify(blind.all) and blind.next contain no record ID, no entity ID and no document date of any
   row; add a control that puts s.record::text back into the withheld seek and bind it to that message.

2. MUST FIX. The 10 000 budget counts every issued document the company ever had, so "narrow" can never be narrowed.
   db/migrations/0141_ledger_posting_coverage.sql:56, 70-71, 81-83; test :661-693.
   Wrong: the inner scan has no date predicate. LIMIT $11 is applied to all issued rows of the type in the company; the window is
   applied afterwards, in the aggregate FILTER on line 56. The comment on line 81 says so. Amendment 5 says "past its limit the
   read answers narrow": an answer that tells the reader to ask for less must be satisfiable by asking for less.
   ledger_report_page applies its window before its LIMIT 10001 (0106:111-114).
   Example: a company that has issued 10 001 invoices, receipts and credit notes in total (about 40 a day for a year). Ask for
   from = to = today: {"kind":"narrow"}. Ask for any other window: the same, for ever. Statements, the tax summary and close are to
   mount on this count (amendment 3, 10), so every Books report for that company loses its "no journal entry" figure permanently.
   The narrow subtest only reads the full 2020-2099 window, so it cannot see this.
   Fix: compute day in an inner select and filter `day IS NULL OR day BETWEEN $4 AND $5` before the LIMIT, so the budget counts
   candidates in the window (plus the undated ones). Add a subtest on the 10 001-row company: a one-day window with one document
   answers `coverage` with that count while the full window answers `narrow`; add a control that moves the predicate back after the
   LIMIT. Note in the record that the scan is still per-company (an index on the date column is a later performance packet).

3. FIX. The period rules the record decides have no discriminating test and no control.
   db/migrations/0141_ledger_posting_coverage.sql:51-52, 56, 58-60; test :630-659; test/evidence/ACCT-DOC-COVERAGE.expected-red.json.
   a. "A record with neither is counted in every period" (line 56, `r.day IS NULL OR`) is never exercised. The only noDisposition
      subtest (:489-507) uses a fee note, which has a document date. Delete `r.day IS NULL OR` and all 11 subtests stay green;
      an imported credit note with no disposition then vanishes from every window, which is design red (a) again.
   b. The issue-day rule is checked only by test :653-657 (no `undeclared` row in June 2020). Every credit note in the fixture
      is dated 2020-05-03, so that assertion also passes if the credit note were bucketed by its document date. Nothing asserts
      a credit note IS counted in a window around its issue day and NOT in May 2020.
   c. No manifest entry mutates the window at all (the FILTER on line 56 or the date choice on 51-52). Claim 4 is covered only
      by dropping void rows wholesale.
   Fix: one subtest with a bypassed credit note (state open, no disposition): listed in a June 2020 window and in a today window.
   In the period subtest assert an issued credit note is listed for [today, today] and not for May 2020. Two controls: drop
   `r.day IS NULL OR`; replace the BETWEEN with true.

4. FIX. One record with an unexpected currency value turns the whole company's count into `unavailable`.
   packages/postgres-provider/src/ledger-posting-coverage.ts:23, 28, 34, 54-55, 102-103; 0141:57, 93.
   Wrong: the SQL counts "under the record's own currency" whatever the column holds; the reader then requires ^[A-Z]{3}$ on
   every total, missing and row entry and discards the entire answer if one fails. The kernel only requires a required text
   field for the currency role (packages/canonical-model/src/open-item.ts:704-713), and the undeclared branch of the post
   (0102:505-506) returns before the ledger_currencies check (0102:517). Customize's own currency type restricts the values,
   but an import, a restore or a writer that bypasses the core does not, and those are exactly the rows claim 2 exists for.
   Example: an import leaves one issued fee note with currency 'cad' (or NULL). totals gains {"currency_code":"cad",...};
   coverage.safeParse fails; every window that contains the row answers {kind:'unavailable'}, with no row to find it by.
   Claim 6 says no currency is dropped; here one bad value drops all of them.
   Fix: in the reader accept any non-empty string (and null) as the bucket key, or have the SQL fold a value that is not
   ^[A-Z]{3}$ into one named bucket (for example reason kept, currency_code null) so the document is still counted and listed.
   Add a bypass subtest with currency 'cad' that expects a count, and a control.

5. LOW, needs a ruling or a filed item. A document of a type with no posting rule is bucketed by the day it was issued, not by its
   document date, although the declaration may name one.
   0141:51-52; packages/canonical-model/src/open-item.ts:200-207, 930-938; record "Decisions", first bullet.
   The record's statement is true for the operation catalog (the item binding carries the date field only inside `posting`), but
   the declaration itself has documentDateFieldId (open-item-schema.ts:26) and design section 4 defines the window "by the
   declaration's documentDateFieldId". The fixture's credit note declares one (open-item-fixture.ts:712-716) and it is ignored.
   Example: a credit note dated 30 November, issued 2 December, type has no posting rule. November's statement says 0 documents
   without a journal entry; December's says 1. November is the period that is short.
   Fix: not in this packet (amendment 16 forbids a compiler change here). File it under "Filed" for the mount round: carry the
   declared document date on the catalog item, then prefer it. Until then the record should say plainly that this departs from
   section 4, not only that the release "names none".

6. LOW. Two inputs make the read raise instead of refusing, so readPostingCoverage throws rather than returning `unavailable`.
   a. 0141:59 calls north_star_internal.business_day, which raises 'calendar.undeclared' when the company has no calendar
      (0073:161-171). ledger_report_page returns NULL in that case (0106:76-77). Example: company with no calendar and one issued
      credit note: the query errors.
   b. 0141:96-97 casts (seek->>1)::date with no guard, and the provider does not validate ask.after (:96). Example: after =
      ['CAD','not-a-date','x','y'] raises 22007.
   Fix: return NULL when no calendar resolves; validate the seek in the reader with the same zod tuple and return `unavailable`.
   Claim 9 ("malformed is unavailable") is tested only through the NULL answer (:621-627); add one malformed-answer unit case.

7. LOW. An archived unposted document is counted but is withheld from everyone, including a reader with every grant.
   0141:7-8, 100; 0106:53-55 (ledger_visible_source requires archived_at IS NULL).
   Example: owner archives an issued credit note with no posting rule. The count says 1; the list shows one withheld row; nobody
   can open it from the list. The record's decision "archived issued records are counted" does not say this. Either show the
   identity for archived rows to a reader who holds the type's read grant, or state it in the record and file it for the mount.

8. COSMETIC. The manifest's claim labels do not match the record. test/evidence/ACCT-DOC-COVERAGE.expected-red.json uses C2, C4,
   C5, C1, C6, C9, C7, C8, C10; the record has claims 1-9 and maps the same controls to 2, 3, 4/5, 1, 5, 7, 6, 8, 8. Renumber
   the manifest to the record.

CHECKED, NO FINDING
- No money arithmetic in the packet: counts only, integers; no float, no rounding, no remainder to place.
- Reason is single-valued per record: the two disposition joins are on the table's primary key (0083:139), so no row doubles.
  `posted` requires entry_id (0083:138) with its foreign key to ledger_entries (0083:142-143).
- Company wall: stored company column in the scan (0141:70); tenant and environment from the trusted settings; access through
  ledger_report_access (0141:30). REVOKE from PUBLIC, EXECUTE to north_star_runtime only (0141:120-121).
- Scope: seven paths, all in the record's changedPaths; no release, compiler or authored change; reader not exported or mounted.
- Gates plausible: shard postgres-64 = 270 + 100 = 370 s; CLASSIFIED 693 -> 702 for nine entries; snapshot diff is the function
  and its two grants; migration 0141 follows 0140 on the base. Each mutation keeps its bound parameters referenced.

FOR THE OWNER
The count itself adds up correctly, but two things must be fixed before it goes on any report: a staff member who is not allowed to see
a document type can still read which document it is from the paging data, and once a company has issued about ten thousand documents
the count stops answering for every period, however short.
Nothing here touches the books or changes any figure; it is a read that no screen uses yet, so the fixes cost a short round, not a redo.

Reviewer note: this Critical read ran on Fable 5.2 in place of Mythos (handoff ruling 03:54Z/03:57Z).

## Orchestrator ruling (2026-12-11)
FIX: findings 1-4, 6, 7 and 8 adopted for this fix round (1 a withheld row leaking through its cursor, and 2 the budget counting all history instead of the window, are blocking). Finding 5 (document date vs issue day) is deferred to the mount round as the reviewer says; record it in the packet record. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs every control and records that each reds.
