# X5-DOCGEN · one record raises another, and its lines join the customer's open invoice

Design only, no product code. Cloud lane, 2026-12-06, from `origin/main` `54d9b5eb5` (audit #196 merged).
Packet record: `docs/execution/packets/X5-DOCGEN-DESIGN.md`. Read: `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md`
(row S36, build item 7), `test/unit/rental-customize-discovery.test.ts:298-300` (the S36 probe),
`docs/design-notes/BILLING-SUPPLY-SEAM.md` (X1, on main), `docs/design-notes/BILLING-1-s3b.md`,
`docs/design-notes/BILLING-BINDINGS.md` on `origin/packet/BILLING-BINDINGS-DESIGN` `4397173cb` (the `bindRatePlan`
member), the earlier core note `docs/design-notes/X5-DOCUMENT-GENERATION.md` on `origin/notes/DESIGN-CORE-WAVE-1`
`02e1a4fb8` (never merged), and the code it feeds: `packages/postgres-provider/src/open-item-capability-executor.ts`
(the supply API, `writeSuppliedDraft` :2043, `recordSuppliedLines` :2160, the issue fence `#suppliedFence` :1386,
void release :1700), `billing-generate.ts` (draft reuse :513-575), `canonical-model/src/billing-charge-set.ts`
(`reusableDraft` :352), `db/migrations/0082_open_item_supplied_lines.sql` (supplier grammar :21, draft-only key :40),
`module-runtime-interpreter.ts` (`insertRecord` :5603) and `docs/architecture/posting-kernel-guarantees.md`.

**Verdict on "is a new block needed": yes.** No member on main creates a record of one type from a record of
another, and no supplier other than Billing writes invoice lines. Checked: `addRecordTemplateBindingRevision`
(`canonical-model/src/record-template.ts`) copies a saved template record into a new record of the **same** type and
its lines, never across types and never into an invoice; `addPopupActionRevision` only points at an existing
operation; `saveWorkflow` needs a code body and was not exercised by the audit (an unproven escape hatch with no
fence, no consumption and no preview). Billing's `drafts` drafts **one plan's charges** only
(`BILLING-1-s3b.md` §1(c), "one service per draft"), and its draft reuse looks only at drafts holding its own lines
(`billing-generate.ts:529-543`), so a repair order's lines can never join the rental invoice today.

## 0. The problem in plain words

A business keeps work on more than one kind of record, but the customer should get one bill. Today the owner can
build every record in Customize and can make one record type bill through a rate plan, but nothing lets one record
**raise** the next one, and nothing lets lines from a second record **land on the same invoice**.

**Rental + repair (the walkthrough).** Acme rents excavator EX-7 on rental order RO-3: 5 days at 120.00 = 600.00 rent.
On return, the yard does return inspection INS-9 and finds a split hydraulic hose. The yard presses **Raise repair
order** on the inspection: repair order RP-4 is created, already linked to INS-9, to RO-3 and to Acme. The mechanic adds
lines: hose 85.00 (parts) and 1.5 h labour at 90.00 = 135.00 (labour). The office presses **Generate charges** on RO-3
(BILLING-BINDINGS) and **Bill repair lines** on RP-4, in either order. Both land on **one** draft invoice for RO-3:
600.00 + 85.00 + 135.00 = 820.00, GST 5% 41.00, total 861.00. Issue posts through the existing open-item posting:
Dr receivable 861.00 / Cr rent 600.00 / Cr parts 85.00 / Cr labour 135.00 / Cr GST payable 41.00.

**The other four businesses, same two building blocks:**

| Business | Raise (record → record) | Bill (lines → the same open invoice) |
|---|---|---|
| Fabrication | Accepted quote Q-12 → **Create job**: job J-30 with the quote's lines (plate, cut, weld hours) | J-30's set-up fee (rate plan on the job) and its material and labour lines on one invoice, gathered on J-30 |
| Distribution | Customer request CR-5 → **Create order** (a tenant-built order type) with its lines | the delivery fee (rate plan on the order) and the warehouse handling log's lines (pallets in/out × rate) on one invoice, gathered on the order |
| Logistics | Booking request → **Create trip** T-81 linked to truck hire TH-2 | TH-2's hourly hire (rate plan) and trip T-81's tolls, fuel surcharge and extra stops on one invoice, gathered on TH-2 |
| Handyman / appliance repair | Service visit SV-40 → **Create work order** WO-221, linked to the visit and the customer | SV-40's call-out fee (rate plan) and WO-221's parts 140.00 and 3.5 h × 95.00 = 332.50 labour on one invoice, gathered on SV-40 |

Every row uses only the keys in §2; no business word enters code (rule 17).

## 1. The most general form, and what is narrower on purpose

"A **declared generation** reads one source record of a tenant type (and its line table) and either (a) **creates**
one record of another tenant type with mapped header and line values and a link back, or (b) **bills** its lines as
supplied lines of a declared receivable document, through the open-item core's supply API, each line fenced to its
source revision and consumed once among live drafts and issued items. A document type may declare **draft
gathering** on one of its links: every supplier (Billing Generate, a generation) then drafts onto the one live draft of
that company, counterparty, currency and linked record, or creates it." The core numbers, issues, voids and posts;
X5 never writes an invoice row itself, never numbers one, never posts.

Narrower on purpose (v1): amounts are **copied** from a stored money field of the source line, never computed by X5
(hours × rate is the owner's `addDerivedValue`, X12); one source record per press (many sources reach one invoice
through gathering, not through a merge); receivable, debit-side documents only (claim → credit note is a later
slice); tenant-built source and target types only (first-party sales order is refused, as `bindRatePlan` R2 refuses
it); no generation without a person pressing (a workflow with a standing grant is X2, later); no quantity cap
(X31/X41 own capacity).

## 2. Member shape (closed, strict parser)

Two new members. Both are listed in `CUSTOMIZATION_PATCH_KINDS`, `ChangeMemberSchema`, `UPGRADE_PATCH_KINDS` (with a
replay fixture), `render.ts` and the drafter registry, in the slice that adds them.

### 2.1 `declareDocumentGeneration`

```ts
// packages/customization/src/document-generation.ts (new)
const id = CanonicalIdSchema;
const map = z.array(z.strictObject({ from: id, to: id })).max(24);   // source field -> target field
const tax = z.union([z.strictObject({ code: id }), z.strictObject({ fieldId: id })]);  // X1 shape, unchanged
export const DeclareDocumentGenerationSchema = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  schemaVersion: z.literal('v6'),
  label: z.string().min(1).max(60),                 // the button: "Raise repair order", "Bill repair lines"
  source: id,                                       // tenant, company-owned record type
  gate: z.strictObject({ states: z.array(id).min(1).max(12) }).optional(),   // lifecycle states it may run from
  target: z.discriminatedUnion('kind', [
    z.strictObject({                                // (a) record -> record
      kind: z.literal('create'),
      entity: id,                                   // tenant, company-owned target type
      backLink: id,                                 // relation on the target whose target is `source`
      header: map,                                  // includes link -> link (e.g. customer, rental order)
      lines: z.strictObject({ from: id, to: id, map }).optional(),   // source line relation -> target line relation
      repeat: z.enum(['once', 'eachPress']).default('once'),
    }),
    z.strictObject({                                // (b) lines -> invoice draft
      kind: z.literal('bill'),
      document: id,                                 // declared receivable, debit, with lines (declareOpenItem)
      counterparty: id,                             // relation on the source to the document's counterparty type
      currency: z.union([z.strictObject({ fieldId: id }), z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) })]),
      lines: z.strictObject({
        relation: id,                               // the source's line table
        amount: id,                                 // stored money field on the source line
        roleId: id.optional(),                      // posting role (X1: required iff the document has a line role field)
        taxCode: tax.optional(),                    // X1: required iff the document is taxed; {fieldId} on the source line
        copy: map.optional(),                       // text/date/decimal/choice cells copied onto the invoice line
      }),
      gatherFrom: z.union([z.literal('self'), id]).optional(),   // the anchor: the source itself, or a link on it
    }),
  ]),
  ids: RecordedGenerationIdsSchema.optional(),      // recorded once, never authored (the bindRatePlan §2.3 rule)
});
```

`ids` = `{stem, operationId, permissionId}`, stem from the source local and a per-source ordinal, recorded by
`preparePatchForRecording` and replayed verbatim; an authored `ids` refuses. One `roleId`/`taxCode` per generation in
v1: a source whose lines need two roles uses a role field later (owner question 7).

### 2.2 `declareDraftGathering`

```ts
export const DeclareDraftGatheringSchema = z.strictObject({
  kind: z.literal('declareDraftGathering'),
  schemaVersion: z.literal('v6'),
  document: id,     // a declared receivable with lines
  link: id,         // an optional link on the document header (rental order, job, visit; or its counterparty link)
});
```

Gathering is a **property of the document**, not of a supplier, so Billing and X5 cannot disagree about which draft
is "the" draft. Choosing the counterparty link gives "one open draft per customer" (the many-to-one consolidation the
earlier note deferred to its slice 6). The link must already exist on the document (S04: until
CUSTOMIZE-LINK-LATER lands it rides with the type's creation; the preview says so).

### 2.3 What apply writes (release data, no new writer)

- A `documentGenerations` entry `{id, version, label, source, gate, target, …}` on the v6 definition (absent keeps
  every byte; the `documentTaxes` / `openItemPostings` pattern).
- One operation `operation.custom_<stem>_generate`: tier `o1`, effect `northstar.docgen:capability.generate`, read back
  the source `_get`; confirmation `humanRequired` for `bill`, the target `_create` operation's confirmation for
  `create` (owner question 4). One grant `permission.custom_<stem>_generate`, a copy of the target's (or document's)
  `_create` with action `create`, so the gateway checks target create **and** source read.
- `bill`: the document's name field and its line table's line-number field are relaxed exactly as `bindRatePlan` §1.1
  does (one shared function, not a copy); any other required field or link X5 does not write refuses by name.
- `declareDraftGathering`: the open-item issue binding gains `gather: {relationId, fieldId}`.

## 3. How the lines reach the invoice draft and the posting kernel

```
source record (RP-4, revision r) ──press "Bill repair lines"──► docgen capability (one transaction)
   lines L1, L2 (revisions)                                         │ review: unconsumed lines, stale drafts
                                                                    ▼
                         open-item core supply API: writeSuppliedDraft (+anchor, +copy cells)
                                                                    │ draft header for (company, Acme, CAD, RO-3)
                                                                    ▼
                         recordSuppliedLines: supplier northstar.docgen:capability.generate,
                         key [generation, source, line], sources [RP-4@r, L1@r1 | L2@r2]
                                                                    │ … person presses Issue (humanRequired)
                                                                    ▼
                         issue fence (#suppliedFence): every supplied line's sources unchanged
                                                                    ▼
                         open-item posting (M83 open_item_post_plan, ledger_write_entry): roles, tax
```

1. **Prepare.** Input `{sourceRecordId, expectedRevision}`. Company = the source's **stored** company, never input.
   The confirmation grant (bill) binds input, release, principal and the previewed draft digest (lines, amounts,
   counterparty, anchor, the draft it will join).
2. **Locks, in the core's order.** Generation advisory key `(tenant, env, company, generation, source)`, then the
   gathering advisory key `(tenant, env, company, document, anchor)` (bill with gathering), then the draft header
   `FOR SHARE` inside `writeSuppliedDraft`, then the source header and lines `FOR SHARE` at the reviewed revisions
   (the s3b order "header, sources, cursors", `billing-generate.ts:577-600`). Advisory keys ascending before row locks
   is the kernel's no-cycle rule (posting-kernel-guarantees, row 2). Billing Generate takes the coverage row
   `FOR UPDATE`, then the same gathering key, then the header.
3. **Review.** Per source line: consumed when an unreleased supplied row with its key exists (draft **or** issued). A
   draft row whose source line or source header revision moved, or whose invoice line was edited or archived, is
   stale: withdrawn (archived, released) and re-drafted in this press, as s3b does. New and stale lines are drafted;
   nothing new and nothing stale refuses `generate.nothingToDraft` and writes nothing.
4. **Which draft.** With gathering: the one live draft of (document, company, counterparty, currency, anchor), read
   under the gathering key; its counterparty or currency differing from the source's refuses (§6) instead of silently
   splitting. Without gathering: a live draft holding this generation's lines for this source (s3b's
   `reusableDraft`), else a new one. A new draft writes the anchor into the gathering link at creation.
