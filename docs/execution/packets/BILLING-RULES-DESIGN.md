# BILLING-RULES-DESIGN · progress billing, discounts, default charges, no-charge work and margin

Status: DESIGNED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48463775794
Design only, no product code, no migration · tier: Critical (money) design · Critical paths touched: none · stops: none.
Base `origin/main` `506750fd6`; X5-DOCGEN-2 read on `origin/packet/X5-DOCGEN-2`. Note: `docs/design-notes/BILLING-RULES.md`.

## Summary
Owner ruling 2026-12-10: five gaps closed as generic Customize blocks (screen form + drafter). One member,
`declareBillingRules` (no charge, added charge with exemption, percent off), runs as a pure billing-domain stage between
a supplier's gross line and the draft, for both Billing Generate and X5 `bill`. Progress billing is a `schedule` kind of
X5's `bill.lines` (A12), with optional retainage as a due-later portion. Margin is a declared cost field on the line
plus existing derived values. No posting plan or posting family changes; void's exact mirror (0083:282-286) reverses
every amount.

## Claims (verified on `506750fd6`)
- Plan discounts exist per component (`canonical-model/src/billing.ts:77-94`); there is no all-lines or X5-line discount.
- Exemption today needs a whole customer table (`domain/src/billing/terms.ts:35-36`); zero charges are skipped
  (`billing-charge-set.ts:276`).
- Lines are never negative (executor :982, 0103:226-227, 0081:45); zero lines post nothing (0103:241, :252).
- No milestone, retainage or cost exists in code; X31 progress is quantity only (`progress-schema.ts:10-48`).

## Gates and controls (build lanes)
Fourteen expected-red controls, C1-C14 (note §9): one rounding; zero consumed; charge once across suppliers; read field
fences; rule edit re-drafts drafts only; cumulative Generate netting; exemption fenced; stages total the contract; stage
once; overbilled refuses; retainage leaves the journal alone; cost never invoiced; drafter has no numbers; replay.

## Slices
1 rules on Bill (after X5-DOCGEN-2 merges) · 2 rules on Generate · 3 added charges and exemption · 4 progress
schedule · 5 retainage · 6 margin (cost write owed by TIME-CLOCK slice 6). Each has a "Test it yourself" (note §10).

## Critical paths for the build
`db/migrations/**` (slices 1, 3, 5); money in `open-item-capability-executor.ts`, `billing-generate.ts`,
`docgen-bill.ts`. A read is recommended after slices 1, 2 and 4.

## Decisions (one line each)
- Rules are a billing-domain stage, not expressions and not a posting leg; X5 stays copy-only (X5 Q6 holds).
- Fixed order: no charge → added charge → percent off, compounding, rounded once half up.
- A rule-zeroed line is drafted at 0.00 and consumed (narrows X5 N6 for rule-zeroed lines only).
- Generate nets cumulatively per coverage key; a negative difference keeps refusing.
- Stages are due by state membership; exactly one "rest" stage absorbs contract changes.
- Every field a rule reads joins the 12-cell fence; the rules digest joins `declaration_digest`.

## One-way doors and owner questions
Doors R1-R6 and eleven owner questions with recommended answers: note §11-§12. The ones needing the accountant: a
discount account (R1) and GST timing on retainage (Q2).

## Gates
`scripts/check-records.sh` (docs-only commit); CI covers the rest on push.
