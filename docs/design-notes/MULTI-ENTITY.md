# MULTI-ENTITY · Several companies in one tenant

Design note for packet [MULTI-ENTITY-DESIGN](../execution/packets/MULTI-ENTITY-DESIGN.md). Docs only.
Base `origin/packet/TRAIN-3` (migration top 0140). Status: DRAFT, design read owed.
Owner direction 2026-12-11: NetSuite level for small and mid businesses in about a week; building blocks, not
features; AI capability first. Citations: a bare four-digit number is the file in `db/migrations/` starting with it.
`C/` = `packages/canonical-model/src/`, `P/` = `packages/postgres-provider/src/`.

## 0. The answer in one paragraph

Most of multi-entity is already built, because ADR-0015 made the company a structural dimension before the first
movement posted. A tenant can hold several legal-entity records. Every entity-owned business row, the whole ledger,
tax registrations, document numbering, the business calendar and the period locks are keyed by company. Memberships
can be scoped to one company. A read can be issued for one company or a set of companies. What is missing is five
things: a **home currency** on each company, **enforced per-company access** everywhere the generic record path reads
or writes, **more reporting dimensions** than X21's single cost object, an **intercompany** tag with a **mirror
document**, and a **consolidation** read with eliminations and currency translation. Each is a generic block that
other features reuse. Section 8 splits the build into eight one-day packets: four of them are useful to a
single-company customer, and four are needed only when a second company exists.

## 1. What exists today

| Capability | State | Where |
| --- | --- | --- |
| Company is a business dimension, not a trust boundary; never in RLS, never ambient | Ruled | `docs/decisions/ADR-0015-legal-entity-business-dimension.md` (Decision, "The dimension is business, not tenancy") |
| Legal-entity master (`legal_entity`, owned by Party): id, code, name, status, tenant-default flag; every tenant provisioned with exactly one | Built | ADR-0015 "The master record"; plan §6 table at `docs/greenfield-north-star-erp-platform-plan.md:1322` |
| Each first-party family declares `entityOwned` or `tenantShared`; the compiler emits `legal_entity_id uuid NOT NULL` + FK for entity-owned | Built | `packages/compiler/src/conformance.ts:37-80` (`LEGAL_ENTITY_FAMILY_RULES`), check at `:1000`, `:3665` |
| Shared masters: legal entity, party (+roles, addresses), item (+aliases), location, tax code, price lists | Built | same list, `tenantShared` rows |
| Entity-owned: stock movements/balances/period lock, POs, receipts, SOs, reservations, shipments, invoices, payments, credits, bills, counts, staged journals | Built | same list, `entityOwned` rows |
| Tenant record types declare `companyOwnership` at creation; company-owned lines inherit the parent's company; company-qualified FKs between company-owned records; shared types link only to shared targets | Built | ADR-0015 amendment 2026-11-18 |
| Uniqueness "within each company" for tenant fields | Built | ledger row X13-UNIQUE-SCOPE (`docs/execution/ledger.md`) |
| Create carries the company as a permission-authorized operand; archived company refused for new work | Built | `docs/decisions/ADR-0055-legal-entity-create-scope-is-a-permission-authorized-operand.md` |
| Issued read scope: `exactlyOne` or `nonEmptySet` of companies, one denial refuses the set, no false zero | Built | `docs/decisions/ADR-0028-issued-legal-entity-read-scope.md`, `ADR-0031-legal-entity-query-operand.md`; used by the books reports `packages/domain/src/bookkeeping/reports.ts:38-46` |
| Membership scoped to one company (`legal_entity_id` NULL = every company) | Built in the ledger, the address connector and X21 | `ledger_may` 0074:385-399, `ledger_may_read` 0071:419-431, `address_company_access` 0052:46 |
| Ledger keyed by company: books start, closed-through, fiscal start month, entry counter, chart (accounts are per company), account map, balances, dimension sets | Built | 0071:76-206, 0093:2-18, 0102:11-17 |
| One entry = one company and one currency; every line's account belongs to the entry's company (composite FK) | Built | 0071 `ledger_lines_account_company`, `ledger_lines_entry_currency` |
| Counterparty on a ledger line | **Reserved, forced NULL** | 0071 `ledger_lines_counterparty_reserved CHECK (counterparty_party_id IS NULL)` |
| Tax registrations (tax numbers) per company over a date range, no overlap | Built | 0072:129-145 |
| Tax codes, components and rates | Tenant-shared | 0072:97-127 |
| Document numbering per company and series | Built | 0076:128-160 (`open_item_number_counters`, `open_item_issued_numbers`) |
| Business calendar per company with tenant fallback | Built | 0073:23-37 |
| Working company in the web shell; hidden company input on forms | Built | `apps/web/src/component-registry.ts:176,2952-2964,4497-4530` |
| Reporting dimension: one cost object per income/expense line, company-owned target only | Built (X21) | 0102:1-37, `P/ledger-cost-object-read.ts`, `docs/design-notes/X21-LEDGER-COST-OBJECT.md` |
| Company home currency | **Absent** | no column anywhere; ADR-0093: "Currencies stay separate in v1, with no conversion" |
| Intercompany, elimination, consolidation, translation | **Absent** | no code; plan lists them as later capability (`plan:510`, `:3456`) |
| Departments, classes, locations as ledger dimensions | **Absent** | 0102 check admits exactly one `costObject` member |

