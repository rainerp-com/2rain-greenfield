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
- The original 47 deliberate-break entries still name their exact target. Eighteen additional billing, issue, void and draft-credit entries were initially defined. Validation is not evidence of a failing mutation; reproduction and restoration remain required.
- Pinned Node 22.22.2 and pnpm 11.9.0 installed; tests still to be verified at the frozen candidate. The new packet is not ready for an independent acceptance read, full CI, queue or merge.
- The worker is waiting for the database runner (the supplied environment has no Docker or PostgreSQL binary). Do not treat this as a skipped gate.

## Test it yourself

No user-visible setting is being opened. With the repo's pinned runtime and dependencies in a clean worktree, run:

```sh
ICU_TIMEZONE_FILES_DIR=zone-data/icu node --import tsx --test --test-concurrency=1 test/unit/paper-bill-lines-behavior.test.ts test/unit/paper-undo-behavior.test.ts
```

The tests should show whole, partial and taken-stock amounts and marks, and the opposite entry and the amount and quantity of a draft credit. Database equality evidence is a separate required gate. A fresh independent read and the owner's merge decision are still owed.
