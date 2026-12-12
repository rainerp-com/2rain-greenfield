# PROGRESS-CUSTOMIZE-1 — Count linked lines and cap later work

Status: BUILT on 72215e4cc, awaiting integrated CI
CI tier: pending full

Behavioral. No Critical path touched. No stops.

## Claims

1. A new tenant header lifecycle can count a decimal and text unit through a required link to another company-owned line table. Applying and reversing use the selected actions. Archive and restore share the initial-state edit guard.
2. The owner can cap a count at a stored source quantity, at a previous count less another, or give quantity back to a count. The remaining reader includes later corrections as permission dependencies.
3. The approval describes the actual link, both line tables, quantity, source and target units, counted action, undo and cap from the normalized definition.
4. The fabrication example receives ten, returns two and bills five. Four is refused. Only one competing bill for three succeeds. Credit and reopening it change the remaining quantity from zero to two and back.

## Decisions

- The optional `declareLifecycle.progress` input uses the existing Customize schema and drafter. The compiler and P2P-2 engine still validate, authorize and lock each write. No release, contract version or SQL change.
- One consuming header per measure. The owner selects an earlier header to count or correct. IDs are deterministic, derived from the header. The caller supplies no reader, operation, permission or measure ID.
- The first version supports plain decimal and text fields. A required line link belongs to the same change that introduces its table. Existing counted records are never adopted into a new lifecycle.
- Astra found that the approval lost link and unit distinctions and the ID slug confused different non-Latin action labels. Both reproduced before repair. Apply and undo now match complete labels with Unicode normalization and whitespace folding.
- The owner patch path, approval text and runtime query are exercised. No new form, visible remaining column or live-model task is claimed.

## Slices

- Two change sets in `test/fixtures/progress-customize.ts` assemble a sales chain and a fabrication chain from the shipped application without inserting engine declarations by hand.

## Controls

- The `progress-choice-` entries in `test/evidence/PROGRESS-CUSTOMIZE-1.expected-red.json` cover action identity and archive guard (1), returns, reductions and reader contributors (2), cap text, link, unit and table labels (3).
- Claim 4 exercises the existing P2P-2 quantity, read and concurrency protections on owner declarations. The two concurrent calls check one success and one refusal. P2P-2 independently observes the SQL lock.

## Gates

- Typecheck, changed-file lint, formatting and 2,422 static controls passed.
- [First PG run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029135185) passed in 116.7 s, within the 135 s estimate on postgres-17. [Five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029139188) each failed and recovered as expected at cc56fddb8.
- [Owner PG and unit tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029850952) and [four additional controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49029855609) passed at 67f320da4. The latter distinguish the link, unit, tables and complete action label.
- All 120 local tests passed across the chain, binder, drafter gates, Press Law, sandbox boundary and reachability. Record fidelity reports historical issues in build mode. Full cumulative CI is pending.

## Test it yourself

1. Run `node --import tsx --test --test-name-pattern='owner line progress' test/unit/progress-chain.test.ts`. Expect four passes including different approvals for Authority and Backup and a rejected undeclared action.
2. With Docker available, run `node --import tsx --test test/postgres/progress-customize.test.ts`. Expect one pass covering claim 4 and a withheld result while one contributing grant is revoked.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PROGRESS-CUSTOMIZE-1","base":"72215e4ccce67146f5546a614e9e354413c41460","head":"67f320da420086f8fdbbca303b1b6e9ca3d27bbe","changedPaths":["packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply/lifecycle.ts","packages/customization/src/apply/progress.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","test/evidence/PROGRESS-CUSTOMIZE-1.expected-red.json","test/fixtures/progress-customize.ts","test/helpers/progress-chain-suite.ts","test/postgres/progress-customize.test.ts","test/unit/progress-chain.test.ts"],"symbols":[{"path":"packages/customization/src/apply/progress.ts","name":"countLifecycleLines"},{"path":"test/fixtures/progress-customize.ts","name":"ownerChain"}]}
```
