# X5 · Generate a downstream document from an upstream one, a person confirming

Design note, cloud lane, 2026-11-29, docs only, from `origin/main` 3a4a20f. Read: CROSS-BUSINESS-GAPS (X5, Q12, Q16),
`packet/BILLING-1-s3b` (design note, `billing-generate.ts`, the core's supply API in `open-item-capability-executor.ts`),
G12-DOCUMENT-POST, DOCUMENT-POSTING, ADR-0081 (decision authority), ADR-0084 (billing-origin drafts).

**Most general form (rule 17).** "A declared generation maps one upstream record (and its lines) to a DRAFT of a
declared downstream document type; a person confirms it through a humanRequired grant; the draft is written through the
downstream core's supply API with each line's sources fenced, so a draft whose source moved cannot be issued, and a
source line is drafted at most once among live and issued targets." Unchanged users: work order or job to invoice
draft (logistics, field repair, handyman, fabrication), approved warranty claim to credit note (repair shop, Q12),
blanket order release to sales order (distribution, Q16), quote to sales order, rental return to damage charge.
No engine or module is named; the target's core owns numbering, issue, void and fences.

**Narrower on purpose (v1).** One source record per generation (no merge of five jobs into one invoice: slice 6);
amounts are copied from declared source fields, never computed by the generator (a derived value on the source does
arithmetic, X12); no generation from a workflow without a person (X2 and a standing grant, later); no Customize member
until slice 5.

## 1. Reuse of the s3b supply path (what is the same, what generalizes)

| s3b piece | X5 use |
| --- | --- |
| `writeSuppliedDraft` (header lock first, reuse a live draft only if company, counterparty, currency equal) | unchanged for open-item targets; slice 3 lifts it to a `draftTarget` interface any first-party core implements |
| `recordSuppliedLines` / `open_item_supplied_lines` (sources [{entityId, recordId, revision}], use fences, issued, released) | unchanged; `supplier` = the generation's declaration ID; use fences empty |
| issue fence `openItem.lineSourceChanged` (source revision moved or archived, held FOR SHARE) | unchanged; it is what makes a stale draft unissuable |
| void releases supplied rows, the next generate re-drafts on current evidence | unchanged |
| idempotence key unique among live DRAFT lines only (s3b fix 7: supplementals after issue) | **changed**: among live DRAFT **and ISSUED** lines (key `(company, generation, source record, source line)`): a generated line is consumed by issue; only a void frees it |
| s3b refuses a credit-side or payable target | slice 2 admits credit-side receivable items (claim to credit note) |
| company = billed record's STORED company, never input | unchanged: target company = source's stored `legal_entity_id` |

## 2. The declaration

Optional v6 key `documentGenerations` (the `documentTaxes` / `openItemPostings` pattern; absent keeps every byte).
Entry: `{id, version, sourceEntityId, sourceLines?: {relationId}, targetEntityId, targetLines: {relationId},
operationId, counterparty: {sourceLinkFieldId}, currency: {sourceFieldId | constant}, header: [{from, to}],
lines: [{from, to}], gate: {stateFieldId, states[]}, consumes?: {quantityFieldId, cap: {fieldId}}}`.

- **Compile refusals** (`COMPILER_DOCUMENT_GENERATION_INVALID`): target is not a draft-capable declared document
  (open item with lines in slices 1-2; sales order from slice 3); a mapped pair whose value classes differ (money to
  money at equal or finer target scale only; a text to a link refused); a required target field or link not mapped
  and not core-written; a counterparty link whose type is not the target's counterparty type; a gate state that no
  transition enters; the operation is not the generation capability's humanRequired o1 effect with a get read-back
  on the source; a second generation with the same (source, target) pair; a target money field that is a tax or
  total field (core-owned); a source and target in different company-ownership classes.
- **Gate.** Generate refuses `generate.sourceNotReady` unless the source is in a gate state (job `done`, claim
  `approved`, blanket `active`). Issue re-reads the gate through the fence: a claim moved back to `review` refuses.

## 3. One transaction, confirmed

1. Prepare: input `{sourceRecordId, expectedRevision, lineIds?}`; company from the source's stored row; the grant binds
   input, release, principal, target type and the previewed draft digest (lines, amounts, counterparty).
2. Lock: source header FOR SHARE at the expected revision, source lines FOR SHARE ascending, then (consuming
   generations) the cap record FOR UPDATE, then the target core's order (header lock first, as s3b).
3. Review: lines not yet drafted (key absent among live draft or issued rows); a live draft of this generation for
   this source with equal company, counterparty, currency is reused; else a new draft (no number).
4. Write through the supply API, then the supplied rows after the receipt; a changed preview refuses
   `generate.previewChanged`. Nothing new to draft writes nothing (`generate.nothingToDraft`, visible).

## 4. Silent-harm risks (one discriminating red each)

1. **Double generation.** WO-221: labour 3.5 h x 95.00 = 332.50 + parts 140.00 = 472.50. A double click, a retry or
   a second person makes two drafts; both are issued: the customer owes 945.00. s3b's draft-only key would admit
   the second once the first is issued. Reds: the key over live drafts and issued rows; a raced pair; a gateway
   retry replays the stored receipt without re-entering SQL.
2. **Stale draft issued.** After generation the tech adds 1.0 h to WO-221; the draft still says 3.5 h; issue bills
   472.50, under by 95.00, unseen. Red: issue refuses `openItem.lineSourceChanged` on the source line's revision.
3. **Wrong company.** Source WO in company B, generated from a screen scoped to A and B; header keyed by the caller
   lands a 472.50 receivable in A while B's job shows it billed. Red: target company = stored source company.
4. **Over-credit.** Claim WC-9 approved at 380.00, then reopened and cut to 250.00 after the credit draft: issuing
   credits 130.00 too much. Red: the gate state and the claim's revision are both fenced at issue.
5. **Over-release.** Blanket BO-3: 1,000 units at 12.40. Two clerks release 600 each at once: 1,200 shipped and
   billed against a 1,000 contract, 2,480.00 beyond it. Red: cap record FOR UPDATE, remaining = cap - Σ live and
   issued released quantity, recomputed under the lock (a rebuildable sum, ADR-0065 shape), refusal
   `generate.capExceeded` in a two-session race.
6. **Tax dropped.** A generated line with no tax code on a taxed target issues untaxed: 13% HST on 472.50 = 61.43
   never charged. Red: with X1 a target that declares document tax refuses a generated line with no code; before
   X1, slice 1 admits only untaxed targets (refused at compile otherwise).
7. **Wider grant.** A tech who may read jobs but not create invoices generates one. Red: the gateway checks the
   target create permission and the source read permission; a missing either refuses.

## 5. Build slices (lane D, after X1; Critical: money)

| Slice | What the business gets | Numbers | Depends on |
| --- | --- | --- | --- |
| 1 · Job to invoice draft | Done work order becomes an untaxed invoice draft, one line per source line; key, fence, gate, preview | migration (supply key over issued; provisional next free); operation reader rung provisional 12 (DOCUMENT-POSTING 11) | s3b merged, OPEN-ITEM s2, G1 |
| 2 · Claim to credit note | Credit-side receivable target; claim gate fenced at issue | none expected | slice 1 |
| 3 · Release to sales order | `draftTarget` interface on the sales core; quantity consumption with a cap | migration (consumed sum) | slice 1; X27 for contract price |
| 4 · Taxed targets | Generated lines carry posting role and tax code | none | X1, TAX-2 |
| 5 · Customize member | `declareDocumentGeneration`, drafter text from the schema, evals (WO to invoice; claim to credit; negatives: "compute the total", generate into another company) | no rung if gated on 12 | G2 registry |
| 6 · Many to one | Several jobs of one customer into one draft | — | slice 4 |

Each slice: rule 24 controls per §4 item claimed; rule 21(c) proof listed in FIRST-TENANT-OWED.

## Questions for the design read

1. Key over live drafts AND issued lines (one-shot), unlike s3b's draft-only key: right for X5, with "supplemental"
   left to billing? Or should a generation declare `supplemental: true` to re-draft a changed source after issue?
2. Should a stale draft be withdrawn and re-drafted automatically on the next Generate (s3b's way), or only refuse at
   issue and let the person press Generate again (proposed: re-draft, as s3b, with the withdrawn line shown)?
3. Slice 3 lifts `writeSuppliedDraft` into a `draftTarget` interface for non-open-item cores: one interface, or a
   separate supply table per core (sales order lines are not open-item lines)?
4. Is the blanket cap a field on the blanket line (proposed) or a declared rebuildable sum owned by X27?
5. Does a generated draft need its own confirmation at issue beyond the issue grant, or does the generate grant
   (which previewed the exact lines) suffice when issue follows unchanged?
