# DRAFTER-COVERAGE-DESIGN · Templates, automations and a "my" dashboard as generic Customize blocks the drafter can propose

Status: DESIGNED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `506750fd6`. Design note: `docs/design-notes/DRAFTER-COVERAGE.md`. LIGHT mode (owner 2026-12-10):
no separate design read; one code review after the build.

## Summary
(a) The drafter edits a document template as a structured `templateEdit` over listed targets, turned into the member
by the screen form's own builder (one sanitiser, two callers); a `terms` block (small text, own page) follows.
(b) Automations are declarative data (trigger, one condition, one action from a closed catalog of existing operations),
compiled by one pure function to the existing `saveWorkflow` draft; the engine is unchanged.
(c) A "my" dashboard is Today's cards over "mine" saved views (LIST-FILTERS-1), with an explicit unlinked state.

## Claims
- Every DRAFTER_EXCEPTIONS entry on `506750fd6` is listed with line, date, owner and plan (note section 5).
- No slice needs a migration; slice 2 needs one reader rung.
- What stays code-only is named with its reason (note section 3).

## Slices
1 template edit and retire by the drafter; 2 terms block; 3 automation compiler + drafter; 4 automation form;
5 "my" cards; 6 report cards for the viewer (after REPORTS-1 slice 3).

## Owner questions (recommended answers in note section 9)
Drafter and customer-linked templates (refuse); terms block shape (one block, last); v1 actions (one operation,
optional approval); where the automation source lives (body header); unlinked "my" card ("—").

## Test it yourself (after slice 1)
`node --import tsx --test test/unit/document-template-draft.test.ts`; ask the assistant "show the customer PO on
invoices" and read the previewed revision.