Accounting state by capability: `origin/packet/ACCOUNTING-STATUS-1:docs/execution/audits/ACCOUNTING-STATUS.md`
("Multi-company: Works"; "Multi-currency: Partly, by ruling"; no company P&L or balance sheet yet; first-party
Sales/Purchasing do not post). GL-CLOSE-FX-DESIGN was not pushed when this note was written; this note assumes it
owns **exchange rates, revaluation of foreign-currency balances and realized/unrealized gain or loss**, and consumes
only its rate table (section 3.5).

### 1.1 Which tables carry the company today, and which gain one

Every `platform.*` table below forces RLS with no policy and is reached only through definers that check the company
in code; module tables carry tenant/environment RLS and the query interpreter adds the company predicate
(`P/module-storage-materializer.ts:1701,1732-1738,1838-1840`, `P/module-runtime-interpreter.ts:715,819,1437`).
No platform table has an FK to the legal-entity master; definers check it live (`ledger_company_live` 0074:365).

| Group | Already carries company (`company_id` or `legal_entity_id`) |
| --- | --- |
| Ledger | `ledger_companies`, `_entry_counters`, `_accounts`, `_entries`, `_lines`, `_balances` (0071:76-193), `_account_maps/_bindings/_map_receipts` (0093:2-18), `_dimension_sets` (0102:11), `_origin_accounts` (0103:4) |
| Stock accounting | `stock_accounting_*`, `inventory_legacy_*` (0104), `inventory_document_grants`, `_movement_facts`, `_cost_components` (0099, 0101), `inventory_posting_configurations` (0015:10) |
| Open items, billing, tax | `open_item_number_counters/_issued_numbers` (0076:128-160), `open_item_supplied_lines`, `billing_service_coverage/_charge_sets` (0082), `open_item_post_dispositions` (0083:127), `tax_registrations` (0072:129), `document_tax_assessments` (0081:19), `billing_rate_tables/_list_assignments` (0051), `customer_statement_*` (0124) |
| Other business | `business_calendars` (0073:23, NULL = tenant default), address (0052), communication (0063, 0066), record templates and imports (0069, 0070, 0107), custody (0108), contacts (0116, 0127, 0128), cards (0117), signatures (0130), workflow instances and date/condition state (0036:91, 0097, 0098), line fill, progress, work log, time entries (0089, 0114, 0133, 0134), booking resources (0050, nullable), record moves (0119) |
| Policy | `current_policy_memberships.legal_entity_id` (0025:47, NULL = all companies); staff company assignment (0118:3-50) |
| Module records | every `entityOwned` family and every company-owned tenant type: `legal_entity_id NOT NULL`, in the PK, immutable (column-level UPDATE grant) |

Without a company column, on purpose or reached through a parent: the tax catalog (0072:78-147, tenant-shared), the two
global ledger catalogs, approval grants (company inside the bound `input`), booking commitments (through the resource),
document blobs and attachments (0044, through the owning record), workflow definitions and runs, child rows keyed by
their parent (tax lines, charge lines, calendar versions), and the shared masters.

**Gaining a column in this design:** `ledger_companies.home_currency` and `ledger_lines.counterparty_company_id`.
Nothing else. No shared master becomes company-owned, and no platform table needs a company column backfilled. The
legal-entity master gains a link field, which is a module field, not a platform column.