5. **Write** through `writeSuppliedDraft` (header lock first; re-checks draft state, company, counterparty, currency,
   else `openItem.supplyTargetChanged`), then the sources `FOR SHARE`, then after the receipt `recordSuppliedLines`
   with `sources = [source header @ revision, source line @ revision]` and no use fences. The amount, role and tax code
   go through `suppliedLineCells` unchanged (X1 is on main).
6. **Issue and post: unchanged.** The issue fence refuses `openItem.lineSourceChanged` when any source moved; a
   lifecycle move on the source (e.g. RP-4 reopened) bumps its revision, so the gate is re-checked at issue for free.
   Posting is the open-item core's (`open_item_post_plan`); X5 adds no posting family and no ledger path. Void releases
   every supplied row on the item, both suppliers' (:1700), so the next Generate and the next Bill re-draft on current
   evidence.

**Core changes this needs (engine-neutral, small):** `SuppliedDraft` gains `anchor?: {fieldId, recordId}` (required
by the core when the binding has `gather`, refused when it has none) and `SuppliedLine.cells?: [{fieldId, value}]`
(only fields of the line entity that are not amount, role, tax code, parent or currency, typed per the stored field;
frozen by the same line-revision fence). One partial unique index makes the "once" rule a database fact (§5).

**Billing's side (composes, does not duplicate).** `bindRatePlan` is unchanged. Generate reads `gather` from the
compiled document binding; when present, the anchor is the billed record and the compiler refuses a plan whose billed
type is not the gathering link's target (`BILLING_DRAFT_TARGET_INVALID`, "Charges for {type} cannot gather on
{link}; choose a gathering link to {type}."). Generate's draft choice becomes "the gathered draft" instead of "a draft
my lines name". That is the only Billing change, taken in slice 3 behind the existing Generate tests.

