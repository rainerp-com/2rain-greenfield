# CHECK-CONDITIONAL-1 — When a workflow needs a default

A calculation fills Grade from Wood if someone leaves Grade blank on a new cask.
A workflow that always gives Grade can create the cask without giving Wood.
The setup check used to say that every attempt would fail.

Status: BUILT, awaiting independent read
CI tier: pull request

## Claims

The existing calculation and workflow blocks now agree about when the calculation runs. A company can make both in Customize. The repair uses the destinations the company has already chosen.

1. If the workflow states that it fills every destination, the check asks for none of the default’s inputs.
2. When a destination is always left empty, the calculation has to run. The check still reports an input the workflow always leaves out.
3. When a destination might be empty, a missing input makes the answer uncertain. Other required boxes keep their own checks.
4. The values and choices made by workflow code remain unknown. If the workflow states its waits, a calendar warning belongs only with a wait for a day. Undeclared workflows keep their earlier wording.

Only the internal description of a need and the setup warning change. The saved design, workflow declarations, approval rules, permissions and save path stay the same. No live gate opens.

## Proof

The unit case builds a Cask and a workflow that makes one. It calls the save binding with Grade supplied and left blank. It compares the setup findings for all three cases above and a missing Cooper, which the record always needs.

The control `check-conditional-default` makes the checker ask for an input even when every destination is supplied. The workflow case must catch the warning about Grade.

One local run exposed two joined expectations. The tip about Wood belongs only on creation, and the separate finding about the workflow’s code must remain. The case now checks the exact operation and the unknown about code. The next run is hosted.
The patch, changed-file lint and shared file checks passed. All 10,554 control targets matched. Hosted control run 53125091669 was queued when this record was saved.
The focused record check matched six paths and three symbols. It also reported the existing duplicate BILLING-RULES-REDO-1 row in the ledger.

## Test it yourself

Run `node --import tsx --test --test-name-pattern='the check reads' test/unit/code-ring-states.test.ts` from the checkout. In the workflow case give Grade every time, then only sometimes, then never. The three answers should be no warning about Wood, a possible need for Wood and a certain refusal without Wood.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHECK-CONDITIONAL-1",
  "base": "878562eb3650232c34cdbfb0e306069bac841736",
  "head": "2732e7f2001f905178009f73cde3c7aeb1cb8c50",
  "changedPaths": [
    "packages/canonical-model/src/config-blocks-flow.ts",
    "packages/canonical-model/src/config-blocks.ts",
    "packages/canonical-model/src/config-check.ts",
    "packages/canonical-model/src/config-contract.ts",
    "test/evidence/CHECK-CONDITIONAL-1.expected-red.json",
    "test/unit/code-ring-states.test.ts"
  ],
  "symbols": [
    { "path": "packages/canonical-model/src/config-blocks-flow.ts", "name": "statedWorkflow" },
    { "path": "packages/canonical-model/src/config-check.ts", "name": "rounds" },
    { "path": "packages/canonical-model/src/config-check.ts", "name": "checkConfig" }
  ]
}
```
