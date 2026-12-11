VERDICT: FIX

Reviewed origin/packet/ME-1a @ 681b7a238 (record-claim head 92e05f6fc) against origin/packet/TRAIN-3 @ 5ea65f0fd, by git archive only.
Method: read the diff, 0071/0074/0104 originals, both design reads (ME amendments 1-4, GL-CLOSE-FX amendment 9), AGENTS.md section 6.
Run: test/architecture/expected-red-live-target.test.ts (pure file scan, node + tsx, no pnpm) on the archived tree. Nothing else run; no PostgreSQL. The three controls were traced by hand, not run.

FINDINGS

1. [BLOCKS] Four existing controls now mutate dead code; the architecture suite is red.
   Where: db/migrations/0141_ledger_home_currency.sql:61 and :79 re-create ledger_set_books_start and ledger_apply_books_start, whose 0074 bodies are the `file` of four controls in test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json (:113 ledger-books-start-locked, :242 ledger-op-prior, plus ledger-op-revision, ledger-op-policy).
   Wrong: those controls edit 0074 text that 0141 replaces, so the mutation never reaches the database. The four refusals (books start locked after an entry, prior changed, stale revision, stale policy) lose their proof.
   Example: `expected-red-live-target.test.ts` "every migration-targeted expected-red control mutates the live definition" fails with "these controls mutate a definition a later migration replaces" naming all four (seen after pinning item 2; item 2 hides it at head).
   Fix: point the four entries at 0141 with originals that match its text once each; re-run them red and restored.

2. [BLOCKS] The new backfill control is unclassified and not pinned; the same test fails first on this.
   Where: test/evidence/ME-1a.expected-red.json "home-currency-backfill-never-guesses" (an UPDATE, which the gate cannot classify); test/architecture/expected-red-live-target.test.ts:819 PINNED_UNCLASSIFIED unchanged, :811 CLASSIFIED 693 -> 695 for three new entries.
   Example: at head the test fails: "a migration-targeted control the gate cannot classify: review it by hand, then pin it" + 'home-currency-backfill-never-guesses'.
   Fix: add the name to PINNED_UNCLASSIFIED with its reason (backfill UPDATE, 0141) and update the count comment above it. 695 is correct once pinned.

3. [RECORD] The gates do not include the architecture suite, and "regen-shared --check current" hid items 1-2.
   Where: docs/execution/packets/ME-1a.md:43-55. Listed: typecheck, lint, unit, reachability, discovery, PostgreSQL files. test:architecture is not listed and not under "Not run locally", yet the packet edits two architecture tests.
   Fix: run test:architecture (docker up) after items 1-2 and cite it; the "expected-red run: 3/3" line must become 7/7 with the four re-pointed controls.

4. [MONEY, silent] "An omitted field keeps the stored currency" has no test and no control.
   Where: 0141:114 `home := coalesce(named, prior_home, 'CAD')`; record Decisions line 1. Tests only cover prior_home NULL (ledger-books-by-hand.test.ts:707) and a CAD company (:739).
   Example: company set to USD on 2026-01-01, no entry yet; the owner moves books start to 2026-02-01 and leaves Home currency blank. Must stay USD with no homeCurrency fact. Change :114 to `coalesce(named, 'CAD')` and every test still passes; the company silently becomes CAD and freezes there at its first entry.
   Fix: one subtest (USD stored, no entry, call without the field and with '' -> changes is the booksStart fact only, stored stays USD) and a control on :114.

5. [MONEY] The owed company's only path (through books start) is never exercised, and nothing tells the owner the company is owed.
   Where: 0141:116 skip branch; test/postgres/ledger-home-currency.test.ts "the owed company is set once" calls the internal setter directly. No read returns home_currency or home_currency_owed (grep of packages/ and apps/web/src: only the Task input and argumentKeys).
   Example: tenant with CAD and EUR entries migrates -> home NULL, owed. The company page shows nothing about it. The owner must guess to type the stored books start twice plus a currency. GL-CLOSE-FX amendment 9 says such a company "stops and is listed"; nothing lists it.
   Fix: a gateway-level subtest on an owed company with entries: {date: stored, expectedPrior: stored, homeCurrency: 'USD'} -> facts booksStart(old = new) and homeCurrency(null -> USD), owed false; then EUR refuses homeCurrencyFrozen; a call without the field refuses booksStartLocked and leaves it NULL/owed. Show the stored currency and the owed state on the company page (or file it by name as owed in the record).

