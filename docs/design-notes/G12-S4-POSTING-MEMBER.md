# G12 slice 4 · Declare how an open item posts and confirm the entry at issue

**Rule 17.** Rental shops, clinics and distributors can use the same Customize member to choose the counter roles for any issued receivable or payable and the same Issue task to see where the money goes, while the kernel owns amounts, sides, tax and recognition so a declaration cannot invent a second posting.

**Build order.** On lane P, landing B (0086), landing C (0087) and X2 (0088) land first. Source lines below are at `99d32becd` unless a ref is named.

1. Ship one Issue confirmation slice for posting and tax-only documents. Both need the same stored draft, revision, lines and human decision.
2. Then expose the member in Customize, including AI drafting and replay. Use OPEN-ITEM-1-s3 for the issuing type and Billing's supplied lines for the earned-rent proof on a fresh tenant.

Today only a test helper fetches the posting digest. A recompiled untaxed slice-1 package starts requiring it too.
The landing B review calls this a loud failure because the clerk gets `openItemPost.previewChanged` even when nothing moved.
TAX-2 separately requires a confirmed grand total but has no TypeScript caller for its preview. Close both through the shipped Record → Issue path.
Evidence in the missions workspace is at `G12-S2-TAXED-POST-review.result.txt:49–52`, `FIRST-TENANT-OWED.md:63` and `TAX-2-s2-review.result.txt:52`. The helper is `test/helpers/billing-drafts-world.ts:129`.

## What the owner can declare

Follow the add-only member in the parent G12 note, `origin/notes/G12-DOCUMENT-POST:docs/design-notes/G12-DOCUMENT-POST.md:39–66`.
Offer active, dated types already declared in `openItems` at an editable extension point. A receipt with an entered amount qualifies without lines.
The proposed strict patch has exactly these keys. Labels in the picker resolve to stable IDs before saving.

| Key | Value |
| --- | --- |
| `kind` | Literal `declareOpenItemPosting`. |
| `entity` | The target open-item entity ID. |
| `defaultRoleId` | One admitted counter role, e.g. `northstar.ledger:role.revenue`. |
| `allowedRoleIds` | 1–32 distinct role IDs, including the default. |
| `lineChoosesAccount` | Optional boolean, default false. True adds a stored text field on the item's own line entity and offers its allowed roles in the line editor. |

Append one `openItemPostings` entry with `{id, version: 1, openItemEntityId, counterRole: {defaultRoleId, allowedRoleIds, lineRoleFieldId?}}`.
Allocate the rule ID from the stable target ID and the optional field ID from the stable line entity and member identity. Refuse collisions. Renaming “Fee note” never changes either ID.
With the switch off, all lines or the entered receipt amount use the default. With it on, every manual or supplied line must carry an allowed role ID.
A blank damage-waiver line refuses instead of silently crediting rent. Suppliers already pass the role through `packages/postgres-provider/src/open-item-capability-executor.ts:1793–1799`.
Apply the field and declaration in one candidate. Follow `packages/customization/src/apply/document-tax.ts:29–67,143–180` and `origin/packet/OPEN-ITEM-1-s3:packages/customization/src/apply/open-item.ts:14–30`.

**Compile and refusal rules.** Use the existing binder for Customize, hand-authored packages and replay. Keep the diagnostic tied to the offending ID.

- Require the open item and its document date. Refuse a second rule on the same type, a reused rule ID, or any competing `documentPosting` or `postingRules` declaration on it.
- Reject unknown, control and tax counter roles, duplicate roles and a missing default in the allowed set. Payables also refuse `inventory_asset` and `cost_of_sales` pending inventory posting.
- A line choice needs a stored text field on this item's own lines. A line-less target, foreign field or wrong field type refuses. Unknown payload keys, account numbers, amount formulas and extra legs refuse.
- Direction and side come from the item. TAX-2 supplies the component amounts and recovery. Account resolution, including an unmapped component, is checked against the company's books at issue.

