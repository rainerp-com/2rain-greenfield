# ACCT-DOC-POSTING · Built-in Sales and Purchasing documents post to the books, with their tax evidence

Design only. No code, no migration, no tests. Written 2026-12-11 against `origin/main` `aae9fe1a0`; every
"today" claim cites that tree (`P/` = `packages/postgres-provider/src/`, `M/` = `db/migrations/`). Packet record:
`docs/execution/packets/ACCT-DOC-POSTING-DESIGN.md`. Inputs: `AGENTS.md`; `mission-cadence`;
`docs/execution/packets/ACCOUNTING-1.md`; ADR-0093; on `origin/packet/ACCOUNTING-STATUS-1` (`8e4da021c`) the audit
`docs/execution/audits/ACCOUNTING-STATUS.md`, the design read `reviews/ACCOUNTING-STATUS-1-design-read.md`
(amendments 5 and 18) and `reviews/ACCT-TAX-RETURN-1-stop-ruling.md`; and the unmerged X35 cutover design
`docs/design-notes/X35-FIRST-PARTY-OPEN-ITEMS.md` on `origin/notes/X35-FIRST-PARTY-OPEN-ITEMS` (`d93e125cc`, base
`45f25fe3d`), which this note **adopts and completes** rather than restates. Where this note says "X35 §…", the
detail lives there; this note re-grounds it on today's `main` and adds what X35 does not cover: the generic
coverage count (amendment 5), existing-tenant handling, the owner's before/after, and per-slice silent-harm reds.

