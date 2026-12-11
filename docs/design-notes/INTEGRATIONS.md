# INTEGRATIONS · One generic connection block, then QuickBooks Online, Shopify, file import/export and webhooks out

Design (cloud lane, 2026-12-11). Base `origin/packet/TRAIN-3` `c3910fd2` (migration top `0140_link_set_open_customer_links.sql`).
No production code. Every migration number below means **top + 1 at landing** (`scripts/renumber-migrations.mjs`), never a
reservation. Design read owed (the block touches secrets, egress, money at rest and the ledger).

**Owner direction (2026-12-11, binding).** Reach NetSuite level for small and mid businesses within about a week.
Building blocks, not features. AI capability first: the AI proposes field mappings; a person confirms.

**Inputs read.** `AGENTS.md`; plan §5.13 cascade (CONNECTED), §10.4 rung 8, 12.2 (Integration, Import/export/jobs,
Event and effect), 12.3, 12.5, 12.10; [ADR-0080](../decisions/ADR-0080-connector-framework.md) (connector framework,
accepted 2026-11-19); [ADR-0093](../decisions/ADR-0093-ledger-and-posting-rules.md) (ledger, "QBO receives journal entries
only"); `ONBOARDING-IMPORT-1.md`; `FILL-FROM-FILE.md` (branch `origin/packet/FILL-FROM-FILE-1-DESIGN`, cited `FFF`);
`AI-EMPLOYEE.md` (branch `origin/packet/AI-EMPLOYEE-DESIGN`, cited `AIE`); `X16-OUTWARD-MESSAGES.md` (branch
`origin/packet/X16-MESSAGES`); `LINKED-STEP.md`; `X4-CONDITION-TRIGGERS.md`; `X42-RUNNER-ON.md`; `X15-CARD-PAYMENTS.md`.

## 1. The problem in plain words

A business moving onto 2rain has its history in QuickBooks Online and sells on Shopify. It wants, in one sitting:
its customers, suppliers, items and chart of accounts brought over; every invoice and bill still open carried with
what is still owed; the books opened at the right balances, **to the cent**; and, if it chooses, QuickBooks kept in
step while it runs both. Every Shopify order should arrive as a sales order and take stock out when it ships. Any
list should go out to Excel and come back in. Another system should hear when a record changes.

None of that may be a one-off feature. It is **one block** — a *connection* — used four ways.

## 2. What exists today (TRAIN-3 `c3910fd2`)

| Fact | Where |
| --- | --- |
| Connector framework **designed and accepted**: definition (operations, inbound endpoints, health), company installation, opaque secret slots resolved at use time, outbound intent tied to `trust_outbox`, stable provider key, leased worker, retry, company dead-letter queue with operator replay, verified inbound inbox dispatched through the Semantic Operation gateway with the inbox identity as idempotency key | `docs/decisions/ADR-0080-connector-framework.md:13-49`, `:88-113` (secrets), `:116-167` (outbound and inbound) |
| ADR-0080 names QuickBooks as a later connector: OAuth grant bound to one company and realm, serialized token refresh, versioned account/tax mappings, backfill and incremental cursors, remote ID reconciliation | ADR-0080 "Later connectors" table (last rows) |
| QBO direction already ruled for the *ongoing* books: QBO receives journal entries only; AR/AP to QBO clearing accounts | ADR-0093 Context, owner answers 2026-11-24/25 |
| **Built connectors are per-connector table families**, not a generic block: Address (`platform.address_installations`, `_history`, `_quota`, `_geocodes`) and the fake hosted card collection (`card_merchants`, `card_collections`, `card_delivery_attempts`, `card_inbox`, `card_reviews`, `card_settlements`) | `db/migrations/0052_address_connectors.sql:3-45`, `0058_address_connector_authority.sql:250-270` (`address_claim`, SKIP LOCKED, 30 s lease); `0117_hosted_card_collection.sql:39-112`, `:374-394` (`card_claim`) |
| **No secret store in the database.** Connector keys are a demo-only owner-readable file (`NORTH_STAR_CONNECTOR_KEY_FILE`: absolute, outside checkout, mode 0600, ≤ 64 KB, scoped entry, no env fallback). Model keys: env or `NORTH_STAR_AGENT_KEY_FILE`; `ModelKey` prints `[model key]` | `packages/postgres-provider/src/address-provider.ts:132-180`; `packages/operations-agent/src/keys.ts` |
| Classified `SECRET`/`SENSITIVE` values are stored `REDACTED` in audit evidence and the database refuses an exposed value | `packages/platform-runtime/src/trust/contracts.ts:239-262`, `:462-476`; `db/migrations/0006_trust_substrate.sql:6-26` |
| **No code rule keeps secrets out of model context** beyond ADR-0080:109-113 (prose) | — |
| Outbound calls in product code: Google Places/Geocoding (`redirect:'error'`, `AbortSignal.timeout`, 32 KB cap, demo-only, CI always fake), the model APIs, the identity origin, ClamAV socket. **No general egress allow-list, no transport module, no webhook code** | `address-provider.ts:183-190`, `:225`, `:264`, `:370-378`; `operations-agent/src/openai-model.ts:127`; `anthropic-model.ts:67-71` |
| Workflow sandbox forbids `fetch`/`WebSocket`; PDF worker asserts no network | `workflow-compile.ts:15-40`; `document-pdf-worker.ts:31-42` |
| One shared 1 s poll loop for host workers; the runner is **off outside the local demo** | `packages/postgres-provider/src/worker-scheduler.ts:6-34`; `X42-RUNNER-ON.md:26-35` |
| Every governed write commits a change document, a domain event and a `trust_outbox` row (unique `deduplication_key`, **no dispatch state**; consumers track consumption in their own table) | `0006_trust_substrate.sql:166`, `:275`, `:348-372`; consumption pattern `0038_workflow_review_fixes.sql:26-38` |
| Record event types: created, transitioned, engine fact, scheduled field, condition true. **No "updated" event type**; an edit is visible only as a change document | `packages/canonical-model/src/workflows.ts:8-42`; `module-runtime-interpreter.ts:14037` (`eventTypeFor`) |
| Idempotency: operation receipts keyed by `idempotency_key`; **no external-id / source-ref column anywhere** | `0009` receipts; grep |
| **Record import S1 built** (scalar Create only, CSV only, 1 MiB / 200 rows / 64 cols, all-or-nothing, rehearsal then human-confirmed commit, receipt unique on declaration + file sha256 + mapping hash + row range) | `0107_record_import_jobs.sql:3-62`; `record-import-csv.ts:12-17`; `record-import-mapping.ts:28` (`suggestImportMapping`, exact id or unique label, no AI), `:39` (`bindImportColumns`), `:89-101` (exact decimals), `:202` (`importResultDigest`); `record-import-jobs.ts:93` |
| Import needs a declared `surface.recordImport` Task; **no first-party module or Customize patch declares one**; Customize `addRecordType` does not derive one | `packages/canonical-model/src/record-import.ts:75`, `:110-132`; `packages/customization/src/patch.ts:228` |
| Writes of any record type, Customize included, go through `SemanticOperationGateway.invoke` on the `IMPORT` channel inside `withRecordWriterChildRequest`; capability operations (ledger, open items, inventory) are **refused on IMPORT** unless the executor sets `joinsRecordWriterContext` — none does | `packages/runtime/src/semantic-operation-gateway.ts:112-113`, `:664-668`, `:1492`; `record-writer-transaction.ts:108`, `:274`, `:283` |
| Ledger: chart and books exist (ACCOUNTING-1 1a-ii); manual journal via `ledger_apply_document_post`; **opening entries refused** `ledger.openingNotYet` | `ledger-capability-executor.ts:44`, `:140-146`; `0102_ledger_cost_objects.sql:312` |
| Receivables (`customer_invoice`) and payables (`vendor_bill`, "balance per bill, no ledger and no provider"); open-item role for any record type | `packages/domain/src/sales/definition.ts:12`, `:97`; `purchasing/definition.ts:34-41`, `:166`; `packages/canonical-model/src/open-item.ts` |
| ONBOARDING-IMPORT S2-S5 (update by key, opening stock with value, open invoices and bills as residuals, opening entry with reconciliation) **designed, not built**; its silent-harm table is the right one and is reused in §6 | `ONBOARDING-IMPORT-1.md:154-193` |
| Sales: `sales_order`, lines, reservation, `shipment` (`shipment_post` → `InventoryPostingService.postShipment`); counter-sale path runs update → release → reserve and ship → invoice; `shipment.external_reference` text(120) is the only external reference | `sales/definition.ts:36-48`, `:117-124`, `:793`, `:1143`; `fulfillment-capability-executor.ts:50`, `:255-265`; `inventory-posting-service.ts:1286`; `sales/workspace.ts:365-460` |
| Matching keys: item SKU unique case-insensitive per tenant/environment; item aliases (alternate SKU, barcode, supplier code, merged SKU) unique; `party_number` unique | `catalog/definition.ts:296-305`, `:385-403`; `party/definition.ts:203-211` |
| CSV export for declared lists (refuses over limit, typically 5 000) and grouped reports; **no XLSX anywhere** | `apps/web/src/surface-runtime.ts:2000-2075`; `list-declaration.ts:1060`; `packages/runtime/src/declared-report.ts:184` |
| AI drafter picks from listed IDs only (selection schemas) and code converts the choice; drafter sees catalog targets, not record values | `packages/customization/src/ai-draft-kinds.ts:76`; `ai-draft.ts:715`, `:1152`; `targets.ts:131` |
| FILL-FROM-FILE: one `file-read` core, a tool-free `ModelAdapter.read()` with a server-built enum schema, `FileTable` CSV/XLSX parser worker (exact numbers copied by cell reference), fillable set = rendered ∩ writable − assigned/derived; **planned, not built** | `FFF` §3 `:103-109`, §4 `:137-148`, §6 `:181-203`, §8 `:231-248`; slices s1a-s6 `:304-317` |

**Reading.** The framework is ruled; the generic tables are not built. Each connector so far grew its own table
family. This design builds ADR-0080's tables **once**, generically, and moves nothing that already works (Address
and card stay on their tables; a later packet may fold them in).

