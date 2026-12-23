# X5-DOCGEN · one record raises another, and its lines join the customer's open invoice

Design only, no product code. Cloud lane, 2026-12-06. **Amended 2026-12-06** against `origin/main` `79fdcdac3`
(BILLING-BINDINGS-1A #200 and FILES-DROPZONE #203 merged; migration top 0127) to answer the design read
`docs/execution/reviews/X5-DOCGEN-design-read.md` (BUILD WITH AMENDMENTS) and the orchestrator's rulings on it; the
answer table by number is in `docs/execution/packets/X5-DOCGEN-DESIGN.md`. Every `file:line` below is on `79fdcdac3`
unless a section (§) of another note is named. **Amended again 2026-12-06** (X5-DOCGEN-1, first commit) to fold the
confirming read `docs/execution/reviews/X5-DOCGEN-design-confirm.md` (N1-N8, W1-W4): N1 into slice 1, N2-N7 into
slice 2, N8 into slice 3, W1-W4 where each names.

Read: `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` (row S36, build item 7),
`test/unit/rental-customize-discovery.test.ts:322-324` (the S36 probe), `docs/design-notes/BILLING-SUPPLY-SEAM.md`
(X1), `docs/design-notes/BILLING-1-s3b.md`, `docs/design-notes/BILLING-BINDINGS.md` on
`origin/packet/BILLING-BINDINGS-DESIGN` (the `bindRatePlan` member; slice 1A is on main), sibling designs
`PARTS-FROM-STOCK.md` on `origin/packet/PARTS-FROM-STOCK-1` `c887ad48b` and `TIME-CLOCK.md` on
`origin/packet/TIME-CLOCK-DESIGN`, the earlier core note `X5-DOCUMENT-GENERATION.md` on `origin/notes/DESIGN-CORE-WAVE-1`
`02e1a4fb8` (never merged), and the code: `packages/postgres-provider/src/open-item-capability-executor.ts`
(`#suppliedFence` :1396, comment :1386; issue source check :1445-1466; counterparty/currency fence :1437-1443; void
release :1700-1706; `writeSuppliedDraft` :2043 with its re-check :2103-2111 and cents scale-up :2114-2128;
`recordSuppliedLines` :2160), `billing-generate.ts` (draft reuse :513-574, lock order :576-603, coverage row
`FOR UPDATE` :361), `canonical-model/src/billing-charge-set.ts` (`reusableDraft` :352),
`canonical-model/src/open-item.ts` (`draftLinesProblem` :1475), `packages/customization/src/open-item-role.ts:173`,
`packages/customization/src/apply/billing-binding.ts` (inline Name relaxation :464-479; line tables refused :204-214;
one plan per type :230-236), `db/migrations/0082_open_item_supplied_lines.sql` (supplier grammar, draft-only key),
`0093_open_item_taxed_posting.sql:135-137` and `0102_ledger_cost_objects.sql:608-610` (the earned day),
`module-runtime-interpreter.ts` (`insertRecord` :5603-5734, file-private; create with `templateLines` :2138-2154;
`lockTotalledParents` :3847) and `docs/architecture/posting-kernel-guarantees.md`.

**Verdict on "is a new block needed": yes.** No member on main creates a record of one type from a record of
another, and no supplier other than Billing writes invoice lines. Checked: `addRecordTemplateBindingRevision`
(`canonical-model/src/record-template.ts`) copies a saved template into a new record of the **same** type;
`addPopupActionRevision` only points at an existing operation; `saveWorkflow` needs a code body and was not exercised by
the audit. Two existing copy machines were checked and do not serve (B5): **line fill claims** (migration 0089) copy
outstanding quantities between line types inside a declared fill binding, and **progress links**
(`module-runtime-interpreter.ts:5657-5665`) apply measured progress from a source line to a target line; neither is a
Customize member (`patch.ts:646-692`), neither creates a header record of another type, and neither writes invoice
lines through the open-item supply API. Billing's `drafts` drafts **one plan's charges** only (`BILLING-1-s3b.md` §1(c))
and reuses only drafts holding its own lines (`billing-generate.ts:529-543`).

## 0. The problem in plain words

A business keeps work on more than one kind of record, but the customer should get one bill. Today the owner can
build every record in Customize and can make one record type bill through a rate plan, but nothing lets one record
**raise** the next one, and nothing lets lines from a second record **land on the same invoice**.

**Rental + repair (the walkthrough).** Acme rents excavator EX-7 on rental order RO-3: 5 days at 120.00 = 600.00 rent.
On return, the yard does return inspection INS-9 and finds a split hydraulic hose. The yard presses **Raise repair
order** on the inspection: repair order RP-4 is created, linked to INS-9, to RO-3 and to Acme. RP-4's lines (the
PARTS-FROM-STOCK host lines) each carry a **Kind** choice (Parts or Labour), an **Amount** (a stored calculated value)
and a **Done on** date. The mechanic adds hose 85.00 (Parts) and 1.5 h labour at 90.00 = 135.00 (Labour; the rate is
a field the business keeps, §9.2). The office presses **Generate charges** on RO-3 and **Bill repair lines** on RP-4, in
either order. Both land on **one** draft invoice for RO-3: 600.00 + 85.00 + 135.00 = 820.00, GST 5% 41.00, total
861.00. One press of Bill, one generation; Issue posts through the existing open-item posting:
Dr receivable 861.00 / Cr rent 600.00 / Cr parts 85.00 / Cr labour 135.00 / Cr GST payable 41.00.

**The other four businesses, same two building blocks:**

| Business | Raise (record → record) | Bill (lines → the same open invoice) |
|---|---|---|
| Fabrication | Accepted quote Q-12 → **Create job** J-30 with the quote's lines | J-30's set-up fee (rate plan) and its material and labour lines (a Kind choice per line), gathered on J-30 |
| Distribution | Customer request CR-5 → **Create order** with its lines | the delivery fee (rate plan) and the handling log's lines, gathered on the order |
| Logistics | Booking request → **Create trip** T-81 linked to truck hire TH-2 | TH-2's hourly hire (rate plan) and T-81's tolls and extra stops, gathered on TH-2 |
| Handyman | Service visit SV-40 → **Create work order** WO-221 | SV-40's call-out fee (rate plan) and WO-221's parts 140.00 and 3.5 h × 95.00 = 332.50 labour, gathered on SV-40 |