Classification: **Critical** (money, tax, a journal writer's new callers). Stop-ruling item 4: "Built-in Sales and
Purchasing documents must post to the books ... it gets its own design packet and design read before any build."

## 0. In plain words, for the owner

Today a business that builds its invoices and bills in Customize gets a journal entry, GST and PST split to their
own accounts, and a reversal on void. A business that uses the **built-in** Sales invoice, customer payment, credit,
and the built-in Purchasing bill, vendor payment and vendor credit gets **nothing in the books**. Every report built
on the books would quietly leave out every built-in invoice and bill.

This design does not build a second way to post. It makes the built-in documents **ordinary declared documents**,
the same kind Customize makes, so they go through the **one** posting path that already exists, with the same
review screen, tax evidence, void reversal, company walls and closed-month refusals. The old built-in money engine is
then deleted. Nothing already in the database is converted. Before the first real customer, the demo data is reset.
After that, the cut-off between "before the books" and "in the books" is the company's **books-start date**, which
the owner sets and sees. Three visible changes come with it: tax codes become GST/PST codes from the tax catalog,
not one combined percentage; tax is rounded once per tax per document, not per line (a few cents can differ from
today on a new document); and a credit note must say which original lines and tax it reverses.

## 1. Today on main (cited)

### 1.1 The built-in documents write no journal and no tax evidence

- One generic settlement executor runs both families. Its header says "No ledger, no provider, no other currency"
  (`P/settlement-capability-executor.ts:55`); the specs repeat it (`P/receivables-capability-executor.ts:12`,
  `P/payables-capability-executor.ts:16`). Product wiring: `apps/api/src/erp-capabilities.ts:15-16,34-35`; engine row
  `test/architecture/engines.manifest.json:80-89`.
- Entities: `customer_invoice`, `customer_invoice_line`, `customer_payment`, `customer_credit`
  (`P/receivables-capability-executor.ts:25-33`); `vendor_bill`, `vendor_bill_line`, `vendor_payment`, `vendor_credit`
  (`P/payables-capability-executor.ts:27-35`). Actions: `post`, `void`, `pay`, `credit`, `reopen`, `confirm`
  (`P/settlement-capability-executor.ts:60-61`; receivables `:49-56`, payables `:62-67` of their spec files).
- Post writes the document's lines and header figures and nothing else: line INSERT at
  `P/settlement-capability-executor.ts:1100-1134`, header UPDATE (state, currency, due date, subtotal, charges,
  tax, total, paid, credited, balance) at `:1156-1193`. No journal, no open item, no document-tax row.
- Tax is one percentage per line or charge, copied from a first-party `tax_code` record
  (`packages/domain/src/catalog/definition.ts:19,52-54`; references `packages/domain/src/app/record-references.ts:39-49`)
  and multiplied per line (`P/settlement-capability-executor.ts:1024-1032,1077-1081`; `P/commercial-amounts.ts:277-283`).
  The invoice line stores `tax_rate_percent` and `tax`, **no tax code** (`packages/domain/src/sales/definition.ts:1301-1311`).
  The demo seeds a combined code "GST 5% + BC PST 7%" at rate 12 (`packages/domain/src/app/seed.ts:142-146`). So the
  GST/PST split the books and the return need **cannot be recovered** from a stored built-in document.
- Void sets state `void` and balance 0 only while nothing is paid or credited
  (`P/settlement-capability-executor.ts:1224-1245`). Pay and credit move a header balance (`:1257-1339`); a credit is
  one amount with no lines and no tax (`packages/domain/src/sales/definition.ts:1343-1359`).
- Dates: the bill is dated at the posting instant (`P/payables-capability-executor.ts:68`), the invoice keeps its
  draft date (`P/receivables-capability-executor.ts:57`); `invoice_date` is an instant, not a civil date
  (`packages/domain/src/sales/definition.ts:1273`).
- Replay: `PostgresTrustService.executeIdempotentAcceptedMutation` keyed by action, idempotency key, input digest,
  release and fence (`P/settlement-capability-executor.ts:566-584`). Company: read from the target row
  (`:475-504`), then every query filters by it (e.g. `:711`).
- The first-party modules declare no `openItems` or `documentTaxes` (zero hits in `packages/domain/src`).

### 1.2 The declared documents' posting path (the one writer)

- **The writer.** `platform.ledger_write_entry` (8 arguments), latest at `M/0103_ledger_stock_gates.sql:21`. It
  refuses a second writer call in one transaction (`0103:36-38`), books not started (`:72`), an entry on or before
  closed-through (`:73`), before books start except `opening` (`:74`), and receivable/payable control roles except
  for `openItem.issue`/`openItem.void` (`:102-107`). Entry shape and keys: `M/0071_ledger_journal_core.sql:114-158`.
- **The open-item poster.** Dispatcher `platform.open_item_post`, latest at `M/0102_ledger_cost_objects.sql:573`;
  mapped and taxed issue (`openItem.issue/v2`) at `0102:589-660`; every other binding, including every void, goes to
  the internal body at `0102:430` (`0102:586-588`). The plan (accounts, tax legs, payable guards, digest):
  `open_item_post_plan`, latest `0103:196` (closed books `:214`, payable inventory/COGS refused `:220-222`, unmapped
  role `:263`, `postingDigest` `:271`). Review before confirm: `M/0096_open_item_issue_review.sql:3`.
- **Dispositions.** One per issue and per void: `platform.open_item_post_dispositions` (`M/0083_ledger_open_item_post.sql:127-144`),
  `not_posted` in `undeclared | booksNotStarted | zeroTotal` (`:137`), one per grant (`:140`). A deferred trigger
  refuses an issue or void grant that commits without its disposition (`0083:312-317`). Undeclared:
  `0102:505-506`; books not started / zero total: `0102:541-546`.
- **Idempotency.** Entry key `ledger_entries_open_item_key` (`0083:123-125`); one disposition per grant (`0083:140`);
  the grant is consumed once and bound to release, operation, record and principal (`0102:443-447`).
- **Tax evidence.** Assessment keyed by canonical entity ID and record (`M/0081_document_tax.sql:19-39`, unique
  `:36`), per-component totals (`0081:71`), withdrawals (`0081:86-93`); non-recoverable input tax frozen per line and
  component (`M/0085_document_tax_evidence.sql:123-156`). Issue/v2 posts only against a live assessment of the same
  invocation and company (`0102:613-617`); void withdraws it (`P/open-item-capability-executor.ts:1784`).
- **Void reversal.** Mirrors the original stored lines (`0103:40-51`), dated `greatest(today, original date)`
  (`0102:539`); closed books refuse (`0102:540`).
- **Company and tenant.** Tenant and environment from `trusted_tenant_id()`/`trusted_environment_id()` (`0102:433`);
  company read from the stored header row under `FOR NO KEY UPDATE` (`0102:458-461`), then every read adds it (`0102:481`).
- **Declaration resolution.** The binding is read from the active release's operation-catalog projection
  (`0083:153-159`, requires `humanRequired`), tables and columns from its storage-target projection (`0102:455-457`),
  both through `north_star_internal.ledger_release_projection` (`M/0079_ledger_document_post.sql:53-63`). The
  TypeScript caller: `P/open-item-capability-executor.ts:621-641`. Declaration shape: `openItems`
  (`packages/canonical-model/src/open-item-schema.ts:71-102`: entity, direction, currency, number, document date,
  total, balance, the five states, issue and void operations), `openItemPostings` (`:130-141`), `documentTaxes`
  (`packages/canonical-model/src/document-tax-schema.ts:11-41`); binder `bindOpenItems`
  (`packages/canonical-model/src/open-item.ts:397`). Customize members: `declareOpenItem`
  (`packages/customization/src/apply.ts:369-370`), `declareOpenItemPosting`
  (`packages/customization/src/apply/open-item-posting.ts:18`).
- **No generic list of issued documents exists.** No view or function enumerates them; `open_item_issued_numbers`
  has no entity column (`M/0076_open_items.sql:140-156`).

### 1.3 What landed since X35 was written (its prerequisites)

X35 (`d93e125cc`) was written before these reached main; each is now on main with its record:
progress quantities and the staging reader (`docs/execution/packets/X31-PROGRESS-QTY.md`, `X31-PROGRESS-READER.md`),
supplier invoice total (`X26-SUPPLIER-TOTAL.md`), record-raises-record without money (`X5-DOCGEN-1.md`), scoped
unique fields (`X13-UNIQUE-SCOPE.md`), the stock gates and company stock-accounting rails (`X22-S1A-GATES.md`,
`X22-S1B-RAILS.md`), and the `declareOpenItem` member. X3 guarded moves is recorded as STOPPED
(`X3-GUARDED-MOVES.md:3`); slice 1 below takes the order release/reopen guards from X3 if it has landed, otherwise
builds them as X35 §"Release or reopen an order" says. The name-law guard refuses a new migration that names a
first-party entity (`test/architecture/first-party-names.policy.json:5-12,13-25`; PRESS011 red at
`test/architecture/module-press-law.test.ts:2218-2230`).

## 2. The fork: declared documents, not a declaration bridge

**Decision (recommended; design read to confirm): the built-in documents become declared open items with declared
document tax and a declared posting rule, run by the open-item core. No bridge.** ADR-0093 §2 already says it:
"First-party Receivables and Payables declare rules as authored data in the same shape; generic posting code never
names a module."

| | A. Declared documents (chosen) | B. Bridge: a `documentPosting` binding on the settlement capability |
|---|---|---|
| Writer | `open_item_post` → `ledger_write_entry`, unchanged | Still `ledger_write_entry`, but a second caller with its own evidence |
| Tax evidence | Catalog assessment at issue (`0081`, `0085`), components frozen | None to read: lines hold a combined percent (§1.1); splitting it would be a guess (X35 forbids it) |
| Review and grant | G12 review and `humanRequired` grant (`0096:3`, `0083:156-159`) | Settlement ops have no posting review; the deferred check (`0083:312-317`) keys on the open-item capabilities, so a bridge needs a second check |
| Void | Mirror of stored lines (`0103:40-51`) | A second void path |
| Coverage count | Generic: every money document is an `openItems` declaration (§4) | Needs a second population the Books read would have to know about, which means naming |
| Money engines per type | One | Two, until someone deletes one |

B is smaller in week one and wrong after: it keeps two money writers, cannot supply tax evidence, and makes the
coverage count non-generic. B is rejected.

## 3. How each built-in document maps onto the core

Mapping table, counter legs, required declarations and the "what must work first" list: X35 §"Which definitions
move" and §"What must work before either family changes writer". Summary, re-grounded:

| Built-in document | Declared as | Posting at issue (via `open_item_post_plan`) | Tax |
|---|---|---|---|
| Customer invoice + lines + freight/fee charges | receivable debit, net lines | Dr receivable; Cr each line's income role; Cr `tax_payable` per output component | output, catalog code per line and charge |
| Customer payment | receivable credit, one entered amount, issued **and applied to its invoice in one transaction** | Dr `undeposited_funds`; Cr receivable | none |
| Customer credit | receivable credit, **lines** (selected original lines, or one explicit exempt allowance line) | Dr income role; Dr `tax_payable` per evidenced component at the original tax point; Cr receivable | output credit effect |
| Vendor bill + lines + charges | payable debit, net lines | Cr payable; Dr each line's cost role plus its frozen non-recoverable tax; Dr `tax_recoverable` per recoverable component | input, frozen allocation (`0085`) |
| Vendor payment | payable credit, one amount, issued and applied in one transaction | Dr payable; Cr the company's mapped cash (bank) account | none |
| Vendor credit | payable credit, lines, as customer credit mirrored | mirror of the bill legs it reverses | input credit effect |

- **Void** stays the core void: mirror of the stored entry, dated `greatest(today, issue date)`, tax withdrawn,
  closed books refuse. A zero-total invoice (100% discount) must be voidable to free its quantities: X35 extends the
  declared void to "settled at zero with zero live applications".
- **Stock bills.** The payable plan refuses inventory-asset and cost-of-sales counters (`0103:220-222`), and stock
  claims have no issuer yet (`ledger_claimed_origins` is empty, `0103:15-18`). So in v1 a bill line posts to a
  declared **expense** role (periodic method: "Purchases"), never silently relabelled; a company enrolled in stock
  accounting (X22-S1B) cannot issue a stock bill until the bill-claim issuer exists. It stays a visible draft with
  its reason (owner question Q5).
- **Counter sale** = invoice issue plus payment issue-and-apply in one confirmed action; one receipt and one
  entry per writer call. Because the writer refuses two calls per transaction (`0103:36-38`), the combined action
  **issues the invoice and its payment as two transactions behind one confirmation**, or the counter sale stays two
  confirmations. Slice 1 decides by building the batch writer that ADR-0093 §6 (R4) already requires; until it
  exists, the counter sale is two confirmations (owner question Q8).
- **Dates.** The core needs a civil document date (`packages/customization/src/open-item-posting.ts:57-79`). The
  invoice date becomes a civil date; the bill keeps "dated when issued" as the issue day in the company calendar
  (`ledger_business_day`).
- **Numbers.** The issue transition's per-company series (INV, PAY, CM, BILL, VPAY, VCM) through
  `open_item_issued_numbers` (`0076:140-156`); a draft shows no legal number.

## 4. The generic count of issued documents with no journal entry (amendment 5, stop-ruling item 1)

One shared Books read, built once and used by statements, the tax summary and close. It never names Sales,
Purchasing or any first-party entity: **its population is every `openItems` declaration in the company's active
release**, resolved by canonical ID.

**Definition.** For company C, currency K and window [from, to] (by the declaration's `documentDateFieldId`, as a
company civil day):

1. Read the active release's canonical bytes through `ledger_release_projection` (`0079:53-63`): from the
   declarations, every `openItems` entry (entity ID, `states.open|partiallySettled|settled|void`, document date,
   currency and total field IDs, `open-item-schema.ts:71-102`); from the storage-target projection, each entity's
   physical table and columns (as `0102:455-457` does).
2. **Issued records** = rows of that table in C (`legal_entity_id`), not archived, whose state is open, partially
   settled or settled, plus void rows whose issue fell inside the window (so a void after the window does not
   rewrite it; aligns with amendment 8).
3. Each issued record falls into exactly one bucket by its `openItem.issue` disposition (`0083:127-144`):
   **posted** (`entry_id` present); **no disposition at all** (the record is issued but no disposition exists);
   **undeclared** (open item with no posting rule, `0102:505-506`); **books not started**; **zero total** (shown,
   not counted as missing).
4. The answer: "Posted through T" (ADR-0093 §6, the last snapshot at which every issued record had a disposition)
   and **"N issued documents in this period have no journal entry"** = no disposition + undeclared + books not
   started, each count with a drill-down list (number, date, type label, reason).

**Why this is complete.** Every money document in the product is an `openItems` declaration once slice 3 deletes
the settlement engine, and slice 3's structural check pins that no other engine writes money (§6, S3). The deferred
trigger (`0083:312-317`) makes bucket "no disposition at all" impossible on the core path. It is counted anyway, so
an import, a restored archive or a future writer that bypasses the core shows up as a number, not as silence.

**Before slice 3 the count cannot see built-in documents** (they are not declarations). Therefore, as the stop
ruling already says (item 2), no statement or return is mounted for people until slice 3 lands (owner question Q7).
A fixed caveat sentence is not a substitute (stop ruling item 3).

Who builds it: slice 0 below, owned by whichever Books lane lands first after ACCT-STATEMENTS-1 (stop-ruling item 1).
It is a read and does not enter the posting kernel, but it mounts in the Books module, so it is serial with the
statements and tax-summary lanes (design read amendment 16).

## 5. Existing documents and an existing tenant

**Pre-tenant (now, ADR-0066).** There is no production tenant. Each family cutover re-baselines the first-party
release and resets the demo database. **No** old invoice, bill, payment, number or balance row is migrated, and no
journal entry is back-filled. Components are never inferred by splitting a stored percent (X35 §"Landing sequence").
The demo seed replaces the four rate codes (`seed.ts:142-146`) with catalog codes, a registration, the Canadian
chart, component bindings and a books-start date, all through the governed operations.

**A tenant that exists before the cutover** (only if the first tenant goes live before slice 3; recommended against,
Q2). Options:

| | Back-fill journal entries for old documents | Explicit start date (chosen) |
|---|---|---|
| What happens | Post every old document as if issued on the core | The owner sets books start = the cutover date. Documents issued before it stay as they are and never post under their own rules (ADR-0093 §8). Their open balances enter the books once |
| Tax | Impossible honestly: old lines carry a combined percent | Not needed: pre-start tax was already reported however the business reported it |
| Risk | Invented GST/PST split, double counting with any prior books | Opening balance must equal the old open balances, shown to the owner before confirming |

The open balances on the start date need ADR-0093 §8's **opening rule** (Dr receivable, Cr `opening_balance` per
open item, live while the item stays open). That rule is not built, and the manual opening journal cannot post a
receivable or payable line (control roles are refused outside open-item reason codes, `0103:102-107`). So
**a tenant existing before the cutover is a STOP**: it needs its own Critical slice (opening open items, one
migration) chartered before that tenant's cutover. The owner-visible artefact, for example on the company page: "Books start
14 Jan 2027. 37 invoices (CAD 41,220.18) and 12 bills (CAD 9,870.00) were open before that date and enter the books
as opening balances". Shown in review before the confirmation, and listed afterwards.

