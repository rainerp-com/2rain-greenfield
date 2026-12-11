GO — for ME-1..ME-4 (wave 1-2) with the amendments below. ME-5..ME-8 are HOLD: not a redesign, but they may not start until a one-page addendum reconciles them with GL-CLOSE-FX (pushed after this note was written) and the gates in amendment 20 are met.

Read of origin/packet/MULTI-ENTITY-DESIGN @ 721e1b052 (2 docs files, 436 lines; base TRAIN-3 c3910fd26). Read-only. Also read: AGENTS.md, plan lines 240/272/510/3456, ADR-0015, ADR-0093, X21 note, migrations 0071/0074/0102/0103, current-policy.ts, conformance.ts, and tonight's GL-CLOSE-FX, ACCT-DOC-POSTING, ACCOUNTING-STATUS-1 design read + ruling + stop ruling, ACCT-STATEMENTS-1 record, X5-DOCGEN-1 record, COMPILE-PERF-1 record; INV-VALUATION / REVREC-ASSETS / BOM-PLANNING skimmed for writer and dimension overlap only.

------------------------------------------------------------------
ANSWERS
------------------------------------------------------------------
(1) GENERIC BLOCKS AND REUSE
Mostly yes. Company access, company-set read, dimension set and counterparty tag are real blocks and reuse what exists. Three are not yet blocks:
 a. Dimension kinds are a closed SQL list of four names (class, costObject, department, location). That is a feature. A block lets the tenant declare the kind (amendment 8).
 b. The mirror declaration (`intercompanyMirror` with fieldMap/lineMap, once-only, link back) re-invents X5-DOCGEN's `declareDocumentGeneration` (record raises record with header + line copy, once-only under an advisory key, replay by request key, target company = source's stored company). ME-6 must extend that block, not add a second copy engine (amendment 15).
 c. Three bespoke `bookkeeping_consolidated_*` reads and a bespoke dimension P&L contradict tonight's ruling that reports are variants on the record-inquiry block (amendment 11).
Citations checked and correct: 0071:76-85 (ledger_companies, no currency), 0071:175-183 (reserved counterparty check, entry-currency FK, account-company FK), 0071:419-427, 0074:156-165 (books start frozen after first entry), 0074:365, 0074:381-395 (ledger_may and its "GENERALIZE candidate" comment), 0074:428, 0074:548, 0102:1-40 (one-member check, role guard), 0102:45-54, 0102:669, 0102:729, conformance.ts:37 (family rules; location is tenantShared), current-policy.ts:340-360, storage.ts:469 (oneDefaultPerTenantEnvironment), `crossEntityAllowed`/`sameEntity` exist in the compiler (conformance.ts:116-199, storage.ts:1473), plan:510 and :3456, ADR-0015 lines 118-167, ADR-0093:19 and :127.
Wrong: the X21 quote is at X21-LEDGER-COST-OBJECT.md:20, not :57. The packet says the reserved counterparty check is "replaced"; the note says it is kept. Kept is right (ADR-0093:127).
Not verified (repo search was blocked in this sandbox): the "thirteen definers" list (0053:392, 0072:179, 0117:167, 0107:63, 0052:46), module-storage-materializer and module-runtime-interpreter line numbers, component-registry.ts lines, app.authored.json operations 92-94, 0093/0076/0073/0072/0025:47/0118 line numbers, ADR-0028/0031/0055 wording, reports.ts:38-46, plan:1322, the X13-UNIQUE-SCOPE ledger row.