Every row uses only the keys in §2; no business word enters code (rule 17).

## 1. The most general form, and what is narrower on purpose

"A **declared generation** reads one source record of a tenant type and either (a) **creates** one record of another
tenant type through that type's own create operation, with mapped header and line values and a link back, or
(b) **bills** lines of the source as supplied lines of a declared receivable, through the open-item core's supply API:
each line fenced to its own revision and to a declared list of header fields, earned on a declared day, posted under a
role chosen per line, and consumed once among live drafts and issued items under a key that survives re-declaring the
generation. A document type may declare **draft gathering**: every supplier (Billing Generate, a generation) then
drafts onto the one live draft of that company and anchor, after comparing counterparty and currency." The core
numbers, issues, voids and posts; X5 never writes an invoice row itself, never numbers one, never posts.

Narrower on purpose (v1): amounts are **copied** from a stored money field, never computed by X5 (hours × rate is a
calculated value, X12); one source record per press (many sources reach one invoice through gathering); receivable,
debit-side documents only (credit note is slice 4); tenant-built types only; no generation without a person pressing
(X2 later); no quantity cap (X31/X41). Lines come from a line table of the source (`kind: 'relation'`); the member is
shaped so a second line source can be added later without changing the stored shape (A12).

## 2. Member shape (closed, strict parser)

Two new members, listed in `CUSTOMIZATION_PATCH_KINDS`, `ChangeMemberSchema`, `UPGRADE_PATCH_KINDS` (with a replay
fixture), `render.ts` and the drafter registry in the slice that adds them.

### 2.1 `declareDocumentGeneration`

```ts
// packages/customization/src/document-generation.ts (new)
const id = CanonicalIdSchema;
const map = z.array(z.strictObject({ from: id, to: id })).max(24);   // source field -> target field
const tax = z.union([z.strictObject({ code: id }), z.strictObject({ fieldId: id })]);  // X1 shape, unchanged
const role = z.union([                                               // A2: per-line posting role, slice 2
  z.strictObject({ roleId: id }),                                    // one role for every line
  z.strictObject({ fieldId: id,                                      // a choice field on the source line
    map: z.array(z.strictObject({ value: z.string().min(1).max(60), roleId: id })).min(1).max(12) }),
]);
const earned = z.union([                                             // A1: where the earned day comes from
  z.strictObject({ kind: z.literal('field'), fieldId: id }),         // a date field on the source or on its line
  z.strictObject({ kind: z.literal('pressDay') }),                   // the company's business day of the press
]);
const lineSource = z.discriminatedUnion('kind', [                    // A12: tagged from slice 2
  z.strictObject({
    kind: z.literal('relation'),
    relation: id,                                   // the source's line table
    amount: id,                                     // stored money field on the source line, scale <= 2 (A11)
    role: role.optional(),                          // X1: required iff the document has a line role field
    taxCode: tax.optional(),                        // X1: required iff the document is taxed
    copy: map.optional(),                           // plain cells copied onto the invoice line (A11 limits)
  }),
  // later, additively: { kind: 'feed', ... } — lines supplied by another block
]);
export const DeclareDocumentGenerationSchema = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  schemaVersion: z.literal('v6'),
  label: z.string().min(1).max(60),                 // the button: "Raise repair order", "Bill repair lines"
  source: id,                                       // tenant, company-owned record type
  gate: z.strictObject({ states: z.array(id).min(1).max(12) }).optional(),
  target: z.discriminatedUnion('kind', [
    z.strictObject({                                // (a) record -> record
      kind: z.literal('create'),
      entity: id, backLink: id, header: map,
      lines: z.strictObject({ from: id, to: id, map }).optional(),
      repeat: z.enum(['once', 'eachPress']).default('once'),
    }),
    z.strictObject({                                // (b) lines -> invoice draft
      kind: z.literal('bill'),
      document: id,                                 // declared receivable, debit, with lines
      counterparty: id,                             // relation on the source to the document's counterparty type
      currency: z.union([z.strictObject({ fieldId: id }), z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) })]),
      lines: lineSource,
      earned,                                       // required (A1)      fence: z.array(id).max(4).optional(),         // A3, N4: extra source header fields that freeze a drafted line
      holdStates: z.array(id).max(12).optional(),   // N5: states a drafted line stays issuable in (default: gate)
      gatherFrom: z.union([z.literal('self'), id]).optional(),   // slice 3: how the source reaches the anchor
    }),
  ]),
  ids: RecordedGenerationIdsSchema.optional(),      // recorded once, never authored
});
```

`ids` = `{stem, operationId, permissionId}`, recorded by `preparePatchForRecording` and replayed verbatim; an authored
`ids` refuses.

**Role per line (A2, C1).** With `role.fieldId`, the field must be a choice field on the source line; every choice
value must map to a role of the document, and every role mapped must exist (the X1 role list). A line whose choice is
blank, or holds a value added later and not mapped, refuses at press by name (`Hose on RP-4 has no Kind; choose Parts or
Labour.`, `generate.roleMissing`). This replaces the earlier "two generations on one source".

**One bill generation per (source line table, document) (A2).** Apply refuses a second live `bill` generation with the
same `lines.relation` and `document` (`{line} already bills onto {document} through {label}; give its lines a choice
for the posting role instead.`). Two line tables, or two documents, may each have their own. Two documents over one
line table bill the same line onto two invoice types; that is the owner's choice (W3a), and the preview of the second
says so (`Findings lines are also billed onto Service invoice by Bill findings.`).
*Changed by MANY-MAKERS-1 (ruling of 2026-12-23): a line billed whole stands on one live bill, of whatever type. The
database refuses the second (0273) and Customize refuses the second button when it is saved.*