## 3. The block — a *connection*

A connection is one company's installation of one registered connector definition. Four things hang off it.

```
connector definition (host code, versioned)      company connection (data)
  operations  ────────────────►  credentials   (secret slots, envelope-encrypted, never readable by runtime)
  inbound endpoints               mappings      (versioned, confirmed by a person; AI proposes)
  health                          links         (external id ⇄ record id: the "nothing twice" table)
  allowed hosts                   items         (every unit of inbound or outbound work: the visible error queue)
                                  runs          (an import or sync pass, with its reconciliation)
```

**3.1 Definition (host code, closed).** `ConnectorDefinition` per ADR-0080 plus three things it lacks:
`allowedHosts` (exact names or one declared pattern such as `{shop}.myshopify.com`, validated against
`^[a-z0-9][a-z0-9-]{0,59}$`), `objects` (the external object kinds it reads or writes, each with a JSON schema, a
stable id path and a revision path — QBO `Id` + `SyncToken`, Shopify `id` + `updated_at`), and `auth`
(`oauth2-code` | `api-key` | `none`, with token endpoint and refresh rule). The four first connectors: `csv-file`
(no network), `quickbooks-online`, `shopify`, `webhook-out`. A fake adapter with the **same definition** exists for
each and is the only one CI binds.

**3.2 Credentials.** Secret slots per ADR-0080, stored as **envelope-encrypted rows** in a schema no runtime role can
read (owner decision D1). Plaintext exists only inside one host function, `SecretResolver.use(slot, purpose, fn)`,
in the connector worker process, for the length of one call. The resolved value is a `SecretValue` class that prints
`[secret]` for `toString`/`toJSON`/inspect (the `ModelKey` pattern). OAuth refresh is serialized per connection by an
advisory lock and rotates the slot version atomically (ADR-0080:93-95).

