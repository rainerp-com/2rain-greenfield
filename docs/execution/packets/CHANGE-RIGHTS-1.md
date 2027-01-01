# CHANGE-RIGHTS-1 — Check who can bring a right back

Status: CODE FINAL, independent read accepted, joined checks pending
CI tier: pull request

## For the owner

A desk used to be allowed to read and create jobs. Later it could only read.
Undoing that restriction gives it a right again. The person asking must still
be allowed to do both things in the same company. A second company cannot
supply the missing permission. An approver cannot lend it either.

## Scope

An ending is derived again from the saved request and its own parent.
The review covers each returning action, page, import and role, including
rights named separately from “all”. It checks the resulting record type
and any shared-name marker. An owner-only choice still needs an owner.

The reviewer checks the author at draft, approval and activation. A change
in the parent or the person's permissions stops the switch. The ordinary
service still refuses a wider role. A test enables this review explicitly.
There is no new login, grant, database table or customer-facing switch.
CHANGE-RIGHTS-DB-1 independently checks the same boundary in the database.

## Verification

Use live-read-s1, staff-review-kinds and live-change-delegation. The last
case changes a grant between each pair of decisions and checks the active
design after a refusal and a successful return. Controls in CHANGE-RIGHTS-1
cover both the stored request and the rights it would bring back.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-RIGHTS-1",
  "base": "f5585eb349b1d2989728641e97e2379bd8524649",
  "head": "a9be69917ecbb6a8ab24f0449aeef18bab59a642",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "apps/api/src/composition-root.ts",
    "packages/customization/src/candidate.ts",
    "packages/customization/src/live-review.ts",
    "packages/customization/src/live-rights.ts",
    "packages/customization/src/sandbox-chain.ts",
    "packages/customization/src/sandbox.ts",
    "packages/postgres-provider/src/customization-service.ts",
    "packages/postgres-provider/src/live-change-numbers.ts",
    "packages/postgres-provider/src/live-change-rights.ts",
    "packages/postgres-provider/src/staff-review-kinds.ts",
    "test/evidence/CHANGE-1.expected-red.json",
    "test/evidence/CHANGE-RIGHTS-1.expected-red.json",
    "test/helpers/staff-kind-fields.json",
    "test/postgres/live-change-delegation.test.ts",
    "test/unit/live-read-s1.test.ts",
    "test/unit/staff-review-kinds.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/customization/src/live-review.ts",
      "name": "reproducesLiveChange"
    },
    {
      "path": "packages/customization/src/live-rights.ts",
      "name": "restoredRights"
    },
    {
      "path": "packages/postgres-provider/src/live-change-rights.ts",
      "name": "restoredRightsProblem"
    }
  ]
}
```