A tenant can already hold several companies: `operation.legal_entity_create/_update/_archive` exist
(`apps/web/release/app.authored.json`, operations 92-94); provisioning is `oneDefaultPerTenantEnvironment`
(`packages/compiler/src/storage.ts:448-470`) and only the *default* flag is unique (`P/module-storage-materializer.ts:
4973-4995`). Fresh install seeds `DEFAULT` / "Default legal entity" (`P/module-storage-materializer.ts:2994-3027`).
`ledger_companies` rows are provisioned lazily on first posting (`ledger_provision_company`, 0071:252).

## 2. The engine, in one picture

```
company A books ──┐                          ┌── consolidation read (scope {A,B}, presentation currency P)
   lines tagged   │  counterparty = B        │     1. sum each company's balances (existing projection)
   cp=B on IC legs├──► IC balance projection ├──►  2. translate each company's home currency to P (FX rates)
company B books ──┘  (company, cp, account,  │     3. eliminate IC pairs inside the scope, show the residual
   lines tagged       currency, month)       │     4. group by account code; CTA row; IC difference row
   cp=A on IC legs                           └──
mirror block: issue in A ──(same txn)──► pending draft in B ──(B confirms)──► posts in B
```

Nothing in the engine is accounting-specific except the ledger columns. The generic pieces are the paired record
across companies, the company-set read, the per-company membership check and the dimension set.

## 3. Generic blocks exposed

Each block is a contract with three unchanged users, in the style of LEDGER-REPORTS-1.

| Block | Most general form | Three users | Boundary in this design |
| --- | --- | --- | --- |
| Company access | A principal holds a permission in a set of companies; every read and write of an entity-owned row checks the row's company against it | Clerk per branch, bookkeeper for two of five companies, AI agent acting for a person | One membership row per (principal, role, company or all) |
| Company profile | A company record carries home currency, tax registrations, calendar, numbering, books start and lock | Second company setup, AI "add a company", import | Home currency immutable after the first entry |
| Dimension set | A ledger line carries an interned, immutable set of up to four typed members, one per declared kind | Department P&L, class (product line) P&L, location P&L, job cost (X21) | Income and expense lines only in v1 |
| Paired record | A declared source type in company A creates, in the same transaction, a linked draft of a declared target type in company B; the pair is immutable and each side is confirmed in its own company | IC invoice → IC bill, IC stock transfer out → transfer in (later), IC loan note → borrowing note | Source and target both open-item types in v1 |
| Counterparty tag | A ledger line names the other company of an intercompany relationship | IC receivable/payable, IC revenue/expense, IC loan | Only companies in the same tenant and environment with an active relationship |
| Company-set read | A released query runs over a non-empty issued company set and combines per-company results by a declared rule | Consolidated TB, P&L, balance sheet; cross-company stock availability; group AR aging | One denial refuses the whole set (ADR-0028) |

### 3.1 Company access (the boundary)

The membership table already scopes a role to one company (`m.legal_entity_id IS NULL OR m.legal_entity_id =
company`, 0074:394). The ledger, X21 and the address connector check it. The generic record path — module storage
queries and operations over entity-owned types — must be shown to check the same predicate on every row, not only at
read-scope issuance. The policy decision already does
this for scoped reads: a request naming companies is allowed only when every one is in the principal's memberships
(`P/current-policy.ts:354-360`), and the company list query returns only membership companies (`:340-351`). Thirteen
definers repeat the SQL predicate (`ledger_may`, `booking_company_visible` 0053:392, `tax_granted` 0072:179,
`card_may_operate` 0117:167, `record_import_in_scope` 0107:63 and others), each written by hand. So ME-2 is an
**audit plus gap fill**, not a new mechanism: one shared `north_star_internal.company_may(company, permission,
resource)` predicate (the GENERALIZE candidate named at 0074:381-384), a test that walks every entity-owned family and
every surface (list, get, search, saved views, rollups, linked reads, exports, files and attachments reached through a
record, workflow reads, agent tools), and the roles screen showing each membership's company.

Rules:
- A principal's **companies** = the companies of its live memberships for the permission; NULL means every company,
  including ones created later. Recommended UI words: "All companies" or a list of names.