The released shapes and gates are in `packages/canonical-model/src/open-item-schema.ts:63–68,118–129` and `packages/canonical-model/src/open-item.ts:540–600`.
Customize writes definitions only. Issue posts through its own confirmed grant. The books operator separately uses `ledger_map_put` with `books_configure`, the stored company scope and expected map version.
The put checks the account's owner, kind and active status, increments the version and records the change. See `packages/postgres-provider/src/ledger-capability-executor.ts:111–121` and `db/migrations/0086_open_item_taxed_posting.sql:64–95`.

## What the clerk sees and confirms

1. **Prepare.** The Record's Issue action opens its Task. Its prepare route dispatches a proposed `openItem.issuePreview` query bound to the released issue operation. The only business input to the read is the record ID.
   The server derives tenant, environment, principal, release and fence from the request view, and company from the stored draft. Check scoped issue and record access before exposing any values.
   Read the header revision and live line IDs/revisions for `openItemLineSetDigest` in a consistent draft read. If either changes while preparing the preview, discard it and read again.
2. **Choose the preview from the binding.** For a mapped posting call `platform.open_item_post_preview(release, operation, record, storedCompany)` through the provider.
   SQL reads the released fields and computes the tax when declared. Its digest covers tenant, environment, company, entity, record, currency, accounting date, map version, disposition, full legs and total. Return that plan and its SQL-issued `postingDigest`.
   Use a trusted READ COMMITTED transaction for this call. First use may provision the company's books and map. Preview allocates no document number, consumes no issue grant and writes no entry.
   See `db/migrations/0087_open_item_payable_posting.sql:192–230`, `db/migrations/0071_ledger_journal_core.sql:234–237,252–255` and `packages/postgres-provider/src/request-context.ts:43–65`.
3. **Tax without posting.** In the same Task, call `platform.document_tax_preview` under the company's `document_tax_read` permission for a taxed item without a posting rule.
   Pass direction, effect and scale from the binding, and dates, currency, line codes, bases and exemptions from the stored draft. Show subtotal, each component and grand total. A denied read yields no figures or confirmation.
   A taxed posting uses the posting plan's total and legs under issue permission. This keeps the posting path usable by a clerk who can issue but cannot browse tax data.
   An untaxed, undeclared item keeps its ordinary amount confirmation. See `db/migrations/0085_document_tax_evidence.sql:182–188` and `packages/postgres-provider/src/open-item-capability-executor.ts:1033–1077`.
4. **Show the entry.** Resolve a code and name only for each returned account ID in the draft's company. Display the role, tax component, Dr or Cr and amount formatted from minor units in the document currency. Labels are for display only.
   Use the returned legs even if two components use the same account. For `booksNotStarted` or `zeroTotal`, show the reason no entry will be made and bind that disposition's digest.

For an earned FN in CAD, books started, **account map version 3**, the clerk sees rent 210.00 + GST 10.50 + PST 14.70 = **235.20**.

| Account | Component | Debit CAD | Credit CAD |
| --- | --- | ---: | ---: |
| 1100 Receivable | | 235.20 | |
| 4000 Revenue | | | 210.00 |
| 2100 GST payable | GST | | 10.50 |
| 2110 PST payable | BC PST | | 14.70 |