6. [AMENDMENT 3] "Default CAD, shown in the review" is not met; the default is applied in SQL after the person confirms.
   Where: packages/domain/src/bookkeeping/workspace.ts:78-84 (blank optional text input); 0141:114.
   Example: first books start with the field blank. The confirmation can only echo a blank; CAD appears only afterwards as the homeCurrency change fact. Nothing reads the stored value, so "empty: current" cannot be shown either. Typing `usd` refuses with the generic ledger.invalidOperation (0141:93).
   Fix: show the resolved currency before confirm (prefill the input with the stored value or CAD), or record an orchestrator ruling that the label wording is accepted for v1.

7. [AMENDMENT 3] "Grant digest of an existing call without the field is unchanged (test)" has no pinning test, and nothing drives homeCurrency through the TypeScript executor.
   Where: record claim 4; packages/postgres-provider/src/ledger-capability-executor.ts:94. New tests call platform.ledger_apply_books_start by SQL.
   Example: remove 'homeCurrency' from argumentKeys at :94: the Task then refuses every books start that binds the field, and no test in this packet reds (the architecture pin at ledger-journal-core.test.ts:199 reads the surface manifest, not the executor).
   Fix: one executor-level case (existing gateway test in ledger-books-by-hand) with homeCurrency 'USD' that succeeds, and an assertion that a field-less input's attested digest equals a pinned value.

8. [LOW] The backfill writes CAD on companies that have not started books.
   Where: 0141:16-25; test "notStarted ... home CAD".
   Not wrong by amendment 2 ("no entries -> CAD"), and still changeable. Recorded so FX-1 does not read "home_currency IS NOT NULL" as "the owner chose it".

CHECKED AND SOUND (one line each, no action)
- No money arithmetic in this packet: no amount, rate or rounding is read or written. ledger_write_entry is untouched.
- Freeze race: both setters take the company row FOR UPDATE; writers hold it FOR SHARE; ledger_require_writer forces READ COMMITTED. An entry implies books_start, and the CHECK then implies a currency or owed, so "prior NULL with entries" can only be the owed company.
- A field-less call keeps its refusals and their order; on an owed company it still ends in booksStartLocked and rolls back the interim CAD.
- 0141's re-created functions match 0074 apart from the stated additions; ACLs carry over; the new setter is revoked from PUBLIC.
- Backfill SQL is correct for none / one / several currencies; lines share their entry's currency (FK), so reading entries is enough.
- Authored app diff is exactly one description, one input, one binding; compiled lineage 4 -> 5 entries.
- The three ME-1a controls: originals match once each; by trace each kills exactly the subtests it lists.
- Scope: nothing beyond the packet. Fixture edits are one column each.

FOR THE OWNER
The home-currency rule itself is built correctly: it is set when a company starts its books and cannot change after the first entry, and a company with two currencies is never guessed. It cannot merge yet because the change left four older safety checks pointing at code that no longer runs and one required test suite failing, and the "blank keeps your currency" promise has no test.

KERNEL FUNCTIONS TOUCHED
north_star_internal.ledger_set_home_currency(uuid,text) NEW; north_star_internal.ledger_set_books_start(uuid,date) REPLACED; platform.ledger_apply_books_start(uuid,uuid,bigint,text,uuid,text,text,jsonb) REPLACED. Table platform.ledger_companies: +home_currency, +home_currency_owed, +2 CHECKs. NOT touched: ledger_write_entry, ledger_provision_company, ledger_consume_grant, ledger_operation_access, any posting or close function.

## Orchestrator ruling (2026-12-11)
FIX: all eight findings. (1)+(2) Re-point the four existing controls at the live 0141 bodies and classify the new control; run test:architecture and the expected-red live-target test and record real counts. (4) A blank field keeps the stored currency: test and control. (5) Test the owed company's gateway path; a read shows home currency and the owed state. (6) The default CAD is shown in the review before confirm; ISO codes are accepted case-insensitively and stored uppercase; anything else is a typed refusal. (7) Pinned grant-digest test; drive homeCurrency through the TS executor with a control. (8) Store where each home currency came from (backfill or owner) so FX-1 never reads a backfilled value as owner-chosen. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15).