- Read: an entity-owned row is visible only when the reader holds the read permission in the row's company. A list
  over a scope outside the principal's companies refuses before SQL with the same body as an unknown company.
- Write: the create operand (ADR-0055) and every update, transition, post and void check the row's stored company.
- Links: a company-owned record may link to another company's record only through a relation declared
  `crossEntityAllowed` (ADR-0015 "Relations need declared cross-entity semantics"). In v1 the only such relation is the
  mirror pair (3.4). Tenant-shared targets (party, item, location) are visible to every company.
- The working company is a convenience, never authority (ADR-0015 2026-09-15 clarification).
- The AI agent acts as the person: the same company set, the same refusals, and the company is an explicit tool
  argument whenever more than one company is visible.

### 3.2 Company profile

Add to `platform.ledger_companies`: `home_currency text REFERENCES platform.ledger_currencies`, with
`CHECK (books_start IS NULL OR home_currency IS NOT NULL)` (rows are provisioned lazily before books start). It is
set by the books-start operation (0074:428) together with the books start date, defaulted to the currency of the
company's existing entries, and refused once the company has an entry (the same rule that freezes books start,
0074:156-166).
Home currency is what the company reports in and what consolidation translates from. It does **not** make other
currencies convert: foreign-currency lines keep their own currency (ADR-0093), and revaluation into home currency
is GL-CLOSE-FX's.

Tax numbers are the existing `platform.tax_registrations` rows (0072:129). The company page lists them with the
existing registration operation; no new storage. Legal name, business number and address are ordinary fields of the
`legal_entity` master, which Customize can extend.

Creating a second company is the existing master create (`operation.legal_entity_create`) plus books start, chart setup (0074:548), calendar and map.
One confirmation-class **"Set up company"** command composes those steps so a person or the AI does it in one review:
name, code, home currency, books start, country/province starter chart, copy the account map from an existing
company (same codes and roles). Copying the chart and map is what makes consolidation by account code work (D5).

### 3.3 Dimension set (departments, classes, locations — reusing X21)

X21 already designed for this: "Members are sorted by dimension ID, with one member per kind. V1 accepts exactly one
member" (`docs/design-notes/X21-LEDGER-COST-OBJECT.md:57`). Extend, do not fork:

- `platform.ledger_dimension_sets.members` admits one to four members, strictly sorted by `dimensionId` from the
  closed list `class`, `costObject`, `department`, `location`. Replace the 0102 check
  (`members = jsonb_build_array(members->0)`) with a validator over each member and the order.
- A tenant declares a dimension kind once in a v6 `ledgerDimensions: [{dimensionId, entityId}]` catalog member,
  beside X21's `costObjects`. `department` and `class` bind a tenant record type (the AI drafter creates a
  "Department" type with code and name when asked). `location` binds the first-party `location` family.
- **Tenant-shared targets are admitted for `department`, `class` and `location`** (location is `tenantShared`,
  `conformance.ts:44`), so one department list can serve every company. The set stays company-scoped; only the
  member points at a shared record. `costObject` keeps X21's company-owned-only rule.
- A posting declaration binds each kind from the header or the document's own line, with X21's rules (one source
  per declaration per kind, requiredness from the relation, no fill-in from the header). Manual journals bind per line.
- The writer validates each member exactly as X21 validates a cost object: registered kind, live target, read
  permission in the entry company (for shared targets: read permission on the shared type), lock targets
  FOR SHARE NOWAIT in (dimensionId, entityId, recordId) order. The role guard stays: income and expense lines only.
- Mirrors and voids copy the stored set ID, as X21 does. Re-tagging is X21's confirmed `reclass`.
- Reports: generalize `ledger_record_pl` / `P/ledger-cost-object-read.ts` into a P&L **by any one or two dimension
  kinds** with an explicit Unassigned bucket and withholding when a target is unreadable (X21 rules).

### 3.4 Paired record (the mirror document)

Declaration, on the source open-item type (`C/open-item-schema.ts`):

```
intercompanyMirror: { targetTypeId, partyRelation, fieldMap: [{from, to}], lineMap: [{from, to}] }
```

- The source document's party must be a party that **represents a company** (new link on the `legal_entity` master:
  `representedBy` party, one per company, tenant-shared). Issuing an invoice in A to "Company B Ltd." as customer
  makes it intercompany; the counterpart company is read from that link, never typed by the clerk.
