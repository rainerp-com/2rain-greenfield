# BILLING-1 s3b · A period charge becomes invoice draft lines on a declared receivable type (gap G9)

Status: built in build mode (rule 24); Critical (money). Branch `packet/BILLING-1-s3b`, cut from main c682adf1e plus G1-ENGINE-ROLE-BINDING 1672a3c6f, with origin/main merged once (957e89650). Design note `docs/design-notes/BILLING-1-s3b.md`; ONE design read (Fable standing in for Mythos, `/home/rvham/2rain-missions/BILLING-1-s3b-design-read.result.txt`: PROCEED with fixes 1-7), applied before the Generate executor was written, with the orchestrator's rulings on findings 8-10 and Q1 (note section 11). Surface reader rung 65 (`BILLING_DRAFT_READER`). Migration reserved 0082, on the branch as `0080_open_item_supplied_lines.sql` because the loader refuses gaps (main ends at 0079): the integrator renumbers at merge. No operation floor.

Tip: TIP_PENDING. Evidence: EVIDENCE_PENDING.

**What changed.**
- `bindings.drafts {generateOperationId, documentEntityId}` on a plan binds Generate charges to a DECLARED receivable, debit-side open-item type with lines (compile refusals in `billingDraftProblem`).
- Generate charges (`packages/postgres-provider/src/billing-generate.ts`, registered at product assembly): coverage row created and locked, review against coverage, lines written through the open-item core's supply API, sources held FOR SHARE and the use cursor compared, then the core's supplied rows and Billing's charge set after the receipt.
- The charge-set rules are pure (`packages/canonical-model/src/billing-charge-set.ts`, moved out of the domain so generic code adds no domain import): live coverage, stale drafts, labels, supplements, draft reuse, unknown plans.
- The open-item core (engine-neutral): the supplied-line issue fence, issue marks exactly the issued set, void releases, and the supply API.
- ADR-0083 amended (finding 8: a released period is re-billed under its own label).

**Rule 17.** (a) Any billing enrollment drafts its due charges as lines of any declared receivable type through the core; the core issues, numbers, voids and fences. (b) Unchanged users: rental rent, subscriptions, service contracts on any G1-bound record type. (c) Narrower: one service per draft; no adjustment operation (a person may add a line); a negative difference refuses by name (credit is s4a); no credit hold; no Customize member (G2); arrears-source plans only (a stateless `quote` plan refuses Generate); a periodMeter record bills one cycle per reading pair.

**Narrow, disclosed.** The idempotence key lives once, on the supplied row (draft lines only); billing lines carry no status of their own. A wrong price on a never-issued draft is not fixed by a new table (pins are carried). A next-period line that absorbs a correction is not a supplement.

**Rule 21(c).** No preceding-binary proof; FIRST-TENANT-OWED.md row added.

**Controls (rule 24.4).** `test/evidence/BILLING-1-s3b.expected-red.json`: seven silent-harm entries (re-review of the last cycle, issued lines keep counting, the use cursor in the fence, pins per customer, draft reuse per counterparty, the issue fence, void release). Five are pure (integration), two PostgreSQL.

**Review focus.** Double billing on re-run, void and supplemental; a lost period after the last cycle; the wrong customer, company or document type; re-pricing a billed period; the fence bypass (record revision, parent, use cursor, hand edits).

**Owed before first tenant.** The rung-65 preceding-binary proof; the migration renumber; a Customize member for the binding (G2); per-line tax codes (TAX-2 seam: the charge line's `tax_classification`).

**Test it yourself.** Read `test/postgres/billing-drafts.test.ts`: an agreement started three days ago at CAD 30 a day, weekly in advance. Generate drafts 210.00 once; a re-run adds nothing; setting the end to yesterday fences the draft (issue refused) until Generate re-drafts 60.00, which issues as FN-000001; a void bills 60.00 again on a new draft, once; a hand-added 25.00 line issues with it and never counts as coverage.
