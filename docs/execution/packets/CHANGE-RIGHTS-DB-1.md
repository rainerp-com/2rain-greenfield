# CHANGE-RIGHTS-DB-1 — Who may give a right back

If ending an earlier change lets someone read a hidden box, the person asking to end it needs both the owner seat and the right to read that record. A grant on another record type cannot supply that right.

Status: BUILT
CI tier: pull request

## Claims

This change belongs to Customize and its existing release check. It gives nobody a new permission and opens no kind of change at staff sign-in. The worker changes and the regenerated schema snapshots are separate.

1. The database follows the verified company history and checks the stored digests. It finds the members of a set, the changes that go with them, substitutions, earlier answers to upgrades and any change needed to finish work already under way. It checks which forms return when someone undoes an ending. Each affected form needs admission.
2. The previous and resulting designs determine what people can do again. The database checks each permission and choice against its current resource. A wider role must fit one company together with any global grants. A role that sees shared names needs grants that see them.
3. Broader reads, a changed approval on a surviving action, new outside access and special role powers require the owner. Even the owner must hold the applicable grants.
4. Changing “all” to a short list can add rights. Overbook is one example. Only a role that names it receives it. Retiring the operation still keeps its permission separate. Removing the last such binding can give that permission to more people.
5. The database checks the author at review and when preparing the terms a person signs. It counts people who stand to lose a right. It checks again with the author’s account and policy epoch locked for activation. Results already committed remain readable.
6. Ending a replacement can bring back just one part of an earlier choice. The database checks the resulting design for those returning parts, including a choice on a role, approval options, a template, an action on a file import and the options of a work plan. Each still needs admission in its own context.

## Proof

The design test reproduced two errors before their repairs. A role on the wrong record type supplied a read, and a switch from “all” to a named list supplied an unheld booking right. The repaired test also checks missing resources, a changed resource on a surviving permission, removal of the last separate booking choice, and incomplete choice grants.

The staff test prepares two ordinary role reviews and signs with a separate reviewer. It models an ending by changing the test payload and opening the kind inside transactions that roll back. It checks refusal while closed, loss of a grant before and after signing, and that no admission remains. This test does not publish an ending through staff sign-in.

The local design test and all 13 architecture checks on control targets passed before the last additions. The five additional controls for options that return bring the total to 17. The design test passed locally again after the first three of these cases. Changed-file lint and formatting passed. The staff test passed locally before the last two catalogue repairs. Run 53127897477 passed the first seven controls. Runs 53128987458 and 53129531801 were requested for the later catalogue repairs. The final database changes passed an independent source review. The final file import and work plan cases, all controls together and the combined worker and database still need their joined checks.

The last executable change is at `075bbeefe464a102d01d33e30271da0241e7893c`. The following documentation commit records ownership of the complete change. The native ledger already had a duplicate BILLING-RULES-REDO-1 row. The later batch resolves it.

## Test it yourself

With Docker available, run `node --import tsx --test test/postgres/change-rights-designs.test.ts` and `node --import tsx --test test/postgres/change-rights-staff.test.ts`. A read on the old resource must leave the box hidden. The corresponding read on the current resource should pass.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "CHANGE-RIGHTS-DB-1",
  "base": "f5585eb349b1d2989728641e97e2379bd8524649",
  "head": "44fdc1244cd566c692dc5b47f2a96730cada3a30",
  "changedPaths": [
    ".github/workflows/ci.yml",
    "db/migrations/0514_change_rights.sql",
    "docs/execution/packets/CHANGE-RIGHTS-DB-1.md",
    "package.json",
    "scripts/run-matrix.sh",
    "test/architecture/expected-red-live-target.test.ts",
    "test/evidence/CHANGE-RIGHTS-DB-1.expected-red.json",
    "test/postgres/change-rights-designs.test.ts",
    "test/postgres/change-rights-staff.test.ts"
  ],
  "symbols": []
}
```
