# AI-BUILDER-PARITY-1 — one parity matrix between the visual builder and the AI drafter

Status: Built (merged at 282927774); integrated batch-241 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50240439658

Base `3071170a` (origin/claude/batch-240). Branch `packet/AI-BUILDER-PARITY-1`. No migration, no grant, no new change kind, no new drafter exception.

## Scope (what exists, what is missing, the slice)

- Exists: 66 change kinds; 60 drafter kinds, 6 frozen exceptions (`packages/customization/src/ai-draft-kinds.ts` `DRAFTER_EXCEPTIONS`). Most screen forms and the drafter already call the same builder (`ai-draft.ts` `convertMember`: draftLinkedStep, draftLineStock, draftRatePlanBinding, draftCalendarRevision, ...).
- Missing (the review's finding, made concrete): registered kinds with variations only the builder could produce. (1) The billing button: the screen calls `draftLineBilling` (`apps/web/src/customize-screen.ts` `submission.billMapping`); the drafter only the create-from button, and its guidance said "Billing lines onto an invoice is not available yet". (2) The Request files customer link: the screen calls `draftCustomerUploadLink`; the drafter only `draftCustomerLink`. (3) The contextual staff builder (`packages/postgres-provider/src/staff-field-preview.ts`): linked documents, charges, chains and customer receipts have no drafter path.
- Slice: a parity matrix enumerated from the builder's own option sets; close (1) and (2) by widening the existing kinds so the drafter calls the screen's own builders; record (3) as counted gaps.

## What changed

- `document-generation-draft.ts`: `DocumentGenerationDrafterInput` and `draftDocumentGenerationFromInput` — a listed billing key (`lineBillingKey`) goes to `draftLineBilling`, otherwise `draftDocumentGeneration`, by the screen's own rule.
- `customer-link.ts`: `CustomerLinkDrafterInput` and `draftCustomerLinkFromInput` — a files field named goes to `draftCustomerUploadLink`, otherwise `draftCustomerLink`, by the screen's own rule.
- `ai-draft.ts`: `convertMember` calls the two dispatchers; the prompt lists the billing keys (`targets.lineBilling`) and the upload choices (`targets.customerUploadTargets`), which `customizationTargets` already computed for the screen. `ai-draft-kinds.ts`: the two kinds' inputs and guidance.
- `test/unit/ai-builder-parity.test.ts`: the matrix. 76 variations: every `submission.kind` branch and `patchFromForm` case of the Customize screen (two split by the field the screen branches on), every staff-builder mode (`STAFF_FIELD_TYPES`, lines plus each of `STAFF_STOCK_PLANS`, invoice, stock limit, progress, charge, charge with receipt, chain, receipt, payable, refund) and the report page's two forms. Every one of the 66 kinds is a row, a named no-builder kind, or a frozen exception.

## The matrix today (printed by the test)

measured 12 (same canonical bytes from builder function and scripted drafter: addField form, addLink, addRecordType with link, lines and lifecycle, customer link view, decide and submitFiles, create-from button, billing button, staff plain field x4) · via 23 (drafter source calls the builder's own function, checked) · member 12 (drafter input is the member schema itself, checked) · unmeasured 9 · gap 16 · exception 4.

Gaps (16, asserted by name and count), one reason: the staff builder drafts them over the readable picker lists the trusted staff preview computes, and the drafter has neither a selection nor that trusted list. `staff document · lines`, `· stock` x8 (supply, demand, demandAndTake, demandAndTakeWithCost, receive, receiveAgainstLines, receiveAgainstSupply, receiveAgainstSupplyWithCost), `· invoice`, `· stockLimitLabel`, `· progressLabel`, `staff charge` (draftChargeRecord), `staff chargeWithReceipt` (draftReceiptPayable), `staff chain` (draftProgressChain), `staff receipt` (draftSettlement).

Unmeasured (9): the screen writes the member inline or with its own helper while the drafter has its own conversion: addAddressField, addDocumentField, addDocumentTemplateRevision, addMapPlacement, addRatio (the drafter has no ratio choice), declareLineFill, declareOpenItemPosting, guardMove, retireDocumentTemplate.

## Follow-ups (listed, not built)

1. Guided changeSet selection `linkedDocument` rebuilt with `draftLinkedDocument`, with a trusted readable list from the Customize service and a save against the offered generation (as `customerCreditRefund`); closes 12 gaps. Then charge, chain, receipt the same way (4).
2. Batch-241 merge: BUILDER-SUPPLIER-CONFIRM-1 made `customization-service.ts` pass `supplierReadable` beside `refundReadable`, so row `staff payable` (via) stands as `staff refund` does. Both lists reach the drafter only when a caller lends a `StaffGuidedDraftContext`; no app entry (composition-root, customize-screen, CLI) lends one yet.
3. Make the 9 unmeasured rows share one builder function, then mark them measured.
4. Discovery records still say `drafter: false` for S27 (rental, Request files) and S36b (rental, billing): one-line flips for their owners.

## Gates (run in lane)

typecheck green; eslint and prettier clean on touched files; unit: ai-builder-parity 19/19, plus 17 neighbouring drafter/form files 228/228, the five discovery files 326/326; `regen-shared --check` current; expected-red manifest validation OK (3881 entries); `test/evidence/AI-BUILDER-PARITY-1.expected-red.json` 3/3 reproduced red and restored (dropped matrix variation; billing button not through the builder; Request files link not through the builder). No PostgreSQL file added or touched.

## Test it yourself

1. Open Customize and ask the assistant: "Add a button on my work order that bills its lines onto a separate invoice draft." It proposes the same billing button the Customize form ("Billing button") would, with the same review and release.
2. Ask: "Send the customer a link to upload photos to this record." It proposes the same Request files link the Customize form would.
3. Ask it for something the contextual builder does when you add a field on a record (for example a request with lines that take stock): it still cannot, and the matrix lists that as a gap.

## Review

Review: production safe. Follow-up: the parity matrix is hand-typed and not exhaustive.
