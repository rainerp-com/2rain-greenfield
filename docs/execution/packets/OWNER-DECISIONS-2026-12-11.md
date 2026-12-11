# OWNER-DECISIONS-2026-12-11 — ADR and plan amendments for the owner's 2026-12-11 decisions

Status: AMENDED (fix round done; rides a train)
CI tier: docs
Docs only: no code, no migration · Critical paths touched: none · stops: none. Branched from `origin/packet/TRAIN-3`.

Owner replies 2026-12-11, verbatim: ~03:03Z "Yes, all as recommended" (FX conversion and four INV-VALUATION calls);
~03:06Z "Yes, as recommended" (purchasing and integrations calls). Sources: the owner-decision addenda of the
GL-CLOSE-FX, MULTI-ENTITY, INV-VALUATION, PROCURE-TO-PAY and INTEGRATIONS design reads on their `packet/<X>` branches.

## Claims

1. D1 conversion to the home currency recorded against the 2026-11-24 ruling: ADR-0093 context line 19, §9 Currency
   row, new "2026-12-11 amendment" section; plan §2.3 "multi-currency" line.
2. Stored FIFO layers: ADR-0067 "no kernel layers" line plus its 2026-12-11 amendment section.
3. Work in progress and labour: ADR-0093 2026-12-11 amendment, extending the 2026-11-29 amendment.
4. X22 overturned: D4 (ADR-0067 amendment; X22 table row, A11 and Q2 for gains only), D5 (ADR-0093 amendment
   against the 2026-11-29 §3 "difference" sentence; X22 bill-match text, A12 and Q3); the WIP route supersedes X22's
   neutral convert for records with labour or partial completion.
5. Integrations D2/D3: ADR-0080 "A release pins the contract and mapping versions" (annotated, not rewritten) and
   "The compiler checks both ends of every mapping", plus its 2026-12-11 amendment; D1 (secrets) recorded there as an
   orchestrator ruling, not an owner decision; plan §10.4 rung 8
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
- _(Fix round, superseding the build's line.)_ INTEGRATIONS D1 (secrets) is not an owner decision: the addendum
  approves D2 and D3 only. ADR-0080 records it under the orchestrator's GO ruling.
- Accountant and lawyer questions in the reads stay open; nothing here answers them.

## Test it yourself

`git diff origin/packet/TRAIN-3 -- docs/` shows only dated amendments, each citing an owner quote.

## Fix round (2026-12-11, review `reviews/OWNER-DECISIONS-2026-12-11-review.md`)

1. D1 secrets moved out of the owner quote in ADR-0080, the ruling file and this record; attributed to the
   orchestrator's GO ruling.
2. Ruling file: the "unless the owner setting turns it on" clause deleted; a company with a second approver is
   unchanged.
3. ADR-0093: the rounding line uses the existing `rounding_difference`; "rounding" dropped from the unratified list,
   which now matches the ruling file's.
4. ADR-0093 lists the open accountant questions (D3, D5 on-hand split, D7, D8, P&L placement); the D7/D8 detail is the
   build default, not approved. ADR-0067 drops the lot/serial rule from the approved text and lists D3 as open.
5. X22 A12 and Q3 marked overturned by INV D5.
6. X22 A11 and Q2 marked amended for gains only (INV D4).
7. X22 cross-lane addendum and ADR-0093: the WIP route supersedes the neutral convert for records with labour or
   partial completion.
8. ADR-0093 2026-11-29 §3 sentence marked "Overturned 2026-12-11 (owner, INV D5), see below".
9. ADR-0093 §4 kind list, line amount, money, storage invariants and §9 Double entry row annotated for home-only
   zero-amount lines and the `exchange` and `revaluation` kinds; the "unchanged" claim narrowed to door 1's form.
10. ADR-0093 states `home = round_half_even(...)`; §4's "never rounded / the one computed split" annotated.
11. ADR-0067 "monetary stock-count evidence" annotated: the entered cost lives only on the gain's frozen cost fact.
12. ADR-0067 "no FX or cross-currency total" annotated as standing; pools stay per cost currency.
13. ADR-0080 line 19 restored ("contract and mapping versions") with "(per-tenant mappings: amended 2026-12-11)";
    the amendment keeps mapping versions pinned per attempt and dispatch.
14. §11 corrected to §9 in ADR-0093 (heading and text), the ruling file and this record.
15. "Pure allocation emits no journal entry" cited to `LEDGER-REPORTS-1.md` (X37 row) and annotated there.
16. ADR-0080 amendment cites by quoted text, not line numbers.
17. Plan §2.3, §10.4 rung 8, §12.3, both X22 annotations and `loop-ux-plan.md` rule 4 carry the quote or the ruling link.
18. X26 price-variance split and X31 "reopens that quantity" each carry one superseded line.
