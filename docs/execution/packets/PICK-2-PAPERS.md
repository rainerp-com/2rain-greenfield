# PICK-2-PAPERS — how papers and the buttons that make them are put together

Status: WORK IN PROGRESS — TESTS ONLY; no production path uses the descriptions; not yet accepted or ready to merge.
CI tier: pull request

## For the owner

This is the second half of PICK-2. A company should be able to understand the boxes an act needs, what it will write and why it refuses, before it uses an act. These descriptions put today's acts together from declared parts; the tests compare them with today's buttons and records, not with another description. Nobody sees a new button or can post a new kind of entry. No new menu, permission, table, migration, runtime switch or gateway is made.

**RULE ZERO. Which blocks make this?** The shared act contract in `act-behavior.ts`, the existing design declarations and their shared record facts, and the typed small choices for each operation. No new page, trade, record type or special case. Proofs use owner-built types, not only our installed types. The existing engine retains all permission, confirmation, locking and posting decisions; the proposed descriptions are not an alternative posting route.

## Claims to prove on the restored tree

| Act | What the descriptions are compared against |
| --- | --- |
| Make a record | The gateway's created record and lines, exact fields, units, source marks; all-or-none and once-only; owner-built and built-in designs |
| Undo a press | The actual cancellation and return stage; only records made by the last press, including dependencies |
| Move lines | The original lines in the right record and order, including followers; new or existing destination; booking and rights refusals |
| Gather a draft | The collected records, whole amounts and hourly prices, each used once; dates, company, revision and held drafts |
| Bill record lines | Whole line, shares, and stock taken: exact amounts, issued and draft supply claims, returns and deposit shares; stale and voided lines |
| Issue and void | Number, amount, taxes, due day, each posted leg and its opposite; home currency and other currencies; closed period, prior uses and credits |
| Apply or remove money | Exact balances and stages, one use, reversal, exchange gains/losses and issue with money in one press |
| Draft the credit for goods returned | Correct bill, line, quantity and share of price; prior credits and the room left; newest first, never before its bill |

## Explicit boundaries

- Taking the last line move back is not described. The gather description does not cover line tax, conflicting due terms or an unsafe required copy.
- Record-line billing does not describe clocked time, line tax, button-local rules, a customer per line, a self-priced paper, credited goods or two buttons billing one record.
- Issue leaves unsupported engine features as a named gap (`paperTermsOf`); the test-only model never posts such a paper. Voids and credit drafts do not describe last-first shares, work billed again after a credit, a payment service refund, goods from one line on several bills, time credit, or tax on returned goods.
- No claim about a new signed-in action, runtime safety, completeness for all designs or matching database locks: the current gateways and engine remain authoritative.

## Evidence and next gates

- Recovered Claude's pushed head `100c7b6cf` (21 commits ahead of main), not its private unpushed work or running test process. The task board reported 8/15 PostgreSQL files passing; this is not a verified result on the recovered tree. No GitHub Actions run was found on its original branch.
- Seven unit files and fifteen PostgreSQL files exist, including the latest billing/taken and credit-button proofs. Four unit files and nine PostgreSQL files were absent from their derived lists/tags; all are now registered, with provisional estimates. The old 960-artifact cap remains until the Batch 315 repack is joined; reconcile and regenerate once with the lead.
- The original 47 deliberate-break entries still name their exact target. Twenty-five additional billing, issue, void and draft-credit entries now have defined targets and exact expected test identities (72 total); static manifest validation is green. The new unit cases cover prior payment room, read rights, an unissued bill, goods sent again, an outstanding draft and a bank match without another refusal. An interrupted control run is not evidence; reproduction and restoration remain required.
- With pinned Node 22.22.2 and pnpm 11.9.0, `paper-bill-lines-behavior.test.ts` passed 9/9 at `1a1407ca63`; the bill model and its tests are unchanged since. All changed file types passed Prettier there, and the subsequent changed unit/manifest are formatted. Shared lists also passed the regeneration check. The other tests and controls are still owed at the candidate; not ready for an independent acceptance read, full CI, queue or merge.
- A real local PostgreSQL 16.16 runner supplied by the lead is ready through the repository’s development adapter; the first three database equality files are queued behind other expensive checks. This is not hosted Docker evidence. Do not treat an unfinished run as a passed or skipped gate.

## Test it yourself

No user-visible setting is being opened. With the repo's pinned runtime and dependencies in a clean worktree, run:

```sh
ICU_TIMEZONE_FILES_DIR=zone-data/icu node --import tsx --test --test-concurrency=1 test/unit/paper-bill-lines-behavior.test.ts test/unit/paper-undo-behavior.test.ts
```