5. **Confirm and issue.** Build the grant input from the displayed preview. It carries `recordId`, `expectedRevision`, `arguments.total`, `arguments.lineSetDigest` when lined, and `arguments.postingDigest` when mapped.
   The generic transition currently builds only record ID and revision. Give Issue a binding-specific input builder and preserve its prepared arguments across both submits. See `apps/web/src/surface-runtime.ts:2987–2994`.
   “Confirm issue” submits that same input and grant with the issue idempotency key. Closing the Task dispatches nothing. Extend the existing grant and invoke steps in `apps/web/src/surface-runtime.ts:1955–1987,3331–3349`.
   The executor verifies the grant against the input, attests the whole input and consumes the grant once. Within the issue transaction it checks revision, lines and total, assesses tax, numbers the FN and calls the poster.
   SQL rebuilds the plan under lock and compares `g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest'`. Only a match posts those four legs.
   See `packages/postgres-provider/src/open-item-capability-executor.ts:325–345,515–543,567–575,602–625,923–967`, `db/migrations/0086_open_item_taxed_posting.sql:340–346` and `db/migrations/0087_open_item_payable_posting.sql:311–319`.
6. **If the books changed.** Suppose Finance remaps revenue from 4000 to 4050 at version 4 before the clerk confirms. The total is still 235.20. Missing or stale digest refuses `openItemPost.previewChanged` in SQL.
   The refusal rolls back the number, assessment and posting. Show “The posting changed”, discard the prepared grant, fetch the new four legs and map version, and require another click. Keep the original digest until that new review.
   This is amendment 3 in `G12-S2S3-design-read.result.txt:21–24`. The exact FN legs are pinned in `test/postgres/open-item-taxed-posting.test.ts:379–408`.