## 6. Slices

All Critical. Each has at most one migration and its own reader rungs (renumbered at merge). They are serial with
each other and with every lane that enters the posting kernel or the Books module (AGENTS §3). Each ends with a
"Test it yourself". Silent-harm reds are named, one discriminating red per claim (AGENTS §5).

### S0 · ACCT-DOC-COVERAGE · the shared "no journal entry" count (Books read)
- **Owner gets:** on every Books report, "Posted through 10:42 · 3 issued documents this period have no journal
  entry", with the list.
- **Migration (one):** `platform.ledger_posting_coverage(company, currency, from, to)` beside `ledger_report_page`,
  reusing `ledger_report_access` (`M/0106_ledger_report_reads.sql:28`). Population from the release (§4). The
  migration names no first-party entity (PRESS011).
- **Reds:** (a) an issued declared record with no disposition leaves the count at zero (amendment 5's red); (b) drop
  the company predicate: company B's undeclared record counts in A; (c) a record voided after the window drops out of
  the window's count; (d) treat `zeroTotal` as missing. Control (e): the name-law guard on the new migration.
- **Test it yourself:** a Customize invoice type with no posting rule; issue one → the count is 1 with reason
  "No posting rule"; declare the posting rule, issue another → still 1, not 2.

### S1 · ACCT-DOC-RECEIVABLES · invoices, customer payments, customer credits and the counter sale post
- **Owner gets:** issuing an invoice shows the journal entry (receivable, revenue, GST, PST by account) before
  confirming; payments land in undeposited funds; a credit picks its lines; void reverses; the trial balance moves.
- **Changes:** Sales declarations (`openItems`, `documentTaxes`, `openItemPostings`, application types); catalog tax
  codes on orders, lines and charges (the `tax_code` record retires for Sales); order release/reopen guards; reads
  (margin, exposure, statements) re-bound. X35 slice 2 in full.
- **Migration (one):** issue-with-application as one confirmed action (one grant per leg, deferred check extended
  from `0083:312-331` so neither end commits alone, **one** journal entry) and the zero-total void admission. If the
  counter sale needs two entries in one transaction, the R4 batch writer is in this migration too, or the counter
  sale stays two confirmations (Q8).
- **Reds:** the X35 table's sale rows: drop the line discount (235.20 moves); round GST per line (three CAD 0.10
  lines must give GST 0.02, receivable 0.32); resolve PST through the GST binding (1,470 cents must sit on the PST
  account); apply to the first eligible invoice (the second of two equal invoices must be the one paid); drop the
  stored-company predicate in review (B's document is withheld from an A-only principal); restore a legacy route
  (every Sales money action resolves to its core binding or activation refuses). Added here: payment issue commits
  without its application (one end alone must refuse at commit); a replayed payment confirmation creates a second
  entry (must return the first receipt, one entry, one application).
- **Test it yourself:** X35's 235.20 sale → 100.00 payment → 22.40 credit → open 112.80; the trial balance's
  receivable equals the open balance; a further 112.81 payment refuses.

### S2 · ACCT-DOC-PAYABLES · bills, vendor payments and vendor credits post
- **Owner gets:** issuing a bill shows Dr purchases/expense, Dr recoverable GST, Cr payable, with non-recoverable PST
  in the cost; vendor payments come out of the mapped bank account; three-way match unchanged.
- **Changes:** Purchasing declarations; catalog codes on purchase orders; supplier reference uniqueness among live
  issued bills (X13 declared, case-folded); supplier total guard carried (X26); landed cost reads re-bound
  (X35 slice 3).
- **Migration (one):** live-reference enforcement if X13's scope cannot express "live issued only, case-folded";
  otherwise the expense-treatment guard that refuses a stock bill in a stock-enrolled company until claims exist.
  The design read picks which. The slice has exactly one.
- **Reds:** X35 purchase rows (read only goods lines for landed charges: 96.00/24.00 must reproduce); recoverable
  GST posted to cost (1300 must hold 6.00); a bill in a stock-enrolled company issues as expense (must stay a draft
  with its reason); a second live bill with the same supplier reference in another letter case issues; void of a
  bill leaves its input-tax claim live.
- **Test it yourself:** X35's 134.40 bill → pay 50.00 → payable 84.40 in the trial balance; void a separate unpaid
  bill → its entry is mirrored and the recoverable GST balance returns.

### S3 · ACCT-DOC-RETIRE · delete the settlement engine and close the coverage proof
- **Owner gets:** nothing visible; the Books reports may be mounted after this slice (Q7).
- **Changes:** delete `P/settlement-capability-executor.ts`, `P/receivables-capability-executor.ts`,
  `P/payables-capability-executor.ts`, their wiring (`apps/api/src/erp-capabilities.ts:15-16,34-35`), the engine row
  (`test/architecture/engines.manifest.json:80-89`) and their name-law baseline rows; lower the baseline.
- **Migration:** none (X35 slice 4).
- **Reds:** a structural check that every active release operation whose effect writes a stored money total of an
  issued document resolves to the open-item core (put back one legacy registration: activation refuses), and S0's
  count over a fresh shipped release equals zero after the two journeys.

Order: S0 (after ACCT-STATEMENTS-1) → S1 → S2 → S3. S0 may run before or alongside S1's build, but lands first.

## 7. Guarantees, slice by slice, against the kernel note

| Guarantee | Where it already lives | What the built-in documents inherit |
|---|---|---|
| One writer | `ledger_write_entry` (`0103:21`), one call per transaction (`0103:36-38`) | No new writer; no new caller outside `open_item_post` |
| Tax evidence | `0081`, `0085`; issue/v2 matches the assessment (`0102:613-617`) | Catalog codes and components replace the percent |
| Dispositions | `0083:127-144`, deferred check `0083:312-317` | Every issue and void has one; S0 counts the rest |
| Void reversal | mirror `0103:40-51`, date `0102:539` | Same; zero-total void admitted (S1) |
| Company / tenant walls | `0102:433,458-461,481` | Company derived from the stored document, never from input |
| Idempotency | grant once (`0083:140`), entry key (`0083:123-125`), trust receipt | Issue-with-application: one receipt, one entry, one application |
| Period locks | writer `0103:73`, plan `0103:214`, void `0102:540` | Same; the Books close (ACCT-CLOSE-1) applies unchanged |

## 8. What stops (AGENTS §3 STOP list)

1. **A tenant that exists before S3** (§5): one-way door on money. Stop, charter the opening open-items slice.
2. **Rounding change** on new documents (component rounding per document; X35's 0.33 → 0.32): money ruling. The
   owner answers Q3 before S1 builds.
3. **Credit tax treatment** (lines required, no gross guessing): product-visible fork (Q4).
4. **Stock bills before the bill-claim issuer** (Q5): product-visible; a distributor's every bill is a stock bill.
5. **Mounting statements before S3** (Q7). The stop ruling already forbids it; the owner may override.
6. A writer lane that finds a built-in action needing a second `ledger_write_entry` call in one transaction stops
   unless the R4 batch writer is in its slice.
7. Any slice that would make the Books read or its migration name a first-party entity stops. The count must stay
   generic (stop ruling items 1 and 3).

## 9. Before and after, for a business on built-in Sales

| | Before (today) | After S1/S2 |
|---|---|---|
| Tax code on an order line | "GST 5% + BC PST 7%" at 12% | Catalog code GST+PST BC; the review shows GST and PST separately |
| Post / Issue | Post freezes figures and gives INV- number | Issue shows the journal entry and the tax first; a person confirms; the number comes at issue |
| Books | Nothing; trial balance shows manual journals only | Receivable, revenue, GST payable, PST payable move; GL drill-down reaches the invoice |
| Payment | Balance drops | Same, plus Dr undeposited funds / Cr receivable |
| Credit | One amount | Pick the lines (or an exempt allowance); tax reverses at the original tax point |
| Void | State void | Same, plus a mirrored entry dated today or the issue date, whichever is later |
| Closed month | Not applicable | Issue or void dated into a closed month refuses by name |
| Before books start | Not applicable | Issues normally; shows "Not posted: books not started" and counts in S0 |
| Two companies | Separate documents | Separate documents and separate journals |

## 10. Owner questions (with the recommended answer)

- **Q1 Declared documents or a bridge?** Declared documents (§2). No bridge.
- **Q2 Existing documents: back-fill or start date?** No back-fill, ever. Pre-tenant: re-baseline at each cutover.
  The first tenant goes live on a release after S3. If that cannot hold, books start is the explicit owner-visible
  cut-off, with an opening open-items slice chartered first (§5).
- **Q3 Rounding.** Adopt per-component rounding for new documents; never recompute an issued one.
- **Q4 Credits.** A credit must select the original lines, or be an explicit tax-exempt allowance. Never guess a split.
- **Q5 Stock bills.** v1 posts bills to a declared "Purchases" expense role (periodic). A company that enrolled in
  stock accounting keeps stock bills as visible drafts until the bill-claim issuer lands.
- **Q6 Cash accounts.** Customer payments go to undeposited funds; vendor payments come out of one mapped bank
  account per company and currency. A per-method account choice comes later.
- **Q7 Mount the statements before S3?** No. A P&L without bills overstates profit; the count cannot see
  pre-cutover built-in documents.
- **Q8 Counter sale.** Two confirmations until the R4 batch writer lands in S1; then one.