The tests should show whole, partial and taken-stock amounts and marks, and the opposite entry and the amount and quantity of a draft credit. Database equality evidence is a separate required gate. A fresh independent read and the owner's merge decision are still owed.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PICK-2-PAPERS", "base": "3948d4d0352fdd5108603945644566e6b167edb2", "head": "9e238f3cbc64e30921c30a57b303a7349140b191", "changedPaths": [".github/workflows/ci.yml", "docs/execution/packets/PICK-2-PAPERS.md", "package.json", "packages/canonical-model/src/paper-bill-lines-behavior.ts", "packages/canonical-model/src/paper-gather-behavior.ts", "packages/canonical-model/src/paper-issue-behavior.ts", "packages/canonical-model/src/paper-money-behavior.ts", "packages/canonical-model/src/paper-undo-behavior.ts", "packages/canonical-model/src/record-line-move-behavior.ts", "packages/canonical-model/src/record-make-behavior.ts", "packages/canonical-model/src/record-make-undo-behavior.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/PICK-2-PAPERS.expected-red.json", "test/helpers/paper-bill-lines-world.ts", "test/helpers/paper-bill-taken-world.ts", "test/helpers/paper-gather-world.ts", "test/helpers/paper-money-world.ts", "test/helpers/paper-pages-world.ts", "test/helpers/paper-undo-world.ts", "test/helpers/reachability-producers.ts", "test/helpers/record-line-move-designs.ts", "test/helpers/record-line-move-world.ts", "test/helpers/record-make-designs.ts", "test/helpers/record-make-undo-designs.ts", "test/helpers/record-make-undo-world.ts", "test/helpers/record-make-world.ts", "test/helpers/record-press-world.ts", "test/postgres/paper-bill-lines-cases.test.ts", "test/postgres/paper-bill-lines-equals.test.ts", "test/postgres/paper-bill-taken-equals.test.ts", "test/postgres/paper-credit-button-equals.test.ts", "test/postgres/paper-credit-equals.test.ts", "test/postgres/paper-gather-cases.test.ts", "test/postgres/paper-gather-equals.test.ts", "test/postgres/paper-issue-equals.test.ts", "test/postgres/paper-money-equals.test.ts", "test/postgres/paper-money-joined-equals.test.ts", "test/postgres/paper-money-off-equals.test.ts", "test/postgres/paper-undo-equals.test.ts", "test/postgres/record-line-move-equals.test.ts", "test/postgres/record-make-built-in-equals.proof.ts", "test/postgres/record-make-equals.test.ts", "test/postgres/record-make-undo-equals.test.ts", "test/unit/paper-bill-lines-behavior.test.ts", "test/unit/paper-gather-behavior.test.ts", "test/unit/paper-money-behavior.test.ts", "test/unit/paper-undo-behavior.test.ts", "test/unit/record-line-move-behavior.test.ts", "test/unit/record-make-behavior.test.ts", "test/unit/record-make-undo-behavior.test.ts"], "symbols": [{"path": "packages/canonical-model/src/record-make-behavior.ts", "name": "recordMakingOf"}, {"path": "packages/canonical-model/src/record-make-behavior.ts", "name": "makeRecord"}, {"path": "packages/canonical-model/src/record-make-undo-behavior.ts", "name": "takingBackOf"}, {"path": "packages/canonical-model/src/record-make-undo-behavior.ts", "name": "takeBack"}, {"path": "packages/canonical-model/src/record-line-move-behavior.ts", "name": "lineMovingOf"}, {"path": "packages/canonical-model/src/record-line-move-behavior.ts", "name": "moveLines"}, {"path": "packages/canonical-model/src/paper-gather-behavior.ts", "name": "gatheringOf"}, {"path": "packages/canonical-model/src/paper-gather-behavior.ts", "name": "gatherOnto"}, {"path": "packages/canonical-model/src/paper-bill-lines-behavior.ts", "name": "billNotDescribed"}, {"path": "packages/canonical-model/src/paper-bill-lines-behavior.ts", "name": "lineBillingOf"}, {"path": "packages/canonical-model/src/paper-bill-lines-behavior.ts", "name": "billLinesOf"}, {"path": "packages/canonical-model/src/paper-issue-behavior.ts", "name": "paperTermsOf"}, {"path": "packages/canonical-model/src/paper-issue-behavior.ts", "name": "issuePaper"}, {"path": "packages/canonical-model/src/paper-undo-behavior.ts", "name": "voidPaper"}, {"path": "packages/canonical-model/src/paper-undo-behavior.ts", "name": "creditButtonTermsOf"}, {"path": "packages/canonical-model/src/paper-undo-behavior.ts", "name": "draftCredit"}, {"path": "packages/canonical-model/src/paper-money-behavior.ts", "name": "useMoney"}, {"path": "packages/canonical-model/src/paper-money-behavior.ts", "name": "takeMoneyOff"}, {"path": "packages/canonical-model/src/paper-money-behavior.ts", "name": "issueWithMoney"}]}
```