**3.3 Mapping.** A mapping revision says, for one external object kind and one target record type (first-party or
Customize — any type with a create operation the confirming person may run), which source path fills which target
field, through a **closed converter set**: `text`, `decimal` (exact string → minor units, never float),
`integer`, `date` (with declared source format / XLSX epoch), `datetime`, `boolean`, `choice` (source value →
choice id table), `link` (source value → record by a declared key: SKU, alias, party number, email, or this
connection's link table), `constant`, `skip`. No expressions. Anything beyond is a workflow body (plan §10.4 rung 8;
owner decision D2). The target set is computed by the **same function** FILL uses for a form — writable, not
assigned, not derived, not server-written, not create-only on update (`FFF` §3) — so a mapping can never reach a
field a person could not type into.

*AI proposes, a person confirms.* Order: (1) deterministic `suggestImportMapping` (exact id, unique label);
(2) for every unmatched source column, one tool-free structured call whose schema is a **selection** over the
listed target field ids plus `skip` (the `DRAFTER_SELECTION_SCHEMAS` shape) with a converter choice and a one-line
reason; (3) code checks type compatibility and drops anything outside the set; (4) the person sees every row with
its reason and a confidence, changes any, and presses **Confirm mapping**. Only a confirmed revision runs. The model
sees source column names, detected types and up to three sample values per column (owner decision D4); it never sees
credentials, tokens, connection ids, or any column the secret-shape classifier flags (§5 I3).

Each confirmed revision records the release root and the target field ids it used. A run on a later release where
any of those fields is retired, retyped or no longer writable **holds** with "mapping needs a look" rather than
writing a guess.

**3.4 Links (the "nothing twice" table).** `(connection, object kind, external id) ⇄ (entity, record)`, unique in both
directions, plus the last applied external revision and source digest. Every inbound write's idempotency key is
`sha256(connection ‖ kind ‖ external id ‖ external revision ‖ mapping revision)`. Same id and revision → the existing
receipt; same id, new revision → an update (only when the connection syncs that kind) or a held conflict; an
external id never creates a second record. The record page shows "From QuickBooks · 58" / "From Shopify · #1001"
from this table, so no first-party module gains an external-reference field.

**3.5 Items and the error queue.** Every unit of work — one QBO customer, one Shopify order, one webhook delivery,
one file row batch — is an item with a state: `pending → running → done | skipped | held | failed`. Attempts are
append-only. `held` means a person must act (unknown SKU, stale mapping, money mismatch, changed body under the same
event id, ambiguous outbound outcome). `failed` means retries are exhausted. **Needs attention** is one company-scoped
list over every connection: reason in plain words, the source values (classified fields masked), and four actions —
**Fix values** (edit the mapped values for this item only, recorded as an override), **Fix mapping** (new revision),
**Link to existing** (choose the record; writes the link), **Replay** (same idempotency key, same checks), **Skip**
(reason required). Nothing is deleted; every action is audited with its actor.