**Record target (`create`).** The new record is written by the module runtime's existing record writer
(`insertRecord`, the path every `_create` takes: validation, required fields, trust rows), with the back link set and
header/line values copied. Under the generation key, `repeat: 'once'` refuses when a live target already links back
(`generate.alreadyCreated`, naming it). No supplied rows, no migration: a record is not money.

## 4. Company scope, grants, assistant confirmation

- **Company.** Source, target and document must be company-owned (`entityOwned`); the target's company is the source's
  stored company; a gathered anchor in another company refuses `generate.companyDiffers`. A source scoped to A and B on
  screen never writes into the screen's company.
- **Grants.** One dedicated grant per generation, copied from the target's create grant; the gateway also checks the
  source read grant, so a technician who reads repair orders but cannot create invoices cannot bill one. At activation
  only all-permission roles hold it, and the preview says so; giving it to other roles reuses BILLING-BINDINGS slice 2b
  ("who can" picker), not a second picker.
- **Assistant.** `bill` is `humanRequired`: the assistant shows an approval card and the runtime refuses without a
  confirmation grant for that person (`session.ts` confirmation path, as BILLING-BINDINGS §7.1). Issue stays
  `humanRequired` (`open-item-role.ts:173`). The members themselves go live only through the Customize approval screen,
  never from the assistant.
