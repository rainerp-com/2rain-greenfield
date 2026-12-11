# OWNER-DECISIONS-2026-12-11 — ADR and plan amendments for the owner's 2026-12-11 decisions

Status: BUILT (docs; rides a train)
CI tier: docs
Docs only: no code, no migration · Critical paths touched: none · stops: none. Branched from `origin/packet/TRAIN-3`.

Owner replies 2026-12-11, verbatim: ~03:03Z "Yes, all as recommended" (FX conversion and four INV-VALUATION calls);
~03:06Z "Yes, as recommended" (purchasing and integrations calls). Sources: the owner-decision addenda of the
GL-CLOSE-FX, MULTI-ENTITY, INV-VALUATION, PROCURE-TO-PAY and INTEGRATIONS design reads on their `packet/<X>` branches.

## Claims

1. D1 conversion to the home currency recorded against the 2026-11-24 ruling: ADR-0093 context line 19, §11 Currency
   row, new "2026-12-11 amendment" section; plan §2.3 "multi-currency" line.
2. Stored FIFO layers: ADR-0067 "no kernel layers" line plus its 2026-12-11 amendment section.
3. Work in progress and labour: ADR-0093 2026-12-11 amendment, extending the 2026-11-29 amendment.
4. X22 overturned: D4 (ADR-0067 amendment; X22 note line 24), D5 (ADR-0093 amendment against the 2026-11-29 §3
   "difference" sentence; X22 note line 72).
5. Integrations D2/D3 (and D1 secrets): ADR-0080 lines 19, 48, 101 plus its 2026-12-11 amendment; plan §10.4 rung 8
   and §12.3's 2026-11-16 paragraph.
6. Purchasing: R2 freeze lifted for supplier returns (`current-plan.md` line 6, `loop-ux-plan.md` rule 4);
   one-person self-approval (audited) and return-reopens-order option in `rulings/2026-12-11-owner-decisions.md`.
7. Not recorded as approved: the permanent account-role names. ADR-0093 door 2 and the LEDGER-STARTER-3 merge gate stand.

## Gates

- `prettier --check` on every changed file (docs/ is in `.prettierignore`; new files also formatted with `--ignore-path=`,
  amended lines add no prettier delta beyond each file's existing style). `scripts/check-records.sh`: exit 0, build
  mode reports this record's `CI tier: docs` line, not failing. `node --import tsx --test` on ledger-journal-core,
  record-claim-fidelity, ci-tiers, surface-grammar-conformance, ux-grammar-skill, preflight: all pass.

## Decisions

- One ruling file holds both quotes and the purchasing decisions, whose design text (PROCURE-TO-PAY D5/D12) is not on
  this branch.
- The integrations D1 (secrets) line at ADR-0080:101 is included because the owner's 03:06Z reply approved the
  integrations calls as recommended and the task names that line.
- Accountant and lawyer questions in the reads stay open; nothing here answers them.

## Test it yourself

`git diff origin/packet/TRAIN-3 -- docs/` shows only dated amendments, each citing an owner quote.