**3.6 Runs and reconciliation.** An import or sync pass is a run with a cursor, counts by state, and — for anything
with money — a reconciliation: per currency and per kind, the **source total** (read from the provider's own
report, not summed from what we fetched) against the **imported total** (read back through our own ledger and
open-item reads). A run with money is `complete` only when every pair is equal to the minor unit; otherwise it is
`held` with the difference and the items that explain it.

**3.7 The egress path (the smallest safe one).** One module, `packages/postgres-provider/src/connector-transport.ts`,
is the only connector code allowed to call `fetch` (architecture test listing today's sites: address provider, model
adapters, identity origin). It takes a definition, an operation id and a request; it builds the URL from the
definition's `allowedHosts` and fixed paths (no caller URL), HTTPS only, `redirect:'error'`, `AbortSignal.timeout`
from the operation's deadline, request and response byte caps, and returns `{status, headers(allow-listed), body}`.
Errors carry codes and correlation ids only. In CI (and whenever `NORTH_STAR_CONNECTOR_DEMO` is unset) the composition
root binds `RecordedTransport`, which answers only from fixtures and throws on anything else.

`webhook-out` is the one connector whose destination a person supplies. Its transport additionally: requires
`https:` and port 443; resolves DNS itself and refuses loopback, private, link-local, CGNAT, multicast, metadata
(169.254.169.254, fd00:ec2::254) and IPv4-mapped forms of those; connects to the resolved address it checked (no
second lookup); no redirects; 10 s deadline; 64 KB response read and discarded.

**3.8 Inbound endpoints.** One route, `POST /hooks/<connection>/<endpoint>`, per ADR-0080:151-167: verify the
provider signature over the raw bytes (Shopify `X-Shopify-Hmac-Sha256`, constant-time compare, overlap window for a
rotated secret), store an inbox entry unique on `(connection, endpoint, provider event id)` with body digest and key
version, acknowledge only after the insert commits, then an item. Identical duplicate → same acknowledgement; same
event id with a different digest → `held` (quarantined). The body never chooses tenant, company, principal or operation.

**3.9 Who acts.** Each connection has a service principal whose grants are exactly the mapped operations (ADR-0080
"A service principal receives only its mapped queries and operations"). Writes go through
`SemanticOperationGateway.invoke` on the `IMPORT` channel, so every validation, uniqueness rule and audit row a
person's save gets, an imported row gets. A capability operation (open item issue, ledger post, shipment) joins only
when its executor sets `joinsRecordWriterContext` — INT-7 and INT-9b set it for exactly the executors they need.

## 4. The four first uses

**4.1 Generic CSV/Excel import and export, every record type.** Derive the `recordImport` declaration for every
record type with an active create, list and get — first-party and Customize alike — at compile (one surface rung).
Files go through FILL's `FileTable` (CSV and XLSX, one parser module, `FFF` A20); a mapping is the §3.3 block with
the `csv-file` connector, so the AI proposes and a person confirms exactly as for QuickBooks. Over 200 rows the file
becomes consecutive jobs of 200 under one run, each all-or-nothing, each its own receipt (the existing unique
source index stays the duplicate guard); a held job does not stop the others, and **Replay** re-runs only it.
Update by key is ONBOARDING-IMPORT S2 (built inside INT-4 if not yet built). Export: every list gets **Export → CSV
| Excel**, all readable fields, the same 5 000 bound and refusal; Excel written by the same dependency the parser uses
(owner decision D13).

**4.2 QuickBooks Online history import.** Cutover date chosen by the person (default: the last day of the previous
month). Order, each a run with its own reconciliation:

1. Chart of accounts → ledger accounts (map QBO `AccountType`/`AccountSubType` to our account roles; the AI proposes,
   the accountant confirms; one QBO account per ledger account; inactive accounts imported archived).
2. Customers → parties with the customer role; vendors → parties with the supplier role (match existing by
   `party_number`, then exact email, else create; a fuzzy name match is only ever a suggestion in Needs attention).
3. Items → catalog items (SKU = QBO `Sku`, else `Name`; services and non-inventory as their item kinds; QBO
   quantity on hand is shown, imported as opening stock only by INT-11).
4. Opening trial balance at the cutover date (QBO `TrialBalance` report) → **one opening journal entry** per
   currency, every account except AR and AP control accounts, balanced against an *opening balance clearing* account.
5. Open invoices and open bills at the cutover (`Balance > 0`) → `customer_invoice` / `vendor_bill` carrying the
   **residual** as one line, original number, date and due date kept as evidence (ONBOARDING-IMPORT Q3), posted
   Dr AR / Cr clearing (or Dr clearing / Cr AP) on the cutover date — never to revenue or expense.
6. Reconcile: per currency, AR open total = QBO `AgedReceivables` total; AP = `AgedPayables`; every account in our
   trial balance = QBO's; **the clearing account nets to exactly zero**. Any difference holds the run.