- **Drafter.** Each slice ships its drafter entry as a **choice draft** (the `BookingClassDraft` precedent): source,
  target, links, fields, role and tax code are picked from a catalog in `targets.ts` the owner UI shares, so the model
  never emits an ID it was not offered and never an amount. No drafter exception is requested.

## 5. Races and replay (each lands in an existing fence or the one new index)

| Race | Outcome |
|---|---|
| Double click / retry with the same request key | the gateway replays the stored receipt; SQL is not re-entered |
| Two people press Bill on RP-4 at once (different keys) | generation key serializes; the second reviews the first's rows: `generate.nothingToDraft` |
| Same, bypassing the advisory key (defect) | partial unique index on `open_item_supplied_lines (tenant, env, company, supplier, supply_key) WHERE released_at IS NULL AND supplier LIKE 'northstar.docgen:%'` refuses `openItem.supplyDuplicate` |
| Bill on RP-4 and Generate on RO-3 at once, no draft yet | gathering key: the second finds the first's draft; one invoice |
| The gathered draft is issued while Bill runs | header `FOR SHARE` re-check: `openItem.supplyTargetChanged`; retry drafts onto a new draft for RO-3 |
| Mechanic adds 1.0 h to L2 after billing, before issue | issue refuses `openItem.lineSourceChanged`; next Bill withdraws L2's line and re-drafts it |
| A line added to RP-4 after billing | not stale (no supplied row): the invoice issues without it; next Bill drafts it onto the next open draft. Plain on the preview |
| A line edited after the invoice was issued | the line is consumed: Bill refuses it `generate.alreadyInvoiced` (owner question 1) |
| Invoice voided | void releases both suppliers' rows; Generate and Bill re-draft once each |
| Release activation during a press | the business write fence of the release generation, as Generate: old release or refusal and retry |
| Two Raise presses on INS-9 (`repeat: once`) | generation key; the second refuses `generate.alreadyCreated` naming RP-4 |

