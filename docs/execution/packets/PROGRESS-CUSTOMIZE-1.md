# PROGRESS-CUSTOMIZE-1 — Count linked lines and cap later work

Status: BUILT on 72215e4cc, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

Behavioral. No Critical path touched. No stops.

## Claims

1. A new tenant header lifecycle can count a decimal quantity in a chosen text unit through a required link to another company-owned line table. Applying and reversing use the selected actions. Archive and restore share the initial-state edit guard.
2. The owner can cap a count at a stored source quantity or at one count less another. A correction reduces an earlier count. The remaining reader includes later corrections as permission dependencies.
3. The approval describes the actual link, both line tables, quantity, source and target units, counted action, undo and cap from the normalized definition.
4. The fabrication example receives ten, returns two and bills five. Four is refused. Only one competing bill for three succeeds. Credit and reopening it change the remaining quantity from zero to two and back.

## Decisions

- The optional `declareLifecycle.progress` input uses the existing Customize schema and drafter. The compiler and P2P-2 engine still validate, authorize and lock each write. No release, contract version or SQL change.
- One consuming header per measure. The owner selects an earlier header to count or correct. IDs are deterministic, derived from the header. The caller supplies no reader, operation, permission or measure ID.
- The first version uses plain decimal and text fields. A required line link belongs to the same change that introduces its table. Existing counted records are never adopted into a new lifecycle.
- Astra found that the approval lost link, unit and quantity-limit distinctions and the ID slug confused different non-Latin action labels. Each reproduced before repair. A source field and a contributing type have distinct descriptions even if they share a label. Contributors are individually quoted. Apply and undo now match complete labels with Unicode normalization and whitespace folding.
- A contributor named `Shipment” minus “Customer return` produced the same approval as subtracting a return from a shipment. The renderer now doubles embedded curly quotes on every progress label so field and record names stay distinct from the surrounding words.
- The owner patch path, approval text and runtime query are exercised. No new form, visible remaining column or live-model task is claimed.

## Slices

- Two change sets in `test/fixtures/progress-customize.ts` assemble a sales chain and a fabrication chain from the shipped application without inserting engine declarations by hand.

## Controls

- The `progress-choice-` entries in `test/evidence/PROGRESS-CUSTOMIZE-1.expected-red.json` cover action identity and archive guard (1), returns, reductions and reader contributors (2), cap text, link, unit and table labels (3).
- `progress-choice-preview-quotes` removes quote escaping. It must make the same parent and two independently compiled invoice limits display the same approval digest (3).
- Claim 4 exercises the existing P2P-2 quantity, read and concurrency protections on owner declarations. The two concurrent calls check one success and one refusal. P2P-2 independently observes the SQL lock.

## Gates

- Typecheck, changed-file lint, formatting and 2,423 static controls passed.
- [First PG run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029135185) passed in 116.7 s, within the 135 s estimate on postgres-17. [Five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029139188) each failed and recovered as expected at cc56fddb8.
- [Owner PG and unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029850952) and [four additional controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029855609) passed at 67f320da4. The latter distinguish the link, unit, tables and complete action label.
- [The two cap preview controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49030257542) passed on cb6230abd, including the new same-name case. This revision changes only preview wording, tests and evidence from 67f320da4.
- At 2991140f6 all 11 chain tests, changed-file type diagnostics, lint, formatting and 2,424 static controls passed. [Cap and quote controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49037367202) cover the two renderer distinctions.
- All 121 local tests passed across the chain, binder, drafter gates, Press Law, sandbox boundary and reachability. Record fidelity reports historical issues in build mode. Full cumulative CI is pending.

## Test it yourself

1. Run `node --import tsx --test --test-name-pattern='owner line progress' test/unit/progress-chain.test.ts`. Expect six passes including different approvals for Authority and Backup and a rejected undeclared action.
2. With Docker available, run `node --import tsx --test test/postgres/progress-customize.test.ts`. Expect one pass covering claim 4 and a withheld result while one contributing grant is revoked.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PROGRESS-CUSTOMIZE-1","base":"72215e4ccce67146f5546a614e9e354413c41460","head":"2991140f68b7f376c2bd8d148beab96a8fff1ee1","changedPaths":["packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/progress.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","test/evidence/PROGRESS-CUSTOMIZE-1.expected-red.json","test/fixtures/progress-customize.ts","test/helpers/progress-chain-suite.ts","test/postgres/progress-customize.test.ts","test/unit/progress-chain.test.ts"],"symbols":[{"path":"packages/customization/src/apply/progress.ts","name":"countLifecycleLines"},{"path":"test/fixtures/progress-customize.ts","name":"ownerChain"}]}
```