Paid and closed history stays in QuickBooks (owner decision D5). *Keep syncing* (owner decision D6): masters
(customers, suppliers, items, accounts) keep flowing QBO → 2rain on a schedule through QBO's change-data-capture
cursor until the person presses **Stop QuickBooks sync — 2rain is the system of record**; edits on both sides of
the same record hold as a conflict. Transactions never sync two ways. After cutover the ongoing direction is
ADR-0093's journal entries 2rain → QBO, a later packet on this same block.

**4.3 Shopify orders in.** Install by OAuth (the merchant approves read orders, read products, read customers,
read fulfillments). Webhooks `orders/create`, `orders/updated`, `orders/cancelled`, `fulfillments/create`,
plus a cursor pull (`updated_at_min`) every 15 minutes to catch missed deliveries. An order becomes a
`sales_order` (released, reserved) with Shopify's line prices, discounts and stated tax carried as given; lines
match items by SKU, then alias; customer by email, else a new party (owner decision D8). Stock leaves on
`fulfillments/create` through `shipment_post` with `shipment.external_reference` = the Shopify fulfillment id
(owner decision D7); a cancellation before shipment cancels and unreserves; after shipment it holds for a person
(returns are their own flow). Unknown SKU, unknown location, stated tax differing from our tax code by more than
one minor unit, or a currency the company does not keep → `held`, with **Choose item / Create item** in Needs attention.