**Earned day (A1).** The open-item posting refuses an invoice with any live supplied line whose `earned_through` is
blank or after the document day (`0102_ledger_cost_objects.sql:608-610`; the day is read only from `earnedPeriodEnd` or
`earnedThrough`, `0093:135-137`). So every `bill` declares its day, per business: a date field on the source header or
on its line (`kind: 'field'`), or the company's business day of the press (`pressDay`). X5 passes that date as
`earnedThrough` on every supplied line. A blank date at press refuses by name (`Hose on RP-4 has no Done on date.`,
`generate.earnedDayMissing`). A line dated after the invoice day is drafted (the draft may wait) and the press result
says so; Issue then refuses it with a plain sentence (`Hose on RP-4 is dated 12 Dec, after this invoice's day 10 Dec;
change the invoice day or the line's date.`), mapped from `openItemPost.unearnedSuppliedLine`. A supplier's draft has
no invoice day until a person sets it (executor :2081-2093); with `pressDay` every line is dated the press day, so the
invoice day must be that day or later (W3c), and the preview says so.

**Header fence (A3, door D4).** A drafted line is fenced at **its own revision** plus a list of source header fields:
always the counterparty link, the currency field (when `currency.fieldId`), the gathering link (when `gatherFrom` is a
link), the stored company and, when `earned` is a header date field, that field (N4), and up to 4 more the business
adds in `fence`: at most 9, stored in `header_fence` (≤ 12, so apply never accepts what the core refuses). The whole
header revision is not fenced, so editing a note on RP-4 never freezes the invoice.

**Hold states (N5).** A drafted line stays issuable only while the source is in one of `holdStates` (default: the
gate states; a business adds Invoiced and Closed). The source state is recorded on the row and compared at issue for
draft rows: RP-4 billed in Done and then moved to Cancelled refuses at issue, and the next press withdraws its lines.
A `bill` with no gate and no `holdStates` holds in every state.

### 2.2 `declareDraftGathering`

```ts
export const DeclareDraftGatheringSchema = z.strictObject({
  kind: z.literal('declareDraftGathering'),
  schemaVersion: z.literal('v6'),
  document: id,                                     // a declared receivable with lines
  by: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('link'), link: id }),   // an optional link on the header (rental order, job)
    z.strictObject({ kind: z.literal('counterparty') }),     // one open draft per customer (A9)
  ]),
});
```

Gathering is a **property of the document**, so Billing and X5 cannot disagree about which draft is "the" draft.

- **By link.** The link must be an optional link on the document header. On an invoice type already published it can be
  added only after CUSTOMIZE-LINK-LATER (S04, A10); until then slice 3 serves invoice types created with the link, and
  the preview says so.
- **By counterparty.** The anchor is the counterparty itself. The core already writes the counterparty on every draft
  header (executor :2082-2093), so no extra link is written and a required counterparty link is fine. This kind works
  on invoice types already published, with no LINK-LATER. For this kind the **currency is in the key** (N8): one
  customer's open CAD draft never holds back a USD repair.
- **Declared late (N8).** Apply refuses `declareDraftGathering` while a live (draft, unreleased) supplied row of that
  document exists, naming the drafts (`Issue or archive FN-D12 and FN-D14 before invoices gather by Rental order.`).
  So no row without an anchor ever meets a gathering type; a blank anchor passes the issue check only on a type with no
  gathering.
- **Hand drafts are left alone (N8).** Only a draft a supplier created, or one that already holds supplied lines,
  counts as the anchor's draft; a clerk's hand-made draft for Acme is neither joined nor counted by `manyOpenDrafts`.

### 2.3 What apply writes (release data, no new writer)