**Earned rent only.** The ruling on amendment 8 preserves ADR-0093 §1. January rent of 300.00 on a December 28 FN cannot become December revenue. Show the named issue refusal and leave the FN in draft.
Landing B tests each live supplied line's immutable `earned_through` against the stored document date. A missing date also refuses `openItemPost.unearnedSuppliedLine`. Advance billing awaits deferral.
See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:23–29`, `G12-design-read.result.txt:40–42` and `db/migrations/0086_open_item_taxed_posting.sql:304–307`.

## Drafter, replay and reader contracts

**Rule 12.** Register the strict member in the parser, change sets and drafter registry. Generate its tool description, keys, limits and options from the same schema. Offer the eligible types and counter roles by ID.
The fail-closed test compares `CUSTOMIZATION_PATCH_KINDS` with what the tool offers and describes. A missing kind needs a dated, named exception. Ship this member with coverage.
See `packages/customization/src/ai-draft-kinds.ts:51–55,447–462`, `test/unit/customization-ai-draft-slice2.test.ts:85–115` and the missions charter `charters/MIGRATION-RULE.md:52–55`.

Add six scored AI-BUILD-1 cases beside `OPEN_ITEM_CASES` in `origin/packet/OPEN-ITEM-1-s3:test/agent/build-eval-cases.ts:1974–2023` (imported as `.js`). Include them in live `BUILD_CASES`.

- Earned rental invoice → revenue. Line-less customer receipt → Dr undeposited funds, Cr receivable. Registered supplier bill, 100.00 + 5.00 GST → Dr expense 100.00, Dr GST recoverable 5.00, Cr payable 105.00.
- Refuse “use receivable as the counter”, “add a second posting to this invoice” and “post the subtotal and the lines”. Score the compiled choices for positives and the absence of any applied patch for negatives. See `test/unit/customization-ai-draft-gates.test.ts:33–46`.

**Replay (ADR-0085 A20).** Add the kind to the independent `UPGRADE_PATCH_KINDS` allowlist, including ordered change-set replay. Persist target, rule, role and optional field IDs. Keep labels out of the choice digest.
Verify the exact digest on the authoring base. On a new base check live IDs, field ownership/type and role contracts structurally. Name the ID on a retired target or generated-field collision. Skip validation of retired members.
With the member active, then again after retirement through release rollback, add a field, arrange the list and replay a base relabel. Both compile. A same-label replacement with a new target ID must conflict while active.
See `docs/decisions/ADR-0085-platform-upgrades-for-customized-tenants.md:35–45`, `packages/customization/src/upgrade-diagnostics.ts:10–38` and `test/unit/customization-upgrade.test.ts:964–985`.

**Reader floors (rule 13).** The member emits existing v6 keys. Floor 15 retains the original untaxed receivable issue/v1 contract. Recompilation selects 16 for mapped receivables and 17 for posted payables.
Although the two landings are sometimes called v2/v3, both floors 16 and 17 emit `openItem.issue/v2` on this branch. Select by the released binding. Floor 15 continues without a posting digest.
See `packages/canonical-model/src/open-item.ts:59–62,89–115,947–952` and `packages/compiler/src/projections.ts:383–395`.
Emit the new issue-preview binding in the **query catalog** only where used. Its provisional reader is **9** (8 + 1). The member, existing issue input and Task need no new operation, surface or stored-definition key.
For a retained pre-9 query catalog, the Task calls the same governed provider from the active v2 issue binding. At query floor 9, a missing declared preview is a release error. Verify the retained route and a recompiled untaxed FN. An actual query-8 reader must refuse the new release by name and answer a query on a supported release.
See `packages/canonical-model/src/reader-rungs.ts:156–180,193–196`, `packages/canonical-model/src/booking.ts:19–26` and `charters/MIGRATION-RULE.md:56,102`. Recheck top + 1 at merge. The preceding-binary proof is owed before first tenant.

## Silent harm and one red for each

| What could go wrong | Single change that must turn the check red |
| --- | --- |
| The clerk approves 4000 but 4050 gets credited. | Remove the SQL digest comparison alone. Confirm the old version-3 preview after the remap. The test requires a refusal, a draft FN and no journal entry. |
| Both taxes appear as GST on screen although the journal is correct. | Group the display by role alone. Compare the actual four displayed account/qualifier/side/amount rows with the persisted FN entry. The separate PST row disappears. |
| A clerk in A sees company B's accounts and amounts. | Remove only the SQL preview's issue-permission check. Call it directly as A's clerk with B's company and valid draft IDs. It must return no plan. At the Task, denied and missing records both read “Unavailable”. |
| A damage fee quietly becomes rent. | Substitute the default for a blank declared line role. Preview and issue a manual damage line with that field blank. Expect `openItemPost.lineRoleInvalid` and no entry. |
| A bill overstates expense by the recoverable GST. | Fold all input tax into cost in the shared planner. Assert the bill's persisted Dr expense 100.00 and Dr GST recoverable 5.00 separately. A balance check alone passes. |
| An advance crosses the fiscal year as earned income. | Remove the earned-through comparison. Confirm the January 300.00 example with a valid digest on Dec 28. The test requires an unissued FN and zero December revenue. |
| A second rule acquires the right to post the same invoice. | Remove the binder's same-type posting-owner check. Compile an FN with both the member and a separate document posting. The candidate must refuse before activation. |
| An issuer can change where the next invoice posts. | Bypass only the map put's books-permission check. Send a correctly formed map put as an issue-only clerk through the guarded SQL entry with its own attested input. Assert that the map version and binding stay unchanged. |

**Test it yourself after build.** On a fresh tenant with a mapped CAD chart, use Customize to declare revenue on the earned fee-note type, publish, generate the FN and open Issue. Match the four rows above. Change the revenue mapping in Books in another session, confirm the old preview, then confirm the replacement and inspect the one posted entry.

## Questions for the design read

1. Do posting and tax-only previews belong in the same slice? Recommend one Issue task before the member ships, with the posting plan authoritative for a mapped issue and TAX-2's guarded preview for a tax-only issue.
2. Where should the preview contract live? Recommend query reader 9 for a new compiled query, with the same provider reachable from retained issue bindings so an untaxed recompile stays issuable.
3. What does “line chooses its account” allow? Recommend an allowed-role picker backed by the generated text field. The books operator owns the actual account map, and a blank selected-line role refuses.
4. Can a stale confirmation proceed when the total stays the same? Recommend showing the replacement account rows and requiring fresh confirmation even for a map-only change.