**4.4 Webhooks out on record events.** A subscription = (company, record type or `*`, events ⊂ {created, updated,
state changed, archived}, https URL, signing secret slot, owner principal). The dispatcher consumes `trust_outbox`
with its own consumption table (the `workflow_event_sources` pattern) and reads change documents for *updated*
(no new event type needed). Payload: event id (= the outbox id, the receiver's idempotency key), type, record type,
record id, revision, company, time, and the record's fields **as the subscription's owner may read them** (a
Semantic Query get, classified SECRET/SENSITIVE omitted). Headers: `X-2rain-Signature: t=<unix>,v1=<hmac-sha256>`
over `t.body`, `X-2rain-Event-Id`. Retries 1 m, 5 m, 30 m, 2 h, 6 h, 12 h, then `failed` in Needs attention with
Replay. **Send test** sends a synthetic event. At most 20 subscriptions per company; a subscription failing for
three days pauses itself and says so.

## 5. Invariants (each has a control in §7)

- **I1 Nothing imported twice.** An external (connection, kind, id) maps to at most one record; a file row range
  under one mapping commits at most once; an inbound event id produces at most one business change; a replay uses the
  original idempotency key. Enforced by unique indexes (links both ways, inbox, items, import receipts) and operation
  receipts, not by application checks alone.
- **I2 Money imported equals source totals.** Per currency: opening entry accounts = QBO trial balance at cutover;
  open AR = QBO aged receivables; open AP = QBO aged payables; clearing nets to zero; a Shopify order's total =
  Shopify `total_price`. Amounts are exact decimal strings → minor units (never `Number`); a value with more decimals
  than the currency keeps is refused, never rounded. A run with any inequality is not `complete`.
- **I3 Secrets never in logs or AI context.** Plaintext exists only inside `SecretResolver.use`; never in a table a
  runtime role reads, an outbox payload, an item, an attempt, an error message, a browser response, a fixture, or a
  model request. Before any model call, the mapping proposer strips columns whose name matches
  `/(token|secret|password|passwd|api[_-]?key|authorization|signature|card|iban|ssn|sin)/i` or whose values look like
  a credential (≥ 24 chars of base64/hex alphabet, JWT shape, PAN Luhn-valid 13-19 digits). A canary secret injected in
  tests must not appear in any captured log line, error, item, outbox row or model request body.
- **I4 Company and tenant scope.** Every connection row, link, item and inbox entry is keyed by tenant, environment
  and company with forced RLS; every function takes scope from the trusted context; a connection never writes into
  another company.
- **I5 A person confirmed it.** No mapping runs unconfirmed; no import commits money without the rehearsal being
  shown and accepted; AI output is a proposal row, never a write.
- **I6 Egress is closed.** Provider connectors reach only their definition's hosts; webhook-out reaches only public
  addresses; CI reaches nothing.

## 6. Data model and migrations

All tables `platform.*`, keyed `(tenant_id, environment_id, company_id, …)`, `FORCE ROW LEVEL SECURITY`, no runtime
table grant, writes through SECURITY DEFINER functions (the 0058 / 0117 pattern), append-only tables under the
immutable-statement trigger. **One migration in INT-1** creates all of them so INT-2, INT-3, INT-5 and INT-10 can run
in parallel without sharing the migration chain again.

| Table | Key columns | Notes |
| --- | --- | --- |
| `connections` | `connection_id`, `connector_id`, `contract_version`, `account_ref` (realm id / shop domain), `status` (`draft`,`active`,`paused`,`revoked`), `service_principal`, `enabled_by` (staff decision proof) | unique `(company, connector_id, account_ref)`; `connections_history` append-only |
| `connection_secret_slots` (schema `north_star_secrets`) | `connection_id`, `slot`, `version`, `kek_id`, `nonce`, `ciphertext`, `aad` | AES-256-GCM, AAD = tenant‖env‖company‖connection‖slot‖version; readable only by `north_star_connector_worker` through `secret_slot_read(…)`; rotation inserts a version, revocation sets `retired_at` |
| `connection_mappings` | `mapping_id`, `revision`, `object_kind`, `target_entity_id`, `rules jsonb` (closed converter union, schema-versioned), `release_root`, `target_field_ids`, `proposed_by` (`rule`/`ai`/`person` per row), `confirmed_by`, `confirmed_at` | immutable revisions; only one confirmed head per `(connection, kind, target)` |
| `connection_links` | `object_kind`, `external_id`, `entity_id`, `record_id`, `external_revision`, `source_digest`, `mapping_revision` | unique `(connection, kind, external_id)` and unique `(connection, entity_id, record_id)` |
| `connection_runs` | `run_id`, `purpose` (`import`,`sync`,`file`), `cursor jsonb`, `cutover_date`, `status`, counts | |
| `connection_items` | `item_id`, `run_id?`, `direction`, `object_kind`, `external_id?`, `idempotency_key`, `state`, `reason_code`, `source_ref` (inbox id / artifact + row range / outbox id), `override jsonb?`, `lease_until`, `generation`, `next_attempt_at` | unique `(connection, idempotency_key)`; claim `FOR UPDATE SKIP LOCKED` |
| `connection_attempts` | `item_id`, `generation`, `started_at`, `adapter_digest`, `outcome`, `code`, `receipt_ref` | append-only; no payloads, no secrets |
| `connection_inbox` | `inbox_id`, `endpoint`, `provider_event_id`, `body_digest`, `key_version`, `body` (bounded, classified) | unique `(connection, endpoint, provider_event_id)` |
| `connection_reconciliations` | `run_id`, `currency`, `kind`, `source_total_minor`, `imported_total_minor`, `source_ref` | append-only; run `complete` requires all equal |
| `connection_item_actions` | `item_id`, `action` (`fix_values`,`link`,`replay`,`skip`), `actor`, `reason` | append-only audit of Needs attention |
| `webhook_subscriptions` | `subscription_id`, `entity_id?`, `events text[]`, `url`, `secret_slot`, `owner_principal`, `status` | ≤ 20 active per company (trigger) |
| `webhook_event_sources` | `outbox_id`, `subscription_id`, `resolved` | consumption marker (0038 pattern) |

Later migrations: **INT-7** (opening entry contract: lift `ledger.openingNotYet` only for an entry bound to a
`connection_runs` row or an ONBOARDING import cutover, balanced against the declared clearing account, once per
company and currency); **INT-11** if opening stock is taken. Pre-tenant mode (ADR-0066): any refused storage
transition is a re-baseline.

## 7. Refusals (by code, each with a test)

`connector.hostNotAllowed` (URL outside `allowedHosts`) · `connector.redirectRefused` · `webhook.addressNotPublic`
(private, loopback, link-local, metadata, non-443, non-https) · `connector.realProviderOutsideDemo` (until SIGNIN-1
slice 2b, ADR-0080 "Who can connect a company") · `mapping.unconfirmed` · `mapping.targetNotWritable` (derived,
assigned, server-written, create-only on update, not permitted to the confirming person) · `mapping.stale` (release
changed a used field) · `mapping.expressionRefused` (anything outside the converter union) · `import.amountScale`
(more decimals than the currency) · `import.currencyConversion` (currencies stay separate, ADR-0093) ·
`import.closedHistory` (paid/closed QBO transactions) · `import.closedPeriod` (cutover inside a closed ledger or
inventory period) · `link.duplicateExternal` · `inbox.bodyChanged` (held) · `inbox.signatureInvalid` (401, nothing
stored beyond a counter) · `sync.twoWayRefused` (a transaction kind or a master edited on both sides → held) ·
`shopify.unknownSku` / `shopify.taxDiffers` / `shopify.cancelAfterShipment` (held) · `source.deleted` (an external
delete never deletes here; it holds with "archive?").

## 8. How tests prove it without live third-party accounts

- **Recorded fixtures.** `test/fixtures/connectors/<connector>/<scenario>/` holds request-digest → response pairs
  captured once from a *synthetic* QBO sandbox company and a Shopify development store, then scrubbed by
  `scripts/scrub-connector-fixture.mjs` (drops `Authorization`, cookies, tokens, real emails; asserts no
  value matches the I3 classifier). Hand-edited variants cover the edges: a paginated CDC, a refresh-token rotation,
  a 429 with `Retry-After`, a 5xx then success, an invoice altered by 0.01 (I2), a duplicate and a reordered webhook,
  a body changed under one event id, an unknown SKU, a deleted customer. `RecordedTransport` fails the test on any
  request not in the fixture (strict), so a fixture is also a contract test of what we send.
- **Fake providers** for flows that need state: a fake QBO OAuth server (code → tokens → refresh with rotation) and a
  fake Shopify that signs webhooks with a test secret; both in-process, network-free.
- **Network-free CI.** The architecture test lists every `fetch(` site; CI composition binds only recorded or fake
  transports; a test proves a real host is unreachable through the CI transport.
- **End-to-end proof per use** (PostgreSQL suite): import the QBO fixture company twice → identical counts and
  receipts; reconciliation rows equal; clearing zero; a Shopify order delivered three times, then fulfilled → one
  order, one shipment, stock down once; a 450-row XLSX → three jobs, one held row fixed and replayed, 450 records;
  a webhook subscription receives one signed delivery per event, replays after a 500 with the same event id.
- **Expected-red controls** (silent-harm claims only; `test/evidence/INT-<n>.expected-red.json`):

| Remove one protection | Must turn red |
| --- | --- |
| Unique `(connection, kind, external_id)` on links | Second import of the QBO fixture: party count must equal the first run's |
| Source revision in the idempotency key / inbox dedupe | Shopify `orders/create` delivered twice, then fulfilled: exactly one order and one shipment, stock reduced once |
| The reconciliation gate on `complete` | Fixture with one invoice altered by 0.01: run must be `held` with difference 1 minor unit |
| Exact decimal parse (swap to `Number`) | Opening line 90071992547409.93 CAD persists 9007199254740993 minor units |
| Clearing-zero check | Fixture whose trial balance omits one account: run `held`, clearing ≠ 0 shown |
| Secret redaction in `SecretValue` / error mapping / proposer strip | Canary secret absent from captured logs, errors, items, attempts, outbox rows and the recorded model request body |
| `allowedHosts` check in transport | Request built for a non-listed host is refused before I/O |
| Webhook-out address guard | Subscriptions to `127.0.0.1`, `10.0.0.5`, `169.254.169.254`, `[::ffff:127.0.0.1]`, and a name resolving to private: all refused, zero connections opened |
| Inbound HMAC verification | Forged `orders/create` (wrong secret) creates zero orders and zero inbox rows |
| Company scope on connection functions | Company A's connection cannot read, claim or write any company B item, link or record |
| Mapping confirmation gate | An AI-proposed, unconfirmed revision runs zero writes |
| Mapping staleness fence | Retire a mapped field after confirmation: run holds, zero writes |

## 9. Owner decisions (each with a Recommended choice)

- **D1 Where secrets live.** (a) envelope-encrypted rows in a no-grant schema, key-encryption key from an owner-readable
  file (`NORTH_STAR_SECRET_KEK_FILE`, same checks as today's connector key file), decrypted only in the connector
  worker; a cloud KMS later behind the same `SecretResolver`; (b) keep the per-file demo store (no real customer can
  connect); (c) cloud KMS/vault now. **Recommended: (a).** Fast, one interface, upgradeable; ADR-0080's "outside the
  demo no vault is bound" is amended by INT-1's ADR note.
- **D2 Mapping form vs plan §10.4 rung 8** ("per-tenant mapping as a workflow body rather than a mapping language").
  (a) the closed converter table of §3.3 as data, anything more a workflow body; (b) every mapping a workflow body.
  **Recommended: (a)** — a lookup table is not a language; it is what lets the AI propose and a non-developer confirm.
  This is a plan-text tension and is named, not improvised.
- **D3 Where mappings live.** (a) connection-scoped tenant data, versioned, confirmed, fenced to the release root;
  (b) a Customize patch through the release lineage. **Recommended: (a)** — no rungs, no activation for a column change.
- **D4 What the AI sees for mapping.** (a) column names, types and up to 3 sample values per column, credential-shaped
  columns stripped; (b) names and types only. **Recommended: (a)** — samples double the accuracy on cryptic QBO/CSV
  headers; an owner setting can switch to (b).
- **D5 How much QBO history.** (a) masters, chart, opening balances at a cutover, open invoices and bills as residuals;
  (b) also every closed transaction as documents. **Recommended: (a)**; closed history stays readable in QBO and
  can be attached later as a read-only report export.
- **D6 Keep syncing.** (a) masters QBO → 2rain until the person stops it; transactions never two-way; ongoing books
  2rain → QBO as journal entries (ADR-0093) later; (b) full two-way sync. **Recommended: (a)**.
- **D7 When a Shopify order takes stock.** (a) at the Shopify fulfillment event; (b) at import (counter-sale style),
  as a per-connection switch for same-day shippers. **Recommended: (a) default, (b) available**.
- **D8 Shopify customers.** (a) match by email, else create a party; (b) one "Shopify customers" party.
  **Recommended: (a)**.
- **D9 Shopify prices and tax.** (a) carry Shopify's prices, discounts and stated tax as given, hold if our tax code
  disagrees by more than one minor unit; (b) re-price and re-tax here. **Recommended: (a)**.
- **D10 Webhook payload.** (a) full record as the subscription owner may read it; (b) ids only (receivers call back —
  we have no public API yet). **Recommended: (a)**.
- **D11 Real provider calls.** (a) everything built and proven on fixtures now; real QBO/Shopify enabled in the
  labelled demo now and for tenants when SIGNIN-1 slice 2b lands (ADR-0080); (b) open real calls to tenants now.
  **Recommended: (a)**.
- **D12 Developer apps.** 2rain needs an Intuit developer app and a Shopify app (client id and secret, owned by the
  owner, stored as host secret slots). **Recommended: create both now** so INT-5 can record fixtures; no lane can.
- **D13 Excel library.** **Recommended: the one FILL s2a chooses, behind its single-parser module**, also used to write
  XLSX; no second spreadsheet dependency.

## 10. Build packets (each about one day for one Opus lane)

| Packet | Delivers | Size | Tier | Migration | Depends on |
| --- | --- | --- | --- | --- | --- |
| **INT-1** Connection core | §6 migration (all tables, RLS, definer functions, claim), `SecretResolver` + KEK loader + `SecretValue`, `connector-transport.ts` + `RecordedTransport` + fetch-site architecture test, fake/recorded harness, ADR-0080 amendment note (D1, D2, D3) | L | Critical | yes | — |
| **INT-2** Worker and Needs attention | generic leased worker on `superviseWorkerPolls`, backoff, held/failed, the Needs attention list with Fix values / Link / Replay / Skip, audit | M | Critical (functions) | no | INT-1 |
| **INT-3** Mapping block and AI proposer | converter union, target set (shared with FILL), deterministic then AI proposal (selection schema, tool-free), confirm screen, staleness fence, I3 strip | M | Light (Critical only if INT-1's functions change) | no | INT-1 |
| **INT-5** OAuth and QBO read adapter | OAuth connect/callback (state bound to session and company), serialized refresh, QBO query/CDC/report reads, recorded QBO fixtures | M | Critical (secrets) | no | INT-1 (and D12 for recording) |
| **INT-10** Webhooks out | subscriptions screen, dispatcher on `trust_outbox` + change documents, SSRF-safe destination guard, signing, retry, Send test | M | Critical (egress) | no | INT-1, INT-2 |
| **INT-4** Every type: file import/export | derived import declaration for every record type (one surface rung), XLSX via `FileTable`, >200-row runs, update by key, Export CSV/Excel | M | Light | no | INT-3, FILL s2a |
| **INT-6** QBO masters | chart, customers, suppliers, items through mappings and links; dry run, confirm, rerun-identical | M | Light | no | INT-2, INT-3, INT-5 |
| **INT-9a** Inbound endpoint and Shopify orders | `/hooks` route, HMAC, inbox, Shopify OAuth install, order → released and reserved sales order, unknown-SKU hold, 15-min cursor pull | M | Critical (inbound) | no | INT-2, INT-3, INT-5 |
| **INT-7** QBO opening balances and open AR/AP | opening-entry contract (lift `openingNotYet` only for a bound cutover), residual invoices/bills against clearing, `joinsRecordWriterContext` on ledger and open-item executors, reconciliation and clearing-zero | L | Critical (ledger, money) | yes | INT-6 |
| **INT-9b** Shopify stock out | fulfillment → `shipment_post` (joins writer context), cancel/unreserve, cancel-after-ship hold, D7 switch | S | Critical (inventory posting entry, no kernel change) | no | INT-9a |
| **INT-8** QBO keep syncing | scheduled CDC pull for masters, conflict holds, Stop sync | S | Light | no | INT-6 |
| **INT-11** (optional) QBO opening stock | QBO quantity on hand → opening stock with value (ONBOARDING S3 contract) | M | Critical (inventory kernel) | yes | INT-6; ONBOARDING S3 |

**Parallelism (by dependency, AGENTS §3).**
Day 1: INT-1 alone. Day 2: INT-2 ∥ INT-3 ∥ INT-5. Day 3: INT-6 ∥ INT-9a ∥ INT-10 ∥ INT-4 (if FILL s2a has landed).
Day 4: INT-7 ∥ INT-9b ∥ INT-8. Day 5: INT-11 if wanted, the design read's fixes, the trunk read (the Critical diff
passes 400 lines after INT-1). INT-7 enters the ledger posting path and runs one after any other ledger packet;
INT-9b and INT-11 enter the inventory kernel and run one after the other. No two packets share a migration except
by renumbering.

**Test it yourself (after INT-6, INT-7, INT-9b).** Local demo, Manager: Company settings → Connections → QuickBooks
(fake) → Connect → Import history, cutover 2026-11-30. The AI's mapping shows with reasons; confirm. Expect the
reconciliation panel all green, AR 200.00 and AP 70.00 matching the fixture, clearing 0.00. Import again: nothing new.
Connections → Shopify (fake) → send the fixture order twice, then its fulfillment: one sales order, one shipment,
stock down by the ordered quantity once.