## 6. Refusals (exact text owned by the slice)

Authoring (`CUSTOMIZE_DOCUMENT_GENERATION_INVALID`): source or target not a live, tenant-built, company-owned type
(`Choose a company-owned record type you built.`); `backLink` not a link on the target to the source (`{target} needs a
link to {source} so each one shows where it came from.`); a mapped pair of different kinds or a money field to a
coarser scale (`{from} cannot fill {to}.`); a target total, tax, balance, number or state field mapped (`{to} is
filled by the invoice itself.`); a required target field not mapped (`{target} needs {field}; map it or make it
optional.`); `bill` document not a receivable debit with lines (`Choose an invoice type: a receivable with lines.`);
`amount` not a stored money field of the line (`Choose an amount on {line}; to multiply hours by a rate, add a
calculated value first.`); role and tax code: the X1 compiler text verbatim (`draftLinesProblem`); a gate state no
transition enters; `gatherFrom` given but the document declares no gathering, or the link's target differs
(`{document} gathers on {link}; choose how {source} reaches a {type}.`); a second generation with the same source and
target; `ids` authored. Gathering: link not on the document, or required (`Gathering needs an optional link.`).

Runtime (plain text, code in brackets): `RP-4 is In progress; bill it once it is Done.` (`generate.sourceNotReady`);
`Nothing new to bill on RP-4.` (`nothingToDraft`); `Hose on RP-4 is already on invoice FN-000031. Void that invoice
or add a line by hand.` (`alreadyInvoiced`); `RP-4 is for Beta Ltd; the open invoice for RO-3 is for Acme.`
(`counterpartyDiffers`); `RO-3 belongs to another company.` (`companyDiffers`); `INS-9 already raised RP-4.`
(`alreadyCreated`); `Something changed while you were billing; try again.` (`sourceChanged`, `supplyTargetChanged`).

