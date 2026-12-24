# PAIRS-FIX-1 — Two parts go together whichever an owner adds first; where they cannot, the sentence says which two and what to do

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Branch `packet/PAIRS-FIX-1` from `packet/BATCH-263` fe176fb12, with `packet/PAIRS-1` 0a8c70cf6 merged: its list was the red. Critical by path: migration 0287. No permission, grant, account, change kind or reader rung.

## Start
- **Exists:** the stock setting derived again when stages are ADDED; `raises` in `progress.ts`; clocked time and prices that ask for an account; the words of `lineStockApprovalProblem`.
- **Missing:** the same connections in the other order or on the neighbouring form.
- **Slice:** 1, 4, 5, 6 and 3 of [the list](PAIRS-1-list.md), then the sentences.

## The two figures
| Of 9,591 pairs in both orders | Before | After |
|---|---|---|
| Refused without a clear sentence | 290 | **0** |
| Refused although the other way round works | 101 | **7**, each for a named reason |

560 refused orders are 347: 216 opened, and 3 that PAIRS-1 took for working were found refused. The seven stand in the list and in `part-pairs.test.ts`.

## What changed
1. **Stock, then stages** (florist, machine shop). `declareLifecycle` derives the stock setting again. Both orders give the same design, compared whole.
2. **Approval of edits, then a button or price** (builder, studio). The new action is a copy of Edit without its approval. Edit keeps it.
3. **Approval on an order that takes stock** (workshop, clinic). The form asks in which stages Take works, with nothing chosen. Approval and answer are one change set; the approver reads both; both go live or neither.
4. **Bill lines that choose their account** (garage, print shop). "Bill lines" and "Bill what was taken" ask for one of the accounts the bill allows. Form, assistant and approver's text say it.
5. **Deliveries counted per line** (tent hirer, wholesaler). Bookings, price publishing, charges, billing buttons, clock and log stand beside counting, by name, on the order side only.
6. **Sentences.** `refused-words.ts` says the engines' rules in words, with the names; the rules themselves stay for tests and logs. A compiler refusal is shown as its sentence, its record under "Technical details". The step form says what is not in its list and why.

**Why there is a migration, though the design said none:** staff review shows a change without storage only when 0235 lists its exact shape, so the pair of (3) could be saved but not sent. 0287 adds that one shape: an approval put on, without a named approver, and the stages of the same record. It grants nothing. Naming the approver is a second change; the form says so.

## Claims
1. The ordered quantity never goes below what was delivered, whatever stands beside the count; two deliveries at once never exceed it.
2. Each part does to books, stock and bookings what it does alone, to the cent and the piece, and all of it is taken back. The bill is on the account that was chosen.
3. The same bill pressed by two at once is one bill; the same log press twice is one entry. A delivery of another company cannot name the order.
4. Stock does not leave before the approval unless a person said so and the approver read it.
5. A reviewer is shown only the exact pair; seven altered ones are not shown.
6. A slip prepared before the stages existed is neither lost nor taken twice, through a rollback and the same change again.
7. An app without these parts keeps its bytes.

## Controls (`test/evidence/PAIRS-FIX-1.expected-red.json`)
Eight, all red and restored here by the repository's runner:
- `pairs-fix-unnamed-writer-refused`, `pairs-fix-delivery-side-closed` -> claim 1. `pairs-fix-account-never-guessed`, `pairs-fix-account-on-the-books` (PostgreSQL) -> claim 2. `pairs-fix-edit-keeps-approval`, `pairs-fix-early-take-said` -> claim 4. `pairs-fix-reviewed-pair-exact` (PostgreSQL) -> claim 5. `pairs-fix-stages-restate-stock` -> claim 6.
- Older ones that follow their lines, run red and restored: `admit-only-listed-kinds`, `admit-approval-shape-sql` (0272 now), `storage-change-prepared-without-storage`, `taken-line-total-listed`, `pairs-lost-connection-named`.