(2) INVARIANTS, TESTS, EXPECTED-RED CONTROLS
The eight invariants are right but not complete, and several have no red. Gaps, each a silent money or access harm:
 - Elimination as written ("for every ordered pair (X,Y) ... remove X with counterparty Y and Y with counterparty X") reads as removing each pair twice. Must say unordered pairs, each once, with a three-company test.
 - Non-recoverable tax: X21 folds non-recoverable PST into the expense leg. B's tagged expense is then 1,070.00 against A's revenue 1,000.00 and the report shows a false 70.00 "Intercompany difference" forever. O4 only covers recoverable GST.
 - Goods held in stock: A's revenue is tagged, B's inventory leg is not (role guard). The whole sale shows as IC difference and unrealised profit is not removed. Must be stated as out of scope and shown by name, not left as a surprise.
 - Void mirror in the journal writer (latest 0103:40-51, :173): it already copies the stored set ID per line, so the note's "copy the set ID" is true today. But the mirrored legs and the entry digest are built from `members->0` only (0103:44), the line allow-list has one `costObject` key (0103:82) and interning is keyed by one member (0103:139-145). All three must change for 2-4 members, and there is no red proving every member survives a void.
 - Void mirror must also copy the counterparty tag, and must work after the relationship is switched off. No red.
 - Mirror exactly once on replay or double press; IC projection = sum of tagged lines; home currency freeze; "A's actor cannot read B's draft" (invariant 4); "closing A never blocks B and A can never put an entry into B" (invariant 5): none has a red.
 - Currency translation adjustment is a plug. A plug hides any translation bug. It needs an independent BigInt oracle and a stated rounding rule (per row half-even, remainder to CTA).
 - Lock order for the mirror: the note rules none. A natural build (A's void: A header → pair → B draft; B's confirm: B draft → pair) is a deadlock pair. One order must be ruled and raced.
 - MR-8 (single-company unchanged) only exercises ME-5. ME-1, ME-2 and ME-3 each need their own byte-identity control.
 - MR-1 kills only the generic read. The walk needs a structural test so a new surface without the company predicate fails.
Stock: nothing in this design moves stock (IC stock transfer is "later"). Say so in each record; no unit invariant is owed.

(3) MIGRATION SAFETY
Safe by default for ME-2..4 if amendments 5-9 hold. Two risks:
 - Home currency backfill "currency of existing entries, else CAD" guesses when a company already has entries in two currencies (allowed today, ADR-0093). A frozen guess is a money error. Rule needed (amendment 2).
 - ME-2 "definers switch to it" re-creates about thirteen live security functions in one packet. Any small difference changes who sees what, silently. Do it as wrappers with a per-definer equivalence test, or do not do it (amendment 6).
The 0102 check widening is safe if a one-member set keeps the exact same bytes and set identity. Pre-tenant mode (ADR-0066) covers the rest.

(4) PARALLELISM AND SIZE
The "three lanes day 1" claim holds only inside this design. Pairs that touch the same files and must be serialised (build may overlap; LANDING is one at a time, as ruled tonight for statements / tax return):
 - ME-1 × GL-CLOSE-FX FX-1: both add `ledger_companies.home_currency` (different shape and refusal name) and both edit the books-start definer.
 - ME-1 × CLOSE-1 × RECUR-1 × ME-3 × ME-4 × ACCT-STATEMENTS-1 × ACCT-TAX-RETURN-1 × ACCT-DOC S0: Books module mount (definition.ts, reports.ts, builder.ts, app.authored.json, engines.manifest).
 - ME-3 × ME-5 × FX-1 × REVERSE-1 × FX-3 × FX-4 × ACCT-DOC S1/S2 × INV-VALUATION kernel chain × REVREC SCHED-CORE/DEFREV/PREPAID: `ledger_write_entry` and `open_item_post(_plan)`. One global writer queue across all designs.
 - ME-4 × BUDGET-1: `ledger_read_cost_object_pl` (0102:669); BUDGET-1 reads it, ME-4 generalises it.
 - ME-4 × ME-7 × ACCT-STATEMENTS-1 × FX-4: ledger-report-read-model.ts, ledger-statement-read-model.ts.
 - ME-5 × FX-1: `ledger_lines` columns and the balance projection.
 - ME-6 × ACCT-DOC S1/S2 × FX-3 × X5-DOCGEN slice 2: open-item issue path, open-item-schema.ts, open-item-capability-executor.ts, docgen executor.
 - ME-6 × ME-7: ME-7 reads the pairs table for "in transit"; not parallel as the note claims.
 - ME-1 × ME-2 × ME-4: apps/web/src/component-registry.ts, capability-children.ts.
 - ME-2 × any lane that re-creates ledger_may, tax_granted, booking_company_visible, card_may_operate, record_import_in_scope.