- Issue in A, in the same transaction, after A's journal entry: the IC definer creates one draft of the target type
  in B with the mapped fields frozen (number of A's document, date, currency, lines, amounts, tax components) and
  party = A's representing party. The draft is linked both ways through a `crossEntityAllowed` relation and an
  `intercompany_pairs` row (tenant, environment, source company, source type/record, target company,
  target type/record, state).
- The draft in B is **pending**: B's clerk (with B's permission) picks B's own coding (expense roles, dimensions) and
  confirms; amounts, currency, date and the counterparty cannot change. Posting runs B's ordinary open-item Issue.
- A's actor gains no right in B. The draft is written by the IC definer under the pair declaration; reading it needs
  B's permission. A sees only "Mirror: pending / posted in Company B" from the pair row, not B's content.
- Void of A's document: refused while the mirror is posted (void B first); voids a pending mirror in the same
  transaction. Void of B's mirror returns it to pending unless A voided.
- A mirror into a closed period in B holds as "closed books" (existing writer rule); the consolidation shows it as
  in-transit.
- The same block later serves IC stock transfer (shipment in A, receipt in B) using ADR-0015's "balanced pair of
  movements across two entity values".

### 3.5 Counterparty tag and the consolidation read

**Tag.** Replace `ledger_lines_counterparty_reserved` with a nullable `counterparty_company_id uuid`, FK to
`ledger_companies` in the same tenant and environment, `CHECK (counterparty_company_id <> company_id)`, and a writer
check that an active `intercompany_relationships` row exists for (company, counterparty). Keep
`counterparty_party_id` reserved and NULL. The writer sets the tag on the control leg and on income/expense legs of
an entry whose source is an intercompany document (party represents a company); tax legs stay untagged (tax is paid
to a government, not eliminated). Manual journals may tag a line explicitly (IC loans, management fees).

**Accounts.** No new core roles. The account map already binds a role with an optional qualifier
(ADR-0093 §"Account map"). Add the qualifier value `intercompany` so receivable/payable/revenue/expense of IC
documents can map to separate accounts (1150 Due from affiliates, 2150 Due to affiliates). Unmapped falls back to the
ordinary account; elimination reads the tag, not the account.

**IC balance projection.** `platform.ledger_ic_balances` (tenant, environment, company, counterparty company,
account, currency, month, debit, credit), written by the writer in the same transaction for tagged lines,
rebuildable from lines, checked like `ledger_balances` (ADR-0057 pattern). Lock position: right after the
ordinary balance rows, ascending.

**Consolidation read** (`bookkeeping_consolidated_trial_balance`, `_profit_loss`, `_balance_sheet`):
- Scope: `legalEntityScope.cardinality = nonEmptySet` (ADR-0031). The reader needs journal read in every member.
- Presentation currency P: a parameter, default the parent company's home currency.
- Per company and currency, read balances through the date (existing projection plus edge-day lines, the
  LEDGER-REPORTS-1 cost rule). Translate each company's amounts to P:
  - balance-sheet classes at the **closing rate** of the as-of date;
  - income and expense at each month's **average rate**, month by month (the projection is monthly);
  - equity (owner equity, opening balance, retained earnings) at the rate of each month it was posted (historical);
  - the difference that makes the translated statement balance is one row, **Currency translation adjustment**
    (equity). A company whose home currency is P and lines in P translate at 1.
  - Rates come from GL-CLOSE-FX's rate table (pinned version, source, date). A missing rate withholds the whole
    consolidation with "Rate missing: USD→CAD 2026-11-30"; it never treats a missing rate as 1.
