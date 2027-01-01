# COPY-LEFT-1 copies the remaining quantity into a new draft

Status: BUILT. Further read of the unit repair follows.
CI tier: pull request
- A button creates a record with the amount each line still needs. Order 20 and receive 12. If every new arrival counts immediately, the next draft receives 8. Press again and nothing is made.
- The press reads a total of linked records or a figure made from totals. A missing value stops the press. Someone who cannot see everything the figure counts gets no number, line reference or hint that the value is missing.
- A type that already holds records can gain totals and figures worked out when viewed. Existing records still prevent a change that would affect a value saved on them.
- One Customize change can add a stage and then a button that makes a record.

**General blocks.** Companies build this in Customize with buttons, stages and totals of linked records. Tests use made-up wishes and crates. The choice is called “Worked out at the press”.
**Branch.** `packet/COPY-LEFT-1` includes `packet/BATCH-307` at `955b5576ec`. Critical areas are quantities on stock papers, approval and activation over records, and the visibility of figures. No new database object, permission, login, change kind or package.

## Decisions
- `shortfall-total.ts` checks the form, change and compiler. Sums, counts and figures made of them must agree in kind and unit and fit the destination scale. Money, time, date windows, TODAY, minima and maxima are excluded.
- `shortfallLink` links the new line to its source. A repeatable button needs a figure that adds the destination field, checked by `shortfallCountsProblem`. The first click test exposed a missing link that let the second press take the same quantity.
- `readFigureOf` reads the figure as on the page. `linesAsTheyStand` compares it again under the lock for this source. A changed figure stops the second press. Replaying the same press returns its receipt.
- `seesWhatIsLeft` checks access before reporting a copied line's first problem. Withheld totals and totals restricted to somebody's own records both prevent copying.
- When `extendLifecycle` adds a stage, the lifecycle replaces the old field baked into the design. The old field duplicated what the stages already specified.
- ADR-0094 allows totals worked out when viewed. `heldByARecord` prevents changes on a populated type if a saved value depends on a changed total, through any number of figures. Approval and the swap both check.
- In the starter, “List price” and “Billed and open” leave an existing order's currency alone. “The bill comes first” already worked over saved arrivals.

## Evidence and review
- The first independent review requested a repair to `6ca6839d08` in `reviews/COPY-LEFT-1-1.md`. At `7872b763c2` the test presses the very same line before and after the manager loses access to the records counted. The manager sees why the total is missing only before access is revoked.
- Before that repair, PostgreSQL covered `copy-left-press`, `copy-left-goes-live`, `copy-left-starter`, `docgen-raise`, `document-from-source`, `derived-chains-customize`, `line-pricing-posting` and `totals-rule-size`. The browser test `copy-left-clicks` made the button in Customize and pressed it twice.
- Prior checks passed for the production build, both type checks, lint, formatting, generated files, the four `copy-left` unit cases and `stage-and-button`. The last one originally failed with `CANON_STATE_FIELD_COLLISION`. Related forms, design, permissions, starters and totals tests also passed.
- The earlier controls exposed duplicate copying, a hidden figure, a missing value treated as zero, a saved dependency overlooked, a missing link and a field omitted from its total. Each was restored. The new `cl-problem-before-visibility` puts the line refusal back before access is checked.
- The full browser and database suites have not run on this branch.
- Independent review accepted the repair at `7872b763c2`. Formatting was checked and all 10,413 controls named live text. Run 53109779007 passed all seven PostgreSQL press tests.
- Run 53109784248 reproduced and restored `cl-figure-told`, `cl-no-value-is-nothing` and `cl-problem-before-visibility`. The new control failed only the intended permission test. After restoration all seven cases passed.
- The record check resolved 27 paths and four symbols, with the existing duplicate `BILLING-RULES-REDO-1` in the ledger. Build and type checks on the repaired code are due at the join.

## Limits found in review
- The quantity needed must be stored on the line. A person should inspect the draft. The source lock cannot stop a concurrent manual change to a linked record.
- A conditional total may omit the fresh draft, so the next press could copy the same remainder. The form warns about this. The approval wording still needs that qualification.
- For a press on many linked records, the visibility check samples one line. If that record is hidden, it can refuse the group instead of reporting skipped records.
- An overflow can be described as an empty input. Where two links could count a new line, the form cannot choose between them and a hand-written change can choose the wrong one.
- Values written at save time stay as issued.

## Test it yourself
1. Make Wishes with Wanted on each line, and Crates with Came and a link to the wish line. On each wish line add the sum of Came over its crate lines.
2. In Customize add a button on Wishes that makes a Crate. Copy lines with Wanted as the need, the sum as what it has, and Came as the destination for the difference. Let every press make another crate.
3. Enter a wish for 20 and a crate for 12. Press to get 8. Press again and check that there is no further crate.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "COPY-LEFT-1", "base": "955b5576ec2e9ae949fc7033c39dcf6bdad38011", "head": "7872b763c2af4b96d781d19363077d8c644e1ab1",
 "changedPaths": [
  ".github/workflows/ci.yml", "apps/web/release/starters.json", "apps/web/src/customize-screen.ts", "package.json", "packages/canonical-model/src/document-generation-schema.ts",
  "packages/canonical-model/src/document-generation.ts", "packages/canonical-model/src/shortfall-total.ts", "packages/customization/src/apply/lifecycle.ts", "packages/customization/src/document-generation-draft.ts", "packages/customization/src/render.ts",
  "packages/domain/src/starters/trade-steps.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/derived-value-admission.ts", "packages/postgres-provider/src/docgen-capability-executor.ts", "packages/postgres-provider/src/docgen-copied-lines.ts",
  "packages/postgres-provider/src/module-runtime-interpreter.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/COPY-LEFT-1.expected-red.json", "test/helpers/copy-left-design.ts",
  "test/helpers/reachability-producers.ts", "test/postgres/copy-left-clicks.test.ts", "test/postgres/copy-left-goes-live.test.ts", "test/postgres/copy-left-press.test.ts", "test/postgres/copy-left-starter.test.ts",
  "test/unit/copy-left.test.ts", "test/unit/stage-and-button.test.ts"
 ],
 "symbols": [
  {"path": "packages/canonical-model/src/shortfall-total.ts", "name": "shortfallCountsProblem"},
  {"path": "packages/postgres-provider/src/docgen-copied-lines.ts", "name": "seesWhatIsLeft"},
  {"path": "packages/postgres-provider/src/docgen-capability-executor.ts", "name": "docgenExecutor"},
  {"path": "packages/postgres-provider/src/derived-value-admission.ts", "name": "heldByARecord"}
 ]}
```

## Units of a calculated result

For 20 kg ordered and 12 received, the fraction received is 0.60. It cannot
be subtracted from 20 kg. Both the form and the change check the unit the
compiler gives the whole calculation. A count has no unit either. The example
failed before the repair. All five copy cases passed with it in place.