Size: ME-1, ME-2, ME-3 and ME-6 are each more than one day. Split as in the waves below. ME-4, ME-5, ME-7, ME-8 are about one day each.

(5) OWNER DECISIONS
Sensible as recommended: D1, D3, D4, D5, D6, D8, D10.
Need the owner's accountant:
 - D9 translation method (current-rate vs temporal depends on the kind of foreign operation under ASPE / IFRS; also how "monthly average rate" is defined).
 - D2 home (functional) currency: frozen is right in software, but the choice itself is an accounting determination.
 - Design-read question 3, tax on the mirror: the closely-related-corporations GST/HST election (intercompany supplies at nil tax), cross-province PST and cross-border supplies. "A's output tax is B's input tax" is not always true.
 - D4: eliminations computed at read leave no posted elimination entries; confirm the accountant accepts that for year-end files.
 - Goods sold between companies and still in stock (unrealised profit): confirm it can wait.
Need the owner's lawyer: D7 shared customers and suppliers across separate legal entities (privacy consent, and which entity is the contracting party). Intercompany pricing documentation is outside the software but should be mentioned once.
D10 reverses an earlier ruling (X21 question 1: "Refuse tenant-shared targets in v1"). It is reasonable; it must be recorded as a change of ruling, not as reuse.
Missing decisions to add: (a) home currency is designed twice; recommended: ME-1a owns it (amendment 2), orchestrator confirms before ME-1a lands; (b) a mirror dated into B's closed month — recommended: B posts on its first open day and the report shows it as in transit; (c) presentation currency limited to the parent's home currency in v1.

(6) CONTRADICTIONS
 - GL-CLOSE-FX: home currency designed twice (ME-1 nullable + CHECK + `ledger.homeCurrencyFrozen`; FX-1 NOT NULL DEFAULT 'CAD' + `ledger.homeCurrencyFixed`). Its rate table has no closing/average kind, rates only go foreign → that company's home, and lookup is "latest on or before". ME-8 as written cannot be built on it. FX-1 also stores a home amount on every line and home balances; consolidation must sum those, not re-translate transaction-currency balances.
 - ADR-0093:19 and the 2026-11-24 ruling ("no conversion"), and plan:272 (multi-currency excluded at launch): translation in ME-8 is conversion. It needs the same owner sign-off as GL-CLOSE-FX D1. Home currency as a profile fact (ME-1) does not.
 - plan:510 lists intercompany and consolidation as later capability. The 2026-12-11 owner direction overrides; ME-5..8 need one line recording that (AGENTS §1: say so, do not improvise).
 - ACCOUNTING-STATUS ruling: amendment 4 (general report variants on the record-inquiry block), amendment 5 (coverage line on every statement), amendment 16 (Books mount lands serially), amendment 17 (operations in capability-children.ts; AI limits are owner settings). The note follows none of the four explicitly.
 - ACCT-TAX-RETURN-1 stop ruling item 2: no statement is mounted for people until the shared count sees documents that write no disposition (in practice ACCT-DOC S3). Consolidated statements fall under the same rule.
 - 90 s compile / 1 GB heap: discovery steps already run 47-52 s on CI and 88-109 s for the two-compile step (COMPILE-PERF-1). ME-1 (master field, composite command) and ME-3 (new catalog member, compiler checks) add to every compile. No budget statement in the note.
 - LEDGER-REPORTS-1 limits (10,000 facts, 500 groups, 2 MiB): a P&L by two dimensions or a consolidation over several companies can pass 500 groups. Must answer "narrow", never truncate.
 - AGENTS §3: `ledgerDimensions` as a "v6 catalog member" must be an optional member dispatched on presence (as X21 did). If it needs a canonical language version bump, that is a STOP (a).