- Eliminate: for every ordered pair (X, Y) both in scope, remove the translated tagged balances of X with
  counterparty Y and of Y with counterparty X. The translated net of those removals is shown as **Intercompany
  difference** (equity side), never silently absorbed. A pair whose counterparty is outside the scope is not
  eliminated (it is a real balance from the group's point of view).
- Group rows by account code and kind role across companies. A code whose kind differs between companies refuses that
  row by name ("Account 1150 is an asset in A and a liability in B"). Drill-through goes to each company's GL detail
  and rechecks that company's read.
- One request, one snapshot, the LEDGER-REPORTS-1 budgets and continuation rules.

### 3.6 AI first

Every block is a released Semantic Operation or Query, so the in-app agent uses it with the person's own grants and
no new tool: "set up a second company in USD from January 1" (Set up company, one review), "add departments Sales and
Ops and tag this bill" (ME-3 declaration through the Customize drafter, then the ordinary post review), "bill B Ltd.
for October management fees" (the IC invoice; the agent reports the mirror as pending in B), "consolidated P&L for Q4
in CAD" (the company-set read; a refusal names the missing rate or company). The company is an explicit argument
whenever the person can see more than one company; the agent never picks the working company as authority.

## 4. Data model and migrations

All changes are additive; pre-tenant mode (ADR-0066) allows a re-baseline if the planner refuses one.

| Packet | Table | Change |
| --- | --- | --- |
| ME-1 | `platform.ledger_companies` | `+ home_currency text` FK `ledger_currencies`, required once books start is set (backfill: the currency of existing entries, else `CAD`); frozen after first entry |
| ME-1 | `legal_entity` master (module) | `+ representing party` link (tenant-shared, optional, unique per party) |
| ME-2 | none (functions only) | shared `company_may` predicate; definers switch to it; see 3.1 |
| ME-3 | `platform.ledger_dimension_sets` | check widened to 1-4 sorted members; new member validator; tenant-shared targets for three kinds |
| ME-5 | `platform.ledger_lines` | `+ counterparty_company_id uuid NULL`, FK, `<> company_id`; index (tenant, environment, company, counterparty, entry) |
| ME-5 | `platform.intercompany_relationships` (new) | (tenant, environment, company, counterparty company, active, receipt); both directions stored; RLS forced, definer-only |
| ME-5 | `platform.ledger_ic_balances` (new) | projection as in 3.5 |
| ME-6 | `platform.intercompany_pairs` (new) | source/target company, type, record, state; unique per source record; RLS forced, definer-only |

**Existing single-company tenants.** They already have exactly one `legal_entity` row with the default flag and every
entity-owned row points at it. Migration: backfill `home_currency`; nothing else changes. No relationship exists, so
no line can be tagged; no second dimension kind is declared, so every set stays one member; the books reports run
with `exactlyOne` as today. Oracle: the posting plan, digest and accepted legs of every existing test fixture are
byte-identical before and after (control MR-8).

**What gains an entity column.** Only `ledger_companies.home_currency` (a profile fact) and `ledger_lines.
counterparty_company_id` (a second company reference). No tenant-shared master becomes entity-owned. Customers,
suppliers, items, locations, tax codes and price lists stay shared (D7); a company restriction on a shared master is a
later policy narrowing, not storage.

## 5. Invariants — what must never leak between companies

1. A principal without permission in company B never learns that a B row exists: not a value, label, count, total,
   suggestion, number gap or error difference. "Not yours" and "not there" are one byte-identical refusal.
2. Every ledger line's account, dimension set and balance row belong to its entry's company (existing FKs). The only
   cross-company reference on a line is `counterparty_company_id`, and only under an active relationship.
3. A dimension member that points at a company-owned record points at the entry's company (X21 FK + scoped read).
4. Creating a mirror in B grants the A actor nothing in B. The mirror's money fields equal the source's, frozen.
5. Numbers, books start, closed-through, calendar and entry counters are per company; closing A never blocks B.
6. A consolidated figure exists only if every company in the scope is readable and every needed rate exists; one
   failure withholds the whole report, never a partial total presented as complete.
7. Eliminations remove only pairs inside the scope, and the residual is always displayed.
8. A single-company tenant's postings, digests and reports are unchanged byte for byte.

## 6. Refusals (typed, by name)

| Refusal | When |
| --- | --- |
| `company.unavailable` | Unknown, archived for new work, or not permitted (one body) |
| `ledger.homeCurrencyFrozen` | Home currency change after the first entry |
| `ledger.dimensionKind` / `ledger.dimensionUnavailable` | Undeclared kind, two members of one kind, unsorted, dead or unreadable target |
| `ledger.counterpartyUnavailable` | Tag without an active relationship, tag equal to own company, foreign company |
| `intercompany.partyNotCompany` | Mirror declared but the document's party represents no company |
| `intercompany.mirrorPosted` | Void of a source whose mirror is posted |
| `intercompany.frozenField` | Edit of amount, currency, date or counterparty on a mirror |
| `consolidation.rateMissing` | No rate for a needed (currency, date) |
| `consolidation.accountKindConflict` | One code, two kinds across the scope |
| `consolidation.scopeDenied` | Any company in the set not readable (ADR-0028 one-denial rule) |

## 7. How tests prove it

Fixture: tenant T with companies A (CAD) and B (USD), principal `pa` scoped to A, `pb` scoped to B, `pab` to both,
`pall` NULL-scoped. A second tenant T2 for the existing cross-tenant controls.

**Oracles** (each a test that computes the expected value independently):
- O1 Access: for every entity-owned first-party family and one company-owned tenant type, `pa` lists, gets, counts,
  searches and reports only A rows; the B request body equals the unknown-UUID body byte for byte.
- O2 Dimensions: a CAD 300.00 expense split 100.00 Dept Sales / Class Retail / Location Vancouver and 200.00 Dept
  Ops; P&L by department = 100.00 / 200.00, by location = 100.00 Vancouver + 200.00 Unassigned; the account total
  still equals 300.00 in `ledger_balances`.
- O3 Mirror: A issues CAD 1,050.00 (1,000.00 + GST 50.00) to "B Ltd."; B's pending bill shows the same lines and
  total; after B confirms, A's IC receivable 1,050.00 Dr and B's IC payable 1,050.00 Cr.
- O4 Elimination (same currency): with A and B both CAD, consolidated TB has no Due from/to affiliates rows,
  revenue reduced by 1,000.00, expense reduced by 1,000.00 (B fully recoverable GST), IC difference 0.00.
- O5 Translation: B in USD with a 600.00 USD cash balance from a USD 600.00 opening, closing rate 1.40, average 1.35
  for a 100.00 USD expense month, historical 1.30 for the opening: hand-computed CAD TB including CTA.
- O6 Unchanged: every existing single-company postgres test passes with identical digests.

**Expected-red controls** (one per silent-harm claim; each names the code change that must turn the check red):

| ID | Silent harm | Remove this and the check turns red |
| --- | --- | --- |
| MR-1 | A B-scoped clerk reads A's invoices | Drop the membership company predicate in the generic entity-owned read; O1 for `pb` on A must fail |
| MR-2 | Consolidation silently omits a denied company | Coalesce a denied member to "skip"; `pa` asking for {A,B} must refuse, not return A alone |
| MR-3 | A tag names a company outside the tenant or without a relationship | Remove the relationship check in the writer; a direct writer call tagging T2's company must fail |
| MR-4 | Mirror amount drifts from source | Let the mirror read line amounts from the editable draft instead of the frozen pair; edit then confirm must refuse |
| MR-5 | Elimination hides a mismatch | Absorb the residual into CTA; a B mirror booked 990.00 must show IC difference 10.00 |
| MR-6 | A missing rate is treated as 1 | Coalesce missing rate to 1; report must withhold |
| MR-7 | A shared department lets B's line carry A's cost object | Apply the tenant-shared admission to `costObject`; X21's foreign-company control must still fail the post |
| MR-8 | Single-company tenants change behaviour | Default the counterparty tag from the party for every party; the pinned digests of existing fixtures must differ |
| MR-9 | Voiding A while B's mirror is posted leaves one side | Remove the posted-mirror void refusal; A void must refuse and B's payable remain |

## 8. Build packets (each about one day for one Opus lane)

All touch money or access, so all are Critical; each runs CI full. Migration numbers are renumbered at merge.

| Packet | What a person can verify | Size | Migration | Depends on | Serial with |
| --- | --- | --- | --- | --- | --- |
| ME-1 COMPANY-PROFILE | "Set up company" command: second company with home currency, books start, starter chart and copied map in one review; AI can do it; tax registrations on the company page | 1 day | yes (home currency, representing party) | none | books-start definer (0074) |
| ME-2 COMPANY-ACCESS | Membership scoped to companies in the roles screen; O1 over every entity-owned family; working-company picker lists only permitted companies; agent tools take `company` | 1 day | functions only | none | none (no writer) — parallel with ME-1, ME-3 |
| ME-3 LEDGER-DIMENSIONS | Declare Department/Class/Location; a manual journal and an invoice post tagged lines; reclass a tag | 1 day | yes (sets, writer) | X21 on main | every journal-writing lane (`ledger_write_entry`) |
| ME-4 DIMENSION-REPORTS | P&L by one or two dimensions with Unassigned; Customize + AI drafter "add a reporting dimension" | 1 day | yes (read function) | ME-3 | none (read) |
| ME-5 IC-TAG | Relationship between A and B; manual IC loan journal tagged; IC balance projection reconciles; map qualifier `intercompany` | 1 day | yes (line column, two tables) | ME-1, ME-3 merged (writer serial) | journal writers |
| ME-6 IC-MIRROR | Invoice in A to "B Ltd." creates pending bill in B; B confirms; void rules; A sees only pair status | 1 day | yes (pairs table, definer) | ME-2, ME-5 | open-item Issue lanes |
| ME-7 CONSOLIDATE | Consolidated TB/P&L/BS for a same-currency group with eliminations and IC difference | 1 day | yes (read function) | ME-5, ACCT-STATEMENTS-1 (company P&L/BS) | none (read) — parallel with ME-6 |
| ME-8 CONSOLIDATE-FX | Presentation currency, translation with CTA, rate-missing refusal | 1 day | maybe | ME-7, GL-CLOSE-FX rates slice | none (read) |

Critical path: ME-3 → ME-5 → ME-6 (writer chain) and ME-5 → ME-7 → ME-8. With three lanes: day 1 ME-1, ME-2,
ME-3; day 2 ME-4, ME-5 (after ME-1 and ME-3 merge); day 3 ME-6, ME-7; day 4 ME-8 if the FX rate slice has
landed. About four working days of calendar time, eight lane-days.

## 9. Owner decisions (each with a Recommended choice)

| # | Question | Recommended |
| --- | --- | --- |
| D1 | Build now or after the first customer? | **Build ME-1 to ME-4 now** (home currency, access, dimensions: useful to a one-company business and they close an open ADR-0015 gap). **Build ME-5 to ME-8 when ACCT-STATEMENTS-1 and the GL-CLOSE-FX rate slice land**, which keeps the week target without building consolidation on reports that do not exist yet. If the first customer is single-company, ME-5 to ME-8 may wait for the first two-company prospect with no rework. |
| D2 | Home currency mutability | Set at books start; frozen after the first entry. |
| D3 | Mirror: pending draft or atomic post in both companies? | **Pending draft in B, confirmed by B.** Atomic posting would let A's clerk post B's books. |
| D4 | Eliminations: computed at read, or posted entries in an elimination company? | **Computed at read** with the residual shown. Posted eliminations (NetSuite's elimination subsidiary) wait for partial ownership. |
| D5 | How companies' charts line up in consolidation | **By account code and kind**, with "Set up company" copying the chart; a separate group chart mapping later if needed. |
| D6 | Ownership | **100 % owned subsidiaries only**; no minority interest or equity method in v1. |
| D7 | Customers, suppliers, items: shared or per company? | **Shared** (as today); per-company restriction later as policy, not storage. |
| D8 | Dimensions on balance-sheet lines | **No in v1** (income and expense only, X21's guard); balance sheet by location later. |
| D9 | Translation method | **Current-rate**: closing rate for balance sheet, monthly average for P&L, historical for equity, CTA in equity. |
| D10 | Tenant-shared dimension values (one department list for all companies) | **Yes** for department, class and location; cost objects stay company-owned. |

## 10. Questions for the design read

1. The policy decision checks scoped reads against memberships (`P/current-policy.ts:354-360`). Is there any
   entity-owned path that reaches SQL without a scoped decision (search, rollups, linked reads, attachments, agent
   tools)? ME-2's walk answers it; any hit is a silent-harm fix with a red.
2. Is putting `counterparty_company_id` on `ledger_lines` right, or should the tag live in the dimension set as a fifth
   kind? Recommendation: a column — it is a company reference with its own FK and must work on control legs, which the
   dimension role guard refuses.
3. Must the mirror's tax be recomputed in B (B's registration may differ), or frozen from A? Recommendation: A's
   output tax is B's input tax by law; freeze A's components and let B's registration decide recoverability, as the
   payable posting already does (0094).
4. Confirm GL-CLOSE-FX's rate table shape (currency pair, date, rate kind closing/average, source, version) before ME-8.
