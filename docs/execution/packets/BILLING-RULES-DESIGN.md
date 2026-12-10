# BILLING-RULES-DESIGN · progress billing, discounts, default charges, no-charge work and margin

Status: AMENDED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48463775794
Design only, no product code, no migration · tier: Critical (money) design · Critical paths touched: none · stops: none.
Base `origin/main` `506750fd6`; X5-DOCGEN-2 read on `origin/packet/X5-DOCGEN-2`. Note: `docs/design-notes/BILLING-RULES.md`.

## Summary
Owner ruling 2026-12-10: five gaps closed as generic Customize blocks (screen form + drafter). One member,
`declareBillingRules` (no charge, added charge with exemption, percent off), runs as a pure billing-domain stage between
a supplier's gross line and the draft, for both Billing Generate and X5 `bill`. Progress billing is a `schedule` kind of
X5's `bill.lines` (A12), with optional retainage as a due-later portion. Margin is a declared cost field on the line
plus a protected cost read. No posting plan or posting family changes; void's exact mirror (0083:282-286) reverses every
non-zero invoice. A settled 0.00 invoice cannot be voided on main (F1); slice 1 makes void accept it (A1).
Amended 2026-12-10: design read BUILD WITH AMENDMENTS A1-A12 folded (note §13 index), F1-F4 corrected.

## Claims (verified on `506750fd6`)
- Plan discounts exist per component (`canonical-model/src/billing.ts:77-94`); there is no all-lines or X5-line discount.
- Exemption today needs a whole customer table (`domain/src/billing/terms.ts:35-36`); zero charges are skipped
  (`billing-charge-set.ts:276`).
- Lines are never negative (executor :982, 0103:226-227, 0081:45); zero lines post nothing (0103:241, :252).
- A zero-total issue lands in `settled` (executor :1347) and void refuses non-`open` (:1728), so the `zeroTotal` void branch
  (0083:279-281) is unreachable on main (F1; A1 fixes in slice 1).
- Supplier IDs must match `northstar.<x>:capability.<y>` (0082:84); the charge supplier is `capability.rules_charge` (F2).
- No milestone, retainage or cost exists in code; X31 progress is quantity only (`progress-schema.ts:10-48`).

## Gates and controls (build lanes)
Twenty-six expected-red controls, C1-C26 (note §9): C1-C14 as designed, plus the read's: zero invoice voids (C15), fence
never sliced (C16), writers listed (C17), changed discount prices only new gross (C18), stages capped (C19), stage IDs
kept (C20), cap under a racing void (C21), rules never on stages (C22), charge held (C23), retainage (C24), cost read
(C25), taint over the release (C26).

## Slices
1 rules on Bill (after X5-DOCGEN-2 merges) · 2 rules on Generate · 3 added charges and exemption · 4 progress
schedule · 5 retainage · 6 margin (cost write owed by TIME-CLOCK slice 6). Each has a "Test it yourself" (note §10).

## Critical paths for the build
`db/migrations/**` (slices 1, 3, 5); money in `open-item-capability-executor.ts` (void, slice 1; holdback, slice 5),
`billing-generate.ts`, `docgen-bill.ts`. A read is recommended after slices 1, 2, 3, 4 and 5.

## Decisions (one line each)
- Rules are a billing-domain stage, not expressions and not a posting leg; X5 stays copy-only (X5 Q6 holds).
- Fixed order: no charge → added charge → percent off, compounding, rounded once half up.
- A rule-zeroed line is drafted at 0.00 and consumed (narrows X5 N6 for rule-zeroed lines only).
- Generate nets cumulatively only across live rows priced by the same steps; other rows' gross is excluded (A4).
- Stages are due by state membership; a rest stage is required; live stages never pass the contract (A2).
- Void accepts a settled 0.00 invoice with nothing applied (A1). Rules never touch stage rows (A3).
- Every field a rule reads joins the 12-cell fence; the rules digest joins `declaration_digest`.

## One-way doors and owner questions
Doors R1-R15 and fourteen owner questions with recommended answers: note §11-§12. The ones needing the accountant: a
discount account (R1) and GST timing on retainage (Q2, R12). The owner: who reads cost (Q12) and who may set a
price-setting field (Q14).

## Gates
`scripts/check-records.sh` (docs-only commit); CI covers the rest on push.