- A `documentGenerations` entry on the v6 definition (absent keeps every byte; the `documentTaxes` pattern).
- One operation `operation.custom_<stem>_generate`: tier `o1`, effect `northstar.docgen:capability.generate`, read back
  the source `_get`; confirmation `humanRequired` for `bill`, the target `_create` operation's confirmation for `create`.
  One grant `permission.custom_<stem>_generate`, a copy of the target's (or document's) `_create`, so the gateway checks
  target create **and** source read (B6: unverified on main; slice 1 proves it with D3's case).
- `bill`: the document's name field and line-number field are made optional by **the same function** `bindRatePlan`
  uses. On main that relaxation is inline (`apply/billing-binding.ts:464-479`) and BILLING-BINDINGS-1B
  (`packet/BILLING-BINDINGS-1B` `ff57a6df1`) does not touch it (W4), so slice 2 extracts it on main (Billing's behaviour
  unchanged, one function moved). What 1B gives is the storage step (`relaxNotNull`, S22) that lets those fields go
  optional on an invoice type **already published**: slice 2 on a new invoice type needs nothing; on a published one it
  needs 1B landed (B2, D2). Any other required field or link refuses by name.
- `declareDraftGathering`: the open-item issue binding gains `gather: {kind:'link', relationId, fieldId} |
  {kind:'counterparty'}`.

## 3. How the lines reach the invoice draft and the posting kernel

```
source RP-4 ──press "Bill repair lines"──► docgen capability (one transaction)
  lines L1, L2 (revisions)        │ review: core reader by source (new lines, stale rows, gone lines)
                                  ▼
            writeSuppliedDraft (+anchor, +cells)  → draft header for (company, anchor RO-3), counterparty/currency compared
                                  ▼
            recordSuppliedLines: supplier northstar.docgen:capability.generate, consume_once,
            key [source type, line table, document, RP-4, line key], sources [L1@r1], header fence, earnedThrough, role
                                  │ … person presses Issue (humanRequired)
                                  ▼
            issue fence: line revisions, header-fence values, anchor unchanged → open-item posting (M83)
```

1. **Prepare.** Input `{sourceRecordId, expectedRevision}`. Company = the source's **stored** company. The confirmation
   grant (bill) binds input, release, principal and the previewed draft digest (lines, amounts, roles, earned days,
   counterparty, anchor, the draft it will join, rows it will withdraw).
2. **Locks.** Generation advisory key `(tenant, env, company, source type, line table, document, source)`, then the   gathering advisory key `(tenant, env, company, document, anchor)` (slice 3), then the draft header `FOR SHARE` in
   `writeSuppliedDraft`, then the source **lines, then the source header** `FOR SHARE` (W1: a line edit locks its own
   row and then the header, `module-runtime-interpreter.ts:3841-3845`, :3890, so X5 takes the same order).
   Billing Generate takes its coverage row `FOR UPDATE` (`billing-generate.ts:361`) before the gathering key. That is a
   row lock before an advisory key, but no cycle follows: only Generate takes coverage rows, and X5 takes no row lock
   before its advisory keys (B4).
3. **Review**, over two inputs: the source's live lines, and the generation's **live supplied rows for this source**,
   read through the new core reader (§3.1, A7). Per line key:
   - no unreleased row → **new**: drafted.   - a draft row whose line revision or header-fence value moved, whose anchor no longer matches its invoice, whose
     invoice line was edited or archived, or whose **declaration digest** differs from the live generation's (N3) →
     **stale**: withdrawn (archived, released) and re-drafted.
   - a draft row whose source line is **gone or archived** → **withdrawn** without a re-draft (A4).
   - an **issued** row → consumed, compared on the line revision only (A3); a moved line is named
     (`alreadyInvoiced`), never re-drafted.   - a draft row whose source is outside `holdStates` → **withdrawn** without a re-draft (N5).
   A press with new lines and already-invoiced lines drafts the new ones and names the others in its result. A press
   that only withdraws succeeds and says what it removed (`Removed Hose from the open invoice for RO-3; nothing new to
   bill.`). Nothing to draft, withdraw or name refuses `generate.nothingToDraft` and writes nothing. The gate applies to
   drafting only: a withdraw runs in any state, so a stale or removed line never strands an invoice (A3, A4).
   **Changed by PRICED-SUPPLY-1 (orchestrator ruling, 2026-12-22): a line that cannot be drafted again stays on its draft, which issue refuses, instead of being withdrawn.** **A press always commits its withdrawals (N2).** A stale line whose re-draft refuses (`roleMissing`,
   `earnedDayMissing`, a negative amount, `counterpartyDiffers`) is withdrawn and named in the result; only the new
   draft part is refused. So RP-4 corrected from Acme to Beta after billing takes its lines off RO-3's Acme invoice,
   and the rent issues.
   **Zero lines (N6).** A zero or blank amount is skipped and named (`Clamp on RP-4 is 0.00 and was not billed.`); only
   a negative amount refuses. A press where every line is zero says so and writes nothing. A zero line later given an
   amount has a new revision and is drafted as new.
4. **Which draft.** With gathering: the live drafts of (document, company, anchor) under the gathering key. Exactly one
   → join it; none → create one, writing the anchor into the gathering link; **more than one refuses**, naming them
   (`RO-3 has two open invoices, FN-D12 and FN-D14; archive one.`, `generate.manyOpenDrafts`) (A5b). Counterparty and
   currency are **not** in the key; a draft whose counterparty or currency differs from the source's refuses
   (`counterpartyDiffers`, `currencyDiffers`) (A5a). Before creating the first draft for a link anchor whose type has a
   link to the document's counterparty type, X5 compares that customer with the source's and refuses on a difference
   (A5d), so a mistaken Beta repair order cannot open RO-3's invoice for Beta. Without gathering (slice 2): a live draft
   holding this generation's rows for this source (`reusableDraft`), else a new one.
5. **Write** through `writeSuppliedDraft` (re-checks draft state, company, counterparty, currency, :2103-2111), then
   `recordSuppliedLines` with `consume_once = true`, the key, `sources = [source line @ revision]`, the header fence
   values, the anchor and `earnedThrough`. Amount, role and tax code go through `suppliedLineCells` (X1).
6. **Issue and post.** The issue fence refuses `openItem.lineSourceChanged` when a line revision moved (INVOICE-WORDS-1: other than by corrected words), and (new, core)
   when a header-fence value or the row's anchor differs from the invoice's gathering link (A5c). Posting is the core's
   (`open_item_post_plan`); X5 adds no posting family. Void releases every supplied row on the item, both suppliers'
   (:1700-1706), so the next Generate and Bill re-draft on current evidence.

**Does a line write move the header revision?** (A3, verified.) An ordinary line create, update or archive locks the
totalled header (`lockTotalledParents` :3847, `FOR NO KEY UPDATE`) and does not bump its revision; the line-fill path
does bump it (:1565). Under the header-field fence neither matters: the header revision is not fenced, so §5's row "a
line added after billing: not stale" holds, and D5 tests a line revision.

### 3.1 Core changes (engine-neutral; slice 2 unless marked)

- `open_item_supplied_lines` gains `consume_once boolean NOT NULL DEFAULT false` and a partial unique index on
  `(tenant, env, company, supplier, supply_key) WHERE released_at IS NULL AND consume_once` (A6). No supplier name in
  the index; a later supplier opts in with the flag, no migration.
- Rows gain `anchor_record_id` (slice 3), `header_fence jsonb` (≤ 12 `{recordId, fieldId, value}`, N4), the source
  state at drafting (N5) and `declaration_digest text` (N3: role map, tax, earned, amount field, copy), compared at issue
  (fence, state) or at review (digest; issued rows are never touched by a digest change).
- **Reader** `platform.open_item_supplied_by_key_prefix(supplier, supply_key_prefix)` (and by line ids): item, item
  number, item state, line, line revision, supply key, issued, released, anchor. Keyed on the supply key prefix
  `[source type, line table, document, source record]`, because with the header out of `sources` a row names only its
  line (W2c). Granted to the runtime role like the 0082 readers. Listed under Critical paths (A7).
- **"This line is on a live invoice"** (A7, C1): a validation operand `invoiced` over a line record, reading the same
  reader, with  tests `notOnInvoice` (no unreleased row) and `notIssued` (no row on an issued item). It is bound as PARTS-FROM-STOCK
  designs its `lineStock` operand (§9.1; that operand is design only on `c887ad48b`, W2a) on its own reader rung, so
  PARTS's line-edit guard and TIME-CLOCK's invoiced lock use it; slice 2 proves the two compose on one line table.
  Message until slice 4's credit release: `Hose is on invoice FN-000031; void that invoice before changing it.` (W2b).
- `SuppliedDraft.anchor?` (slice 3; required when the binding has `gather`, refused otherwise) and
  `SuppliedLine.cells?` (plain fields only, A11).

**Billing's side (slice 3, after BILLING-BINDINGS-1B lands).** One shared anchor rule for both suppliers (A9): a
supplier reaches the anchor from its billed record **either as itself or through a declared link** (`gatherFrom`). X5
`bill` has `gatherFrom`; `bindRatePlan` gains the same optional `gatherFrom` (additive; absent = `self`). Compile
refuses only a supplier that cannot reach the anchor's type (`BILLING_DRAFT_TARGET_INVALID`, `Charges for {type} cannot
gather on {link}; choose how {type} reaches a {anchor type}.`), so a rental plan billing Rental order gathers by Rental
order as itself, and gathers by customer through the counterparty kind. Generate's draft choice becomes §3 step 4.
1B (`ff57a6df1`) changes neither `bindRatePlan` nor Generate (W4), so **slice 3 waits on slice 2 only**.

**Record target (`create`, A8, N1).** Raise runs the **target's own create operation** with a server-built input
(header values and the back link). Lines do **not** go through `templateLines`: on main lines are inserted only inside
`if (selection && surface)` (`module-runtime-interpreter.ts:2038`), and a create carrying `templateLines` with no
reviewed template selection throws (:2392-2406), so an ordinary target with no saved template would refuse (N1). Slice 1
moves the per-line loop (:2155-2227: lock parent, derive, prepare, overflow, insert) and the header totals check
(:2230-2240) into **one function** that both the record-template path and Raise call, without the template selection
(the template path keeps its selection check before the call and stays byte-identical, with regression tests). So
calculated stored values, write rules, overflow refusal and header totals run on every Raised line as for a person's
create. The cap stays **100**; a source with more refuses by name (`INS-9 has 140 findings; Raise copies up to 100.`).
Under the generation key, `repeat: 'once'` refuses when a live target already links back (`generate.alreadyCreated`).
That function is listed with the interpreter under the review's Critical reading for slice 1.

## 4. Company scope, grants, assistant confirmation

- **Company.** Source, target and document are company-owned; the target's company is the source's stored company; a
  gathered anchor in another company refuses `generate.companyDiffers`.
- **Grants.** One dedicated grant per generation, copied from the target's create grant; the gateway also checks the
  source read grant (B6: proven by D3's case "holds the generation grant, not source read → refused"). At activation
  only all-permission roles hold it; giving it to others reuses BILLING-BINDINGS slice 2b's picker.
- **Assistant.** `bill` is `humanRequired`: approval card, and the runtime refuses without a confirmation grant for
  that person (`session.ts` confirmation path; B6: proven by D7, not assumed). Issue stays `humanRequired`
  (`open-item-role.ts:173`). The members go live only through the Customize approval screen.
- **Drafter.** Each slice ships its drafter entry as a choice draft (the `BookingClassDraft` precedent); D13 proves the
  model is offered only catalog IDs and never an amount (B6, packet claim 6).

## 5. Races and replay

| Race | Outcome |
|---|---|
| Double click / retry, same request key | gateway replays the stored receipt |
| Two people press Bill on RP-4 at once | generation key serializes; the second reviews the first's rows: `nothingToDraft` |
| Same, bypassing the advisory key (defect) | the `consume_once` index refuses `openItem.supplyDuplicate` (D4) |
| Bill on RP-4 and Generate on RO-3 at once, no draft yet | gathering key: the second finds the first's draft |
| The gathered draft is issued while Bill runs | header `FOR SHARE` re-check: `supplyTargetChanged`; retry drafts onto a new draft |
| Mechanic adds 1.0 h to L2 after billing, before issue | issue refuses `lineSourceChanged`; next Bill re-drafts L2 |
| Mechanic archives L1 after billing, before issue | issue refuses; next Bill withdraws L1's invoice line and says so (A4, D15) |
| RP-4 moved to Cancelled after billing (outside `holdStates`) | issue refuses; next Bill withdraws its lines (N5) |
| RP-4 moved to Invoiced or Closed after billing (hold states) | nothing: the header revision is not fenced (A3, N5) |
| RP-4's customer changed after billing | issue refuses; next Bill withdraws and re-drafts, or withdraws and names `counterpartyDiffers` (N2) |
| A line added after billing | not stale; the invoice issues without it; next Bill drafts it onto the next open draft |
| A line edited after its invoice was issued | `alreadyInvoiced`, naming the invoice; the `invoiced` operand lets the host refuse the edit up front |
| Someone changes the draft's Rental order link to RO-5 | issue refuses (row anchor RO-3); next Bill on RP-4 withdraws and re-drafts onto RO-3's draft (A5c) |
| A second hand-made draft for RO-3 | Bill and Generate refuse `manyOpenDrafts`, naming both (A5b) |
| Generation retired and declared again | same key prefix: issued lines stay consumed (A13, D16); draft rows under the old digest are re-drafted (N3) |
| Invoice voided | void releases both suppliers' rows; Generate and Bill re-draft once each |
| Release activation during a press | the release generation's business write fence: old release or refusal and retry |
| Two Raise presses on INS-9 (`once`) | generation key; the second refuses `alreadyCreated` naming RP-4 |

## 6. Refusals (exact text owned by the slice)

Authoring (`CUSTOMIZE_DOCUMENT_GENERATION_INVALID`): source or target not a live, tenant-built, company-owned type;
`backLink` not a link on the target to the source (on a published target this needs CUSTOMIZE-LINK-LATER, A10); a
mapped pair of different kinds or a money field to a coarser scale; a target total, tax, balance, number or state field
mapped; a required target field not mapped; `bill` document not a receivable debit with lines; `amount` not a stored
money field of the line, or stored finer than cents (`{amount} keeps more than 2 decimals; invoices hold cents.`, A11);
a fixed currency `code` different from the amount field's own currency where the field carries one (A11); role and tax
code: the X1 text verbatim (`draftLinesProblem`); `role.fieldId` not a choice field of the line, or a choice value or
role unmapped; `earned.fieldId` not a date field of the source or its line; a `fence` field not on the source header; a
copied cell that is a calculated field, an input to one, or a totalled field of the invoice line (`{to} is calculated on
the invoice; it cannot be copied.`, A11); a second live `bill` generation on the same line table and document (A2);
`gatherFrom` given but the document declares no gathering, or the source cannot reach the anchor's type; `ids` authored.
Gathering: link not on the document, or required (`Gathering by a link needs an optional link; or gather by customer.`).

Runtime (plain text, code in brackets): `RP-4 is In progress; bill it once it is Done.` (`sourceNotReady`, drafting
only); `Nothing new to bill on RP-4.` (`nothingToDraft`); `Hose on RP-4 has no Kind; choose Parts or Labour.`
(`roleMissing`); `Hose on RP-4 has no Done on date.` (`earnedDayMissing`); `Hose on RP-4 has a negative amount; a
credit is not billed here.` (`amountInvalid`: negative only, A11; zero and blank are skipped and named, N6); `Hose on RP-4 is already on invoice
FN-000031. Void that invoice or add a line by hand.` when nothing is applied to it, else `… Credit that line or add a
line by hand.` (`alreadyInvoiced`, B3: void refuses once anything is applied, executor :1728-1745); `RP-4 is for Beta
Ltd; the open invoice for RO-3 is for Acme.` (`counterpartyDiffers`); `RO-3 has two open invoices, FN-D12 and FN-D14;
archive one.` (`manyOpenDrafts`); `RO-3 belongs to another company.` (`companyDiffers`); `INS-9 already raised RP-4.`
(`alreadyCreated`); `INS-9 has 140 findings; Raise copies up to 100.` (`tooManyLines`); `Something changed while you
were billing; try again.` (`sourceChanged`, `supplyTargetChanged`). At issue: the earned-day sentence (§2.1) and
`A line from RP-4 changed after it was billed; press Bill repair lines on RP-4 again.` (`lineSourceChanged`).

## 7. Preview text (`render.ts`)

> **Bill repair lines** on **Repair order** (when it is **Done**): each line's **Amount** becomes a line on an
> **Invoice** for the repair order's **Customer**, in its **Currency**, posting role by the line's **Kind**
> (Parts → **Parts**, Labour → **Labour**), tax **GST**, copying **Part** into **Description**. Each line counts as
> earned on its **Done on** date; a line dated after the invoice's day keeps the invoice from issuing. A billed line
> stays on its invoice until the repair order's **Customer**, **Currency** or **Rental order**, or the line itself,
> changes, or it leaves **Done**, **Invoiced** or **Closed**; then press again. Lines join the open invoice of the linked **Rental order**, beside its rental charges.
> A line is billed once; to bill it again, void or credit the invoice. Who can use it: **Admin** (all permissions).
> A person confirms each press, also when the assistant proposes it.

> **Raise repair order** on **Return inspection**: creates one **Repair order** linked back to it, copying
> **Customer** and **Rental order**, and up to 100 **Findings** lines into **Lines**. Pressing again opens the one it made.

> **Invoice** drafts gather by **Rental order**: rental charges and other billed lines for one rental order go on one
> open invoice. (Links can be added only when a record type is first created, for now; gathering by customer works on
> any invoice type.)

## 8. Slices (each shippable, real tests, one expected-red control per silent-harm claim)

| # | Delivers | Flips | Depends | Critical |
|---|---|---|---|---|
| 1 · Raise | `create` variant through the target's create operation (A8), lines through the shared line-insert function (N1, 100-line cap), operation and grant, capability registration, `repeat`, preview, replay, drafter choice draft | S36 accepted for `create`; adds S36b (bill) refused | none on main; CUSTOMIZE-LINK-LATER for `backLink` on a published target (A10) | yes: `engines.manifest.json` |
| 2 · Bill | `bill` variant without gathering: tagged `lines` (A12), per-line role (A2), earned day (A1), header fence and hold states (A3, N4, N5), review with withdraw that always commits (A4, N2), declaration digest (N3), zero lines skipped (N6), amount checks (A11), the feeding rule (N7); core: `consume_once` + index (A6), `header_fence`, the reader and the `invoiced` operand (A7), `cells`; posting end to end | S36b accepted (own draft) | none for a new invoice type; BILLING-BINDINGS-1B landed for one already published (W4) | yes: `db/migrations`, the reader |
| 3 · Gather | `declareDraftGathering` (link and counterparty kinds; refused while supplied drafts exist, N8), core `anchor` and its issue check (A5c), gathering key, one-draft rule over supplier drafts only (A5b, N8), anchor customer check (A5d, W3b: the document counterparty's declared link, or refuse when ambiguous); the shared anchor rule: `bindRatePlan.gatherFrom` and Generate's gathered-draft choice (A9) | S36 fully: repair lines and rent on one invoice | slice 2 only (W4); CUSTOMIZE-LINK-LATER for a link on a published invoice type (A10) | money; read recommended |
| 4 · later | credit-side target (claim → credit note) **and the credit release in the core for every supplier** (C2); a `feed` line source; X2 auto-run; caps; first-party sales-order target | — | — | — |

Acceptance (one control per claim; a one-line mutation restored after):

| # | Slice | Claim | Test (file :: case) | Expected-red control → assertion |
|---|---|---|---|---|
| D1 | 1 | Raise creates once, linked, copied, derived | `test/postgres/docgen-raise.test.ts` :: "INS-9 raises RP-4 once; second press names it"; "a calculated Amount on the target line is derived" (target with **no** template binding, N1) | drop the live-target check → "names it"; write through a raw insert → "derived" |
| D2 | 1 | Target company is the source's stored company | same :: "source in B creates in B from an A+B screen" | take company from the request scope → that case |
| D3 | 1-2 | Missing create or source-read grant refuses | `test/unit/docgen-customize.test.ts` :: "grant is a copy"; gateway :: "holds the generation grant, not source read → refused" | reuse `_create` as the grant → "dedicated grant"; skip the source-read check → gateway case |
| D4 | 2 | A line is billed once across draft and issued | `test/postgres/docgen-bill.test.ts` :: "one issued row; supply the same key with the review bypassed → supplyDuplicate" | drop the `consume_once` index → the second row is written (A6) |
| D5 | 2 | Stale draft cannot issue | same :: "1.0 h added after billing: issue refuses, re-bill drafts 567.50" | remove the line entry from `sources` → issue succeeds at 472.50 |
| D6 | 2 | Per-line roles and tax reach the ledger from one press | same :: "one press posts Cr parts 85.00, Cr labour 135.00, GST 11.00" (parts and labour in the one Lines table, N7) | map every line to the first role → role totals case |
| D7 | 2 | `bill` needs a person | unit :: "bill is humanRequired; assistant press waits for a grant" | copy `confirmation: 'none'` → that case |
| D8 | 3 | Rent and repair on one invoice, either order, raced | `test/postgres/docgen-gather.test.ts` :: "Generate then Bill, Bill then Generate, raced: one draft, 861.00" | skip the gathering key → raced case |
| D9 | 3 | Counterparty mismatch refuses, never splits | same :: "RP-4 for Beta against RO-3's Acme draft"; "Beta RP-4 first, RO-3 is Acme's: no draft is opened" | fall back to a new draft → first case; skip the anchor customer check → second |
| D10 | 3 | Void re-drafts each supplier once | same :: "void FN, re-Generate and re-Bill: 861.00 once" | inside the test transaction, `CREATE OR REPLACE` a test-only `open_item_mark_supplied` that releases only Billing's rows, rolled back after (B7) → repair lines missing |
| D11 | 1-3 | Refusal and preview text; apply-accepted ⇒ compiled | `docgen-customize.test.ts` :: one case per §6 row; "every accepted generation compiles" | drop the amount-kind check in apply → "compiles" |
| D12 | 1-3 | Replay verbatim | `customization-upgrade-replay.test.ts` :: "declareDocumentGeneration replays verbatim" | re-derive `ids` on replay → that case |
| D13 | 1-3 | Drafter offers only catalog IDs | `ai-draft-kinds.test.ts` + docgen draft cases | offer a first-party target → "never offers what apply refuses" |
| D14 | 1-3 | Discovery flips | `rental-customize-discovery.test.ts` S36, S36b | — (flips by design) |
| D15 | 2 | A removed source line never strands the invoice | `docgen-bill.test.ts` :: "L1 archived after billing: next press withdraws it, invoice issues at 135.00 + tax" | walk only live source lines in the review → issue still refuses |
| D15b | 2 | (Changed by PRICED-SUPPLY-1: the line stays on its draft, which cannot issue, and is named; only a removed line is still withdrawn, D15c.) A stale line whose re-draft refuses is still withdrawn (N2) | same :: "RP-4 corrected to Beta after billing: press withdraws, names counterpartyDiffers, RO-3's rent issues" | roll the withdraw back with the refused re-draft → issue still refuses |
| D16 | 2 | Re-declaring a generation does not re-bill, nor keep old roles or tax on drafts (N3) | same :: "retire, declare again, press: issued lines not drafted"; "re-declared with another tax: draft rows re-drafted" | put the generation id back into the key → 220.00 drafted again; drop the digest comparison → old tax issues |
| D17 | 2 | A line earned after the invoice day refuses at issue | same :: "Done on 12 Dec, invoice day 10 Dec: issue refuses with the sentence" | pass the press day instead of the line's date → issue succeeds |
| D18 | 2 | Header edits outside the fence do not freeze; fenced ones and leaving the hold states do (N4, N5) | same :: "RP-4 moved to Closed (a hold state) after billing: issue succeeds"; "customer changed: issue refuses"; "moved to Cancelled: issue refuses, next press withdraws"; "header Done on corrected: re-drafted" | fence the whole header revision → first case refuses; skip the state comparison → Cancelled issues |
| D19 | 3 | A hand-moved gathering link cannot carry lines to another order | `docgen-gather.test.ts` :: "draft link changed RO-3 → RO-5: issue refuses" | skip the anchor comparison at issue → issue succeeds on RO-5 |
| D20 | 3 | Two open drafts for one anchor refuse | same :: "two drafts for RO-3: Bill and Generate name both" | pick the first found → one of the two receives lines |
| D21 | 3 | Gathering declared late never strands or splits (N8) | `docgen-customize.test.ts` :: "gathering refused while FN-D12 holds supplied lines"; gather :: "a hand draft for Acme is neither joined nor counted" | drop the live-draft check in apply → declared; count hand drafts → manyOpenDrafts |

Each slice ends with "Test it yourself" (≤ 10 minutes): author the types and the member in Customize, press the
button, issue, read the journal lines.

## 9. The owner's repair work order: parts and labour (C1-C3)

### 9.1 Parts from stock (C1) — fits, and where PARTS-FROM-STOCK-1 meets X5

PARTS-FROM-STOCK §9 bills price from the work order's own lines through X5 `bill` and keeps stock on slips; the two
meet only at the host line. With the per-line role in slice 2 and the `invoiced` operand, X5 carries it:

- Parts and labour on one work order post to two roles from one press (A2, D6).
- A part put back after the invoice is issued (4 clamps cut to 3) is no longer silent: the owner binds the `invoiced`
  operand (`notIssued`) to the host line table's update and archive, beside PARTS's line-edit rule (operand
  `lineStock`, test `noneWaiting`, PARTS §4.2 item 9). Both are validation rules on the same line operations; both
  must pass. Slice 2 proves the two bound together on one line table (assumed composable; refused-by-binder would be a
  conflict to name then).
- Shape points checked against `origin/packet/PARTS-FROM-STOCK-1` `c887ad48b`, no conflict: PARTS never writes a host
  field or line (§4.2), so slips never move a billed line's revision; its `settledOn` move into Invoiced no longer
  freezes an invoice under the header-field fence (before A3 it would have). One note, not a conflict: PARTS's example
  lines carry quantity and price; X5 bills a **stored money amount**, so the owner adds an Amount calculated value
  (quantity × price) and a Kind choice on the host line.

### 9.2 Labour (C2) — route 1, host lines (orchestrator ruling, owner accepts the recommendation)

Time approval writes **labour lines on the work order** (worker, hours, rate, Amount as a calculated value, Kind =
Labour, Done on = the work day) in the **same Lines table** as parts, so one press bills both (the walkthrough and D6
assume this write path, N7). X5 bills them exactly like parts.

**The feeding rule (N7).** A block that writes source lines never restates an invoiced quantity on a new line: it adds
a line for the difference (Ben's late hour is a new 1.0 h line beside the issued 1.5 h), and the `invoiced` operand
(`notIssued`) refuses a refresh of an issued line. A fresh line restating 2.5 h would carry a new key and bill 1.5 h
twice; that is the one way a feeder can double-bill, so the rule is TIME-CLOCK's and every later feeder's. There is **no `time_invoice_sources`
table**: the core's supplied rows are the one record of what is billed, so a void frees the line in one place.

**Owner question answered by recommendation:** the labour billing rate is **a field the business keeps** — on the
worker, the customer or the work order, as each business decides — and copied onto the labour line when time approval
writes it. No rate plan is needed (`bindRatePlan` refuses line tables, `billing-binding.ts:204-214`, and allows one
plan per type, :230-236). The cost rate stays TIME-CLOCK's and never prices the line.

**Owed by TIME-CLOCK (slice 6 must be rewritten onto route 1):**
1. Drop `platform.time_invoice_sources` and control C25; the per-entry unique index becomes "an entry feeds at most one
   live labour line", kept by time approval on the work order's lines.
2. The invoiced lock (`timeClock.invoiced`) reads X5's `invoiced` operand on the labour line the entry fed (`notIssued`),
   not its own table. Message keeps its sentence with the invoice number. A late entry follows the feeding rule (§9.2).
3. Quantity from summed seconds stays TIME-CLOCK's (rounded once, per worker per record per day) and lands in the
   line's hours field; the Amount is the line's calculated value.
4. Credit release: TIME-CLOCK's "a full credit note releases the entry" becomes X5 slice 4's core credit release for
   every supplier; until then only void releases.
5. **Conflicts with PARTS-FROM-STOCK-1 that TIME-CLOCK must design around** (named, not X5's to fix): PARTS's host lines
   are editable only in the host's initial state (`apply/editor.ts:102-116`, PARTS §2), and its line-edit rule refuses
   line writes while a slip waits. Time approval writing labour lines on RP-4 after Open, or while a slip waits, is
   refused by both. TIME-CLOCK slice 6 needs either a system write path past the editor precondition for its own
   labour lines, or a separate labour line table on the work order (X5 allows one bill generation per line table, so
   a second table bills through its own generation).

### 9.3 Answer (C3)

X5's two blocks carry parts and labour without a redesign: per-line role (A2) and the `invoiced` read (A7) in slice 2,
the shared anchor rule (A9) in slice 3, and a tagged line source with an opaque line key (A12) from slice 2.
TIME-CLOCK slice 6 is rewritten onto route 1 (§9.2).

## 10. One-way doors (close at the first tenant; re-baselined freely before, ADR-0066)

1. The persisted member shapes and recorded `ids`, including `lines.kind` (later slices add variants and optional keys
   only).
2. The supplier ID `northstar.docgen:capability.generate` and the supply key `[source type, line table, document,
   source record, line key]`: renaming either un-consumes every billed line.
3. "Consumed among draft **and issued**" for `consume_once` rows (Billing keeps draft-only).
4. Gathering as a document property, its anchor recorded on each supplied row.

Doors the design read added, each with a recommendation in plain words for the owner report:

- **D1 · What a billed line is remembered by.** Recommend remembering it by **what was billed onto what** — the kind of
  record, its line table and the invoice type — not by the button that billed it. Then the owner can retire "Bill repair
  lines", fix its tax setting, and declare it again without any already-invoiced repair being billed a second time.
- **D2 · Invoice Name and line number become optional.** Recommend accepting it, **once, through Billing's own
  change** (BILLING-BINDINGS-1B): drafted invoices have no name and are found by number, customer and date. X5 makes no
  second rule; if the owner wants names kept required, both Billing and X5 refuse that invoice type instead.
- **D3 · The day a billed line counts as earned.** Recommend that **each business chooses** per button: a date on the
  record or its line (the day the work was done), or the day someone presses Bill. Issued invoices keep the day they were
  posted with; changing the choice later only affects new lines.
- **D4 · What may change on a work order after it is billed.** Recommend that only **the customer, the currency, the
  linked order and the company** (plus any fields the business adds) hold a drafted line, along with the line itself.
  Moving the work order to Invoiced or Closed, or editing a note, never blocks the invoice.
- **D5 · Where billed lines can come from.** Recommend shaping it now as "lines from a line table", with room for other
  kinds later. Labour comes in as lines on the work order (route 1), so nothing else is needed today, and nothing has to
  be rebuilt if a direct feed is wanted later.
- **D6 · The invoice's link to the order it gathers on.** Recommend that the system writes it and **checks it at issue**:
  a person may still change it, but then the invoice refuses to issue until the lines are billed again onto the right
  order's invoice. More than one open invoice for one order is refused, naming both.

## 11. Owner questions, each with a recommended answer (accepted by orchestrator ruling where marked)

1. **A line changed after its invoice was issued: bill the difference automatically?** Recommend **no**: name the
   invoice; void or credit it, or add a hand line. The `invoiced` operand lets the business refuse the edit up front.
2. **Stale draft lines: re-draft on the next press?** Recommend **re-draft**, withdrawn lines shown in the preview;
   removed source lines are withdrawn without a re-draft.
3. **When does a gathered invoice close to new lines?** Recommend **no timing rule in code**: issuing closes it.
4. **Does Raise need a person's confirmation?** Recommend **as the target's own create does**.
5. **Counterparty differs from the gathered draft?** Recommend **refuse**.
6. **May X5 compute an amount?** Recommend **no**: a calculated value on the line (X12).
7. **Several posting roles from one source?** **Ruled: a choice field on the source line, mapped to roles, in slice 2;
   one bill generation per line table and invoice type.**
8. **Run automatically on a lifecycle move?** Recommend **not in v1**; X2's standing grant later.
9. **Labour rate.** **Ruled: a field the business keeps (worker, customer or work order), copied to the line; no rate
   plan.**
10. **Earned day.** **Ruled: declared per business, a date field or the day of the press.**

Relation to the earlier note (`notes/DESIGN-CORE-WAVE-1`): kept its key over issued lines, its gate and its
stored-company rule; replaced its source fence with the line-plus-header-fields fence; added the record target, draft
gathering and the Customize-first slicing; dropped its sales-order and cap slices to slice 4.