## 7. Preview text (`render.ts`)

> **Bill repair lines** on **Repair order** (when it is **Done**): each line's **Amount** becomes a line on an
> **Invoice** for the repair order's **Customer**, in its **Currency**, posting role **Labour**, tax **GST**, copying
> **Part** into **Description**. Lines join the open invoice of the linked **Rental order**, beside its rental
> charges. A line is billed once; to bill it again, void the invoice. Who can use it: **Admin** (all permissions).
> A person confirms each press, also when the assistant proposes it.

> **Raise repair order** on **Return inspection**: creates one **Repair order** linked back to it, copying
> **Customer** and **Rental order**, and its **Findings** lines into **Lines**. Pressing again opens the one it made.

> **Invoice** drafts gather by **Rental order**: rental charges and other billed lines for one rental order go on one
> open invoice. (Links can be added only when a record type is first created, for now.)

## 8. Slices (each shippable, real tests, one expected-red control per silent-harm claim)

| # | Delivers | Flips | Depends | Critical |
|---|---|---|---|---|
| 1 · Raise | `create` variant, operation and grant, capability registration (engines-manifest row), `insertRecord` reuse, `repeat`, preview, replay, drafter choice draft | S36 probe moves to `declareDocumentGeneration`(create) accepted; adds S36b (bill) refused | CUSTOMIZE-LINK-LATER helpful, not required | yes: `engines.manifest.json` |
| 2 · Bill | `bill` variant without gathering; supply `cells`; the partial unique index (migration, next free); review, stale withdraw, gate; posting end to end | S36b accepted (own draft) | BILLING-BINDINGS 1a merged (shares `draftLinesProblem` and the §1.1 relaxation) | yes: `db/migrations` |
| 3 · Gather | `declareDraftGathering`, core `anchor`, gathering key, Billing Generate's gathered-draft choice and compile rule; one open-item reader rung (provisional top + 1) | S36 fully: repair lines and rent on one invoice | 2, BILLING-BINDINGS 1a | money; read recommended |
| 4 · later | credit-side target (claim → credit note); a role field on the source line; workflow-run with standing grant (X2); quantity caps (X31/X41); first-party sales-order target (`draftTarget` interface) | — | — | — |

Acceptance (one control per claim; a one-line mutation restored after):

| # | Slice | Claim | Test (file :: case) | Expected-red control → assertion |
|---|---|---|---|---|
| D1 | 1 | Raise creates once, linked, copied | `test/postgres/docgen-raise.test.ts` :: "INS-9 raises RP-4 once; second press names it" | drop the live-target check → "second press names it" |
| D2 | 1 | Target company is the source's stored company | same :: "source in B creates in B from an A+B screen" | take company from the request scope → that case (crossed company) |
| D3 | 1-2 | Missing create or source-read grant refuses | `test/unit/docgen-customize.test.ts` :: "grant is a copy, not the target's own `_create`" + gateway case | reuse `_create` as the grant → "dedicated grant" (wider grant) |
| D4 | 2 | A line is billed once across draft and issued | `test/postgres/docgen-bill.test.ts` :: "WO-221 472.50 billed, issued, billed again → alreadyInvoiced; raced pair → one draft" | drop the index's `issued_at` exclusion back to s3b's draft-only key → "billed again" (945.00 owed) |
| D5 | 2 | Stale draft cannot issue | same :: "1.0 h added after billing: issue refuses, re-bill drafts 567.50" | remove the source-line entry from `sources` → issue succeeds at 472.50 |
| D6 | 2 | Roles and tax reach the ledger | same :: "issue posts Cr parts 85.00, Cr labour 135.00, GST 11.00" | write every line with the first role → role totals case |
| D7 | 2 | `bill` needs a person | unit :: "bill is humanRequired; assistant press waits for a grant" | copy `confirmation: 'none'` → "carries a confirmation grant" |
| D8 | 3 | Rent and repair on one invoice, either order, raced | `test/postgres/docgen-gather.test.ts` :: "Generate then Bill, Bill then Generate, raced: one draft, 861.00 issued" | skip the gathering key → raced case (two drafts) |
| D9 | 3 | Counterparty mismatch refuses, never splits | same :: "RP-4 for Beta against RO-3's Acme draft refuses" | fall back to a new draft → that case |
| D10 | 3 | Void re-drafts each supplier once | same :: "void FN, re-Generate and re-Bill: 861.00 once" | release only Billing's rows on void → repair lines missing |
| D11 | 1-3 | Refusal and preview text; apply-accepted ⇒ compiled | `docgen-customize.test.ts` :: one case per §6 row; "every accepted generation compiles" | drop the amount-kind check in apply → "every accepted … compiles" |
| D12 | 1-3 | Replay verbatim; retired source is `RETIRED_TARGET` | `customization-upgrade-replay.test.ts` :: "declareDocumentGeneration replays verbatim" | re-derive `ids` on replay → "replays verbatim" |
| D13 | 1-3 | Drafter offers only catalog IDs | `ai-draft-kinds.test.ts` coverage + docgen draft cases | offer a first-party target → "never offers what apply refuses" |
| D14 | 1-3 | Discovery flips | `rental-customize-discovery.test.ts` S36 (and S36b) | — (assertion flips by design) |