------------------------------------------------------------------
AMENDMENTS (each build packet carries the ones that name it)
------------------------------------------------------------------
All packets
 1. Cut from main now (wave 1's ground, 0071/0074/0102/0103, is on main), never from another packet; merge main after TRAIN-3/4 land. Critical, full CI, one migration at most. Record lists: amendments applied; its own "single-company unchanged" control (pinned digests of existing fixtures byte-identical, with a red that breaks it); before/after discovery timings for steps 48/49/50 with the 90 s and 1 GB limits untouched; PostgreSQL shard estimate. Every new operation goes into packages/domain/src/app/capability-children.ts. Any limit on the assistant beyond the existing human-confirmed money, books-start, permission and signing operations is an owner setting with a Recommended preset, not code.

ME-1a COMPANY-PROFILE (home currency)
 2. ME-1a owns `ledger_companies.home_currency` and the one refusal name `ledger.homeCurrencyFrozen`; FX-1 consumes it and drops its own column and `homeCurrencyFixed` (orchestrator confirms before ME-1a lands). Shape: nullable, CHECK (books_start IS NULL OR home_currency IS NOT NULL) with one exception below. Backfill: exactly one currency among the company's entries → that currency; no entries → CAD (still changeable until the first entry); entries in more than one currency → leave NULL and require the owner to set it once (then frozen). Never guess. Red: set after first entry must refuse; red: two-currency company is not auto-filled.
 3. Books start keeps working for existing callers: home currency is an optional input, default CAD, shown in the review. The grant digest of an existing books-start call without the field is unchanged (test).
 4. State in the record that home currency converts nothing (ADR-0093 unchanged) and therefore does not wait for GL-CLOSE-FX D1.

ME-1b SET-UP-COMPANY (composite command, chart/map copy, representing-party link)
 5. "Set up company" composes existing confirmation-class operations that each need their own attested grant. If one review cannot issue those grants with the existing mechanism, STOP for a ruling; do not add a second grant path. Each step stays its own transaction; a failure part-way shows which steps are done and resumes, never repeats a step. The representing-party link is unique per party and per company; a company invoicing its own representing party is an ordinary document, refused by name from being intercompany.

ME-2a COMPANY-ACCESS-WALK (test + gap fill)
 6. No mass re-creation of live definers. Add `north_star_internal.company_may`; existing definers either stay as they are or become a one-line wrapper, each with an equivalence test over the four fixture principals (pa, pb, pab, pall) and a revoked membership. Do not touch a definer another open lane is re-creating; list them in the record.
 7. The walk starts with every policy binding whose `scopeMode` is `membershipOnly` (current-policy.ts:355 allows on any membership, whatever its company) and proves the executor checks the row's stored company. O1 covers list, get, count, search, saved views, rollups, linked reads, exports, attachments, workflow reads and agent tools, per entity-owned family, plus a structural test that fails when a new surface or family is not in the walk. One red per surface class, not only MR-1. Every hit is fixed with a red. The one declared exception to invariant 1 is written down: A may see "mirror pending / posted in Company B" for a document A itself addressed to B.
ME-2b COMPANY-ACCESS-UI: roles screen shows each membership's company; working-company picker; `company` as an explicit agent tool argument when more than one company is visible.

ME-3a LEDGER-DIMENSIONS (storage, writer, manual journals)
 8. Dimension kinds are tenant-declared, not a closed list: `ledgerDimensions: [{dimensionId, entityId}]`, at most four kinds per release, with Department, Class and Location offered as Recommended presets and `costObject` kept. The SQL validator checks shape, one member per kind and sort order, not names. X21's `costObjects` list is read as the `costObject` kind of the same catalog; no second catalog or second validator. Optional member, dispatch on presence; retained releases keep their digests. A language version bump is a STOP.
 9. Widen the mirror path with the set: keep copying the stored set ID (0103:173), and make the mirrored legs, the digest, the line allow-list (0103:82) and interning (0103:139-145) carry the whole member list, not `members->0`. Reds: void of a three-member line returns every dimension bucket to zero; a one-member set written after the migration has the same bytes and the same set ID as before; MR-7 as written. Lock order for targets is (dimensionId, entityId, recordId) with NOWAIT, raced in both input orders.
10. Tenant-shared targets (D10) change X21's ruling "Refuse tenant-shared targets in v1" (X21 note :129). Record it as a ruling change. `ledger_cost_target_sql` stays company-scoped for `costObject`; the shared path is a separate, tested branch that checks read permission on the shared type and a live, unarchived target.
ME-3b DIMENSIONS-ON-DOCUMENTS: open-item line/header binding and re-tag (`reclass`). Enters the open-item plan, so it queues with ACCT-DOC S1/S2.

ME-4 DIMENSION-REPORTS
11. Build as inquiries on the existing record-inquiry block (ACCOUNTING-STATUS amendment 4; ACCT-STATEMENTS-1 D4), not a bespoke read. Keep `ledger_read_cost_object_pl` working unchanged for BUDGET-1. Invariant with a red: for every account and month, the sum over dimension buckets including Unassigned equals the account total. Over 500 groups answers "narrow". Carry the coverage line (amendment 5 of that ruling). Mounting: the stop ruling (item 2) says no statement is mounted for people until the shared count sees documents with no disposition. X21's job P&L is already live, so the orchestrator rules whether a dimension P&L is a "statement" under that rule; until ruled, build and test it, and mount it with the other statements.

ME-5 IC-TAG (HOLD)
12. Lands after FX-1 (or after the owner refuses GL-CLOSE-FX D1). Keep `ledger_lines_counterparty_reserved`; add `counterparty_company_id` beside it; amend ADR-0093's line shape in the same packet. The tag is part of the accepted legs and the entry digest only when present. `ledger_ic_balances` carries home totals when FX-1 exists.
13. The open-item plan decides the tag and passes it; the writer only validates it. Reversal and void copy the stored tag and succeed after the relationship is switched off (as inactive accounts do today). Tag only the eliminable amount: non-recoverable tax folded into an expense line is not tagged (split the leg or carry the eliminable amount). Reds: projection write dropped → reconcile fails; void drops the tag; PST case shows IC difference 0.00.
14. Creating or switching off a relationship is a confirmation-class operation under a permission held in both companies.

ME-6a / ME-6b IC-MIRROR (HOLD)
15. Extend X5-DOCGEN's document generation with a target-company rule ("the company the source's party represents") and frozen fields. No new `intercompanyMirror` copy engine. Appears to need X5 slice 2 (the `bill` target, refused by name in slice 1 and listed as owed in the X5-DOCGEN-1 record); the lane confirms in docs/design-notes/X5-DOCGEN.md first.
16. Rule one lock order (pair row first on issue, confirm and void) and race A-void against B-confirm. Reds: second press or replay makes one mirror; the A-only principal cannot read the draft or any B value; the mirror definer cannot write a B journal entry; MR-4 and MR-9 as written. The mirror carries A's number as the supplier reference so ACCT-DOC S2's uniqueness stops a hand-entered duplicate. A mirror dated into B's closed month posts on B's first open day (owner decision) and shows as in transit. Cross-currency mirrors need FX-3's rate freeze in B; until then refuse by name when the document currency is not B's home currency. Tax treatment waits for the accountant (question 3).
   6a = declaration, pairs table, pending draft created once. 6b = confirm in B, frozen fields, void rules.

ME-7 CONSOLIDATE (HOLD)
17. Depends on ME-6 (pairs table), ACCT-STATEMENTS-1, ACCT-DOC S3 and FX-1 home balances. Sum home amounts. Without FX-1, refuse by name when any company in scope holds a balance outside its home currency. Eliminate each unordered pair once. Reds: three-company scope eliminates each pair exactly once; consolidated total = sum of company statements − eliminations (identity test); MR-2 and MR-5 as written. Built as inquiry variants (amendment 11), with a per-company coverage line; any company with uncounted documents is named on the report. State that goods still in stock are not eliminated and appear in "Intercompany difference".

ME-8 CONSOLIDATE-FX (HOLD)
18. Needs the addendum: presentation currency = the parent's home currency only; rates read from the parent company's GL-CLOSE-FX rate rows; closing = rate on or before the as-of date; "monthly average" defined by the accountant and stored or derived by one stated rule; rounding half-even per row, remainder to CTA; an independent BigInt oracle for CTA (not the plug). Needs the owner's sign-off on GL-CLOSE-FX D1 and the accountant's answer on D9.

Orchestrator
19. Keep one writer queue across all designs. Proposed order: ME-3a → ME-3b / ACCT-DOC S1 → ACCT-DOC S2 (none of these wait for the owner) → FX-1 (once D1 is signed) → ME-5 → REVERSE-1 → FX-3 → ME-6, with INV-VALUATION and REVREC kernel packets slotted by the orchestrator. One Books-mount landing order as well.
20. Gates for lifting HOLD on ME-5..8: owner answer on GL-CLOSE-FX D1; FX-1 landed on ME-1a's home-currency column; accountant answers on D9 and mirror tax; one line in the plan or ADR-0015 recording that intercompany and consolidation are now in scope; the one-page addendum read.

------------------------------------------------------------------
BUILD ORDER (waves)
------------------------------------------------------------------
Wave 1 (start now, in parallel; land in this order): ME-2a COMPANY-ACCESS-WALK · ME-1a HOME-CURRENCY · ME-3a LEDGER-DIMENSIONS (holds the writer slot; FX-1 waits behind it).
Wave 2 (after wave 1 lands): ME-2b ACCESS-UI · ME-1b SET-UP-COMPANY · ME-4 DIMENSION-REPORTS · ME-3b DIMENSIONS-ON-DOCUMENTS (in the open-item queue with ACCT-DOC S1/S2).
Wave 3 (HOLD lifted; after FX-1 lands): ME-5 IC-TAG.
Wave 4 (after ME-5, X5 slice 2, ACCT-DOC S2; FX-3 for cross-currency mirrors): ME-6a then ME-6b.
Wave 5 (after ME-6b, ACCT-STATEMENTS-1, ACCT-DOC S3): ME-7 CONSOLIDATE.
Wave 6 (after ME-7, GL-CLOSE-FX FX-2 rates, addendum): ME-8 CONSOLIDATE-FX.
About 11 lane-days instead of 8; waves 1-2 are about two calendar days with three lanes.

------------------------------------------------------------------
FOR THE OWNER
------------------------------------------------------------------
1. The first half can start today: each company gets a home currency, staff and the assistant are held to the companies they are allowed in, and profit by department, class or location is built (it is switched on together with the other financial statements). These help a one-company business too.
2. The second half (bills between your own companies and one combined set of statements) is designed well but must wait a few days: it overlaps the currency design written the same night, and a combined statement is only honest once the built-in invoices and bills reach the books.
3. Two money mistakes were caught on paper and are fixed in the build instructions: as worded, a pair of companies could be cancelled out twice, and a tax that cannot be claimed back would have shown as a permanent mismatch. Cancelling an entry that carries several tags also gets its own proof test.
4. Please ask your accountant three things (how to convert a foreign company's books, how GST works between your own companies, whether combined statements without posted cancelling entries are acceptable) and your lawyer one (sharing customer records across separate legal companies).

## Orchestrator ruling (2026-12-11)
GO for ME-1..ME-4 with the amendments; ME-5..ME-8 HOLD until a one-page addendum reconciles them with GL-CLOSE-FX and amendment 20's gates are met (the addendum is written after the owner's FX D1 answer). Wave 1 launched now from origin/packet/TRAIN-3: ME-2a COMPANY-ACCESS-WALK, ME-3a LEDGER-DIMENSIONS (writer slot), ME-1a HOME-CURRENCY (only as far as it needs no exchange rates; if the GL-CLOSE-FX read makes home currency part of an FX packet or the D1 signature, the lane STOPs). Accountant (foreign company translation, intercompany GST, consolidation without posted eliminations) and lawyer (sharing customer records across companies) questions recorded.

## Owner decision addendum (2026-12-11)
Owner reply 2026-12-11 ~03:03Z, verbatim: "Yes, all as recommended" (answering: "Do you approve converting foreign-currency amounts into Canadian dollars, and the other four calls?").
D1 SIGNED (see GL-CLOSE-FX-DESIGN ruling addendum). ME-1a HOME-CURRENCY no longer depends on an unsigned decision: build it. The ME-5..ME-8 addendum reconciling with GL-CLOSE-FX may now be written.
