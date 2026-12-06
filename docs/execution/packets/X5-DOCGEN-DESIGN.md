# X5-DOCGEN-DESIGN — one record raises another, and its lines join the open invoice

Status: DESIGNED
CI tier: pending quick
Design only, no product code · tier: docs · Critical paths touched: none · stops: none.
Base `origin/main` `54d9b5eb5`. Design note: `docs/design-notes/X5-DOCGEN.md`.

## Summary
Audit row S36 (`RENTAL-CUSTOMIZE-GAPS.md`) needs a new block: no member on main creates a record of one type from
another (`addRecordTemplateBindingRevision` copies within one type; `saveWorkflow` is an unproven code escape), and
Billing's Generate drafts one plan's charges and reuses only drafts holding its own lines (`billing-generate.ts:529-543`).
Two members: `declareDocumentGeneration` (`create`: record → record; `bill`: source lines → supplied lines of a declared
receivable through the open-item supply API) and `declareDraftGathering` (a document property: every supplier drafts
onto the one live draft per company, counterparty, currency and linked record). `bindRatePlan` is unchanged; Generate
only learns the gathered draft.

## Claims
1. S36 is not covered by any existing member (note, verdict paragraph).
2. Generated lines reach the ledger only through the open-item core: supply API, issue fence, M83 posting (§3).
3. A generated line is consumed once among live drafts and issued items, by a database index (§5, D4).
4. Rent (Billing) and repair lines (X5) land on one invoice in either order and under a race (§3 step 4, D8).
5. Company is the source's stored company; grants are dedicated copies; `bill` is `humanRequired` (§4).
6. Each slice carries its drafter choice draft; no drafter exception (§4).

## Slices
1 Raise (engines-manifest row, Critical) · 2 Bill (one partial unique index, Critical) · 3 Gather (open-item reader rung;
Billing Generate's draft choice) · 4 later (credit side, role field, X2 auto-run, caps, sales-order target).
Acceptance D1-D14: note §8. Depends: BILLING-BINDINGS 1a before slice 2; CUSTOMIZE-LINK-LATER eases authoring.

## Decisions (one line each)
- Gathering lives on the document, not on a supplier, so Billing and X5 cannot pick different drafts.
- Amounts are copied, never computed (X12 derived values do arithmetic).
- Counterparty mismatch with the gathered draft refuses; it never silently splits into a second invoice.
- No timing rule in code: each business decides when it presses Generate/Bill and when it issues.
- Owner questions 1-8 carry recommendations (note §10); none blocks slice 1.

## Gates
`scripts/check-records.sh` (docs-only commit); CI covers the rest on push.