## Gates (Node 22.22.2, PostgreSQL 16)
- Own PostgreSQL files: `pairs-fix` 5/0 (database 143 MB), `pairs-fix-rollback` 1/0 (through Customize's service), `pairs-fix-approval` 1/0 (clicked in a browser).
- Neighbours on PostgreSQL, none failed: part-pairs 43, part-pairs-order 5, progress-customize 1, progress-quantity 21, progress-chain-release 3, line-host 11, line-host-clicks 1, bill-stages 22, bill-taken-drafts 1, builder-line-billing 4, staff-approval-draft 1, staff-review-requests 1, owner-clicks-approval-form 1.
- `pairs-fix` 13/0; the ratchet at the final code: `part-pairs` 100, `-1` 68, `-2` 67, `-3` to `-6` 66 each, none failed.
- Unit, compiler, agent, integration and architecture suites whole, 488 files, during the review round; 14 files next to the last changes again at the final code. Three that ran out of time beside other work, or met this record uncommitted, are green alone.
- **Release bytes:** the shipped application compiles to its committed release. The test company alone and ten designs of up to 44 parts give the same release manifest with the code of PAIRS-1 and with this one.
- Typecheck, eslint, prettier, `regen-shared --check`, `check-expected-red` (6283 entries), boundaries: clean. Schema snapshot: one line.
- **Red, for the integrator:** `test-reachability`, "one bounded download" (PAIRS-1 has it too; shards 303 to 305 are new, pack again).
- **Red only in this sandbox:** `dependency-boundaries` 3 and `repository-hygiene` 1 (no Docker), `test-lock-observability` 2 (runs as root), `performance-budget` 1 (idle CPU 89 % where 90 % is asked, no budget missed).

## Not verified
Full CI. The account question of the billing button was not clicked in a browser: its page and its change are tested, the approval form is clicked. Three parts that fail only together would show only where a design holds them.

## Open points
- **Take in an end stage.** An order that takes stock in every stage does so when Done or Cancelled too, as it always did when the stages came first. Not changed here.
- **An older runtime** refuses to load a design with counting and one of the named writers together (`PROGRESS_PROJECTION_CONTRACT_MISMATCH`). Tried with the code of PAIRS-1 on such a design: refused. It fails closed, with no rung.
- Prices can be published on an agreed order whose edits need an approval, when the price came before the stages. That was so before.
- Tax and customer links stay the owner's (list 1.2, 1.7), and so does the silent posting gap (list 3.1).

## Decisions
- The pair parts answer a question the form asks (the account, always the one that is not the default). They do not answer the one about Take: 71 such orders count as refused with a clear sentence.
- A control of PAIRS-1 and four older ones follow their lines. Tests of LINE-HOST-1 and the block matrix now say that a counted order takes a clock and a log.
- `part-pairs-world.ts` dated bills by the UTC day: red every evening in Edmonton. It uses the company's day now.

## Test it yourself
1. In a test company make Orders with lines and a stock item; let the lines take stock; then add stages. It works now.
2. Customize, "Approval of a move", Orders: Agree. The form asks where Take works. Answer, save, send, and read both sentences on Decisions.
3. `node --import tsx --test test/unit/pairs-fix.test.ts`: 13 pass in under a minute.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PAIRS-FIX-1", "base": "fe176fb1272ca6c3735c1b32708037e89b5351ad", "head": "be8a8e557346785a1e2071db22f73b05914788d5", "changedPaths": [".github/workflows/ci.yml", ".prettierignore", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/staff-approval-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0272_staff_review_approval_with_stock.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/line-stock.ts", "packages/canonical-model/src/progress.ts", "packages/compiler/src/compiler.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/billing-binding.ts", "packages/customization/src/apply/document-generation.ts", "packages/customization/src/apply/lifecycle.ts", "packages/customization/src/candidate.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/index.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/linked-step.ts", "packages/customization/src/move-approval-draft.ts", "packages/customization/src/refused-words.ts", "packages/customization/src/time-clock.ts", "packages/customization/src/work-log.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/staff-approval-draft.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/APPROVAL-FORM-2.expected-red.json", "test/evidence/BILL-TAKEN-1.expected-red.json", "test/evidence/PAIRS-1.expected-red.json", "test/evidence/PAIRS-FIX-1.expected-red.json", "test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json", "test/helpers/block-pairs.ts", "test/helpers/part-pairs-company.ts", "test/helpers/part-pairs-generate.ts", "test/helpers/part-pairs-parts.ts", "test/helpers/part-pairs-run.ts", "test/helpers/part-pairs-sets.ts", "test/helpers/part-pairs-suite.ts", "test/helpers/part-pairs-world.ts", "test/helpers/part-pairs.json", "test/helpers/reachability-producers.ts", "test/helpers/unit-part-seconds.json", "test/postgres/pairs-fix-approval.test.ts", "test/postgres/pairs-fix-rollback.test.ts", "test/postgres/pairs-fix.test.ts", "test/postgres/part-pairs-order.test.ts", "test/postgres/part-pairs.test.ts", "test/unit/line-hours-words.test.ts", "test/unit/pairs-fix.test.ts", "test/unit/part-pairs-1.test.ts", "test/unit/part-pairs-2.test.ts", "test/unit/part-pairs-3.test.ts", "test/unit/part-pairs-4.test.ts", "test/unit/part-pairs-5.test.ts", "test/unit/part-pairs-6.test.ts", "test/unit/part-pairs.test.ts", "test/unit/progress-binder.test.ts"], "symbols": [{"path": "packages/customization/src/refused-words.ts", "name": "plainWords"}, {"path": "packages/customization/src/move-approval-draft.ts", "name": "moveApprovalStockQuestion"}, {"path": "packages/canonical-model/src/progress.ts", "name": "countingTypes"}]}
```