Each slice ends with "Test it yourself" (≤ 10 minutes): author the types and the member in Customize, press the
button, issue, read the journal lines.

## 9. One-way doors (close at the first tenant; re-baselined freely before, ADR-0066)

1. The persisted member shapes and recorded `ids` (replayed forever; later slices add optional keys only).
2. The supplier ID `northstar.docgen:capability.generate` and the supply key `[generation id, source record, source
   line]` stored in `open_item_supplied_lines`: renaming either un-consumes every billed line.
3. "Consumed among draft **and issued**" for generated lines (Billing keeps draft-only): changing it later re-bills
   issued work or strands corrections.
4. Gathering as a document property written into a header link by the core: suppliers' drafts are found by it.

## 10. Owner questions, each with a recommended answer

1. **A source line changed after its invoice was issued: bill the difference automatically?** Recommend **no**:
   refuse with the invoice number; the person voids or adds a hand line. Billing's supplemental logic is
   period-shaped; a job line has no period.
2. **Stale draft lines: re-draft on the next press, or only refuse at issue?** Recommend **re-draft** (s3b's way), the
   withdrawn line shown in the preview.
3. **When does a gathered invoice "close" to new lines?** Recommend **no timing rule in code**: lines join whichever
   draft of that anchor is open; issuing closes it; the next press opens a new one. Each business decides by when it
   presses and issues (weekly rent, repair at return, or all at the end).
4. **Does Raise (record → record) need a person's confirmation?** Recommend **as the target's own create does**: it
   moves no money; Bill and Issue confirm.
5. **Counterparty differs from the gathered draft: refuse or start a separate invoice?** Recommend **refuse**: a silent
   second invoice is the "two bills" the block exists to prevent.
6. **May X5 compute an amount (hours × rate)?** Recommend **no**: the owner adds a calculated value (X12); X5 copies.
7. **Several posting roles from one source (parts vs labour)?** Recommend v1 **one role per generation** (two
   generations on one source, or two line tables); a role field on the source line is slice 4.
8. **Run automatically on a lifecycle move (inspection fails → repair order)?** Recommend **not in v1**; a person
   presses. Automatic runs wait for X2's standing grant.

Relation to the earlier note (`notes/DESIGN-CORE-WAVE-1`): kept its key over issued lines, its gate, its source fence
and its stored-company rule; added the record target, draft gathering (which replaces its "many to one" slice) and the
Customize-first slicing; dropped its sales-order and cap slices to slice 4.
