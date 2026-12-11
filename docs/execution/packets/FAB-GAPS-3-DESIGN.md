# FAB-GAPS-3-DESIGN — project planning with phases through Customize, with the live roll-up, designed

Status: AMENDED (design read BUILD WITH AMENDMENTS, A1-A22 folded; F8 held)
CI tier: none (docs only)
Design only, no product code · no Critical path touched · no migration · stops: none. Base `origin/main` `aae9fe1a`.
Design note: [`docs/design-notes/FAB-GAPS-3.md`](../../design-notes/FAB-GAPS-3.md). Source: `FAB-PROJECT-GAPS.md` and
`test/unit/fab-project-discovery.test.ts` on `origin/packet/FAB-GAPS-2`.

## Claims

1. In-flight records read and mapped to audit rows (§1): ROLLUPS-S1 closes rows 3 and 4 and row 1's apply half;
   X5-DOCGEN-2 closes row 8 by JSON (owner-closed at X5 slice 4); CROSS-RECORD-RULES-S1 and CUSTOMIZE-FORMS-1 close
   JSON-only steps B19 and B15b; TIMELINE-VIEW-S1, SHIFTS-S1, BILLING-RULES-S1 close no refused row.
2. Open rows designed as generic blocks: row 2 → F1 (capability insert table replaces the module-wide
   "server-written" rule); row 10 → F2 (`stages` on a total); row 1 → F3 (Phase-as-record ruling, drafter + form steer);
   row 6 → F4 (time-entry source); row 7 → F5 (PARTS slice 3) + F6 (stock-taken source, `readCost`); row 9 → F7
   (`declareTimeLines`, X5 §9.2 route 1) + F8 (parts priced from cost: held, reverses PARTS D4).
3. Each block states patch kind, compiler/runtime/SQL change, Critical tier, migration, size, dependencies, form,
   drafter and the discovery-test steps it flips.
4. Correction: ROLLUPS §3 says "approved change orders: none"; B29 shows it refused and ROLLUPS-S1 has no such test.

## Slice table (amended)

| # | Slice | Rows | Size | Critical | Depends on | Runs |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | F1 capability insert table | 2 | M | no | ROLLUPS-S1, FAB-GAPS-2 on the train | serial before F2 |
| 2 | F3 drafter steers to Phase-as-record | 1 | S | no | ROLLUPS-S1 | parallel |
| 3 | F2 total by stage | 10 | S-M | no | F1 | after F1; CROSS-RECORD S2 after it |
| 4 | F4 time-entry source | 6 | M | yes | F2 | after F2; parallel with F5, F7 |
| 5 | F5 stock with cost, mints readCost | 7 | M | yes | Q2 answered | parallel |
| 6 | F7 Bill clocked time | 9 | L | yes (money) | X5-DOCGEN-2 | parallel with F4, F5 |
| 7 | F6 stock-taken source | 7 | L | yes (money, permission) | F4, F5 | after F4 |
| — | F8 parts priced from cost | 9 | — | — | owner reverses PARTS D4 | held |

## Gates

- `scripts/check-records.sh` (docs-only commit). No CI dispatch (docs only).

## Decisions

- Row 9 follows the accepted X5 §9.2 route 1 (labour lines on the host, kept rate); the audit's rate-plan time source is withdrawn.
- Row 1: no nested line tables; Phase as its own record is the supported shape (owner Q1, recommended).
- F2 builds the stage term in aggregate filters that CROSS-RECORD-RULES S2 reuses (one piece, not two).
- F5 mints `{type}_readCost`; F6 and BILLING-RULES slice 6 reuse it (A14).
- Design read done (`docs/execution/reviews/FAB-GAPS-3-DESIGN-design-read.md`); orchestrator ruling 2026-12-11: F1-F3 build after A1-A7, F4-F7 after A8-A22, F5 included; F8 held.
- Slices are cut for the integration train carrying ROLLUPS-S1 and FAB-GAPS-2 and ride a train (ruling).
