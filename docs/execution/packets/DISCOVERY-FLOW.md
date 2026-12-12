# DISCOVERY-FLOW - let new blocks land without rewriting unrelated industry audits

Status: BUILT, awaiting CI
CI tier: pending full
Test-only, no Critical paths, migrations or release changes. No stops.

## Claims

1. Fabrication, logistics and rental report newly registered drafter kinds as diagnostics. Losing required coverage still fails, including a registered kind whose particular variant cannot be drafted.
2. B24, L62 and S36b still require refusal with CUSTOMIZE_DOCUMENT_GENERATION_INVALID and a nonblank explanation. They print the reason. Other message checks and all outcome and compilation checks remain.

## Decisions

- TRAIN-3 reverted X5-DOCGEN-2 when B24 got a more specific invoice error. The focused test replays that wording. A different reason under the same code can now pass these three discovery probes. Feature tests own specific validation rules.
- Registration alone cannot establish that a variant works. Update the walkthrough when the variant actually works. Keep the registry coverage test in customization-ai-draft-slice2.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='walkthroughs allow' test/unit/fab-project-discovery.test.ts` for the two improvements and five regression controls.
Run `node --import tsx --test --test-concurrency=1 test/unit/*-discovery.test.ts` for all three businesses.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DISCOVERY-FLOW","base":"9d51dad6e1b1e1162dff9328eefb5c9689fc7706","head":"faa6fcb84c8918eb2e9e8cbae7fda977d0d72ad0","changedPaths":["test/helpers/discovery-step.ts","test/unit/fab-project-discovery.test.ts","test/unit/logistics-discovery.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"test/helpers/discovery-step.ts","name":"checkDiscoveryStep"}]}
```
