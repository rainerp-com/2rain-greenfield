# NOTES-CARRY-1 — the design notes of the old pull requests, carried as history

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730

Base `origin/packet/BATCH-251L` `b242149d0`; branch `packet/NOTES-CARRY-1`. Documents only. Design: `designs/OLD-PRS-1.md` on `claude/design-OLD-PRS-1`, packet NOTES-CARRY. Stops: none.

## What exists, what is missing, the slice
- Code cites `docs/design-notes/` LINKED-STEP-MOVE, FAB-GAPS-3 and AI-EMPLOYEE (`linked-step.ts`, `ai-employees.ts`, `0156_ai_employee_accounts.sql`, tests), but those files were only on unmerged branches. `0219_search_vocabulary.sql` (PR 266) cites LIST-SEARCH-TYPO the same way.
- Slice: copy the notes, each headed "Historical" with the record that replaced it or a statement that none did. Bodies are unchanged except the ADR number.

## Carried (under `docs/`)
| File | Source `packet/` | Replaced by |
|---|---|---|
| `design-notes/LINKED-STEP-MOVE.md`, `LINKED-STEP.md` §15 | LINKED-STEP-MOVE-DESIGN | LINKED-MOVE-REDO-1 |
| `design-notes/BILLING-RULES.md` | BILLING-RULES-DESIGN | BILLING-RULES-REDO-1 (in part) |
| `design-notes/FAB-GAPS-3.md` | FAB-GAPS-3-DESIGN | FAB-GAPS-3-S1, TIME-TOTALS-1 |
| `design-notes/AI-EMPLOYEE.md`, `decisions/ADR-0095-…` | AI-EMPLOYEE-DESIGN | AI-EMPLOYEE-S1 (only slice built) |
| `design-notes/AI-MEMORY.md` | AI-MEMORY-DESIGN | none; not built |
| `design-notes/PORTAL-KIOSK.md` | PORTAL-KIOSK-DESIGN | none; slices not built |
| `design-notes/LIST-SEARCH-TYPO.md`, `execution/measurements/LIST-SEARCH-TYPO-DESIGN.md` | LIST-SEARCH-TYPO-DESIGN | LIST-SEARCH-TYPO-T1 (PR 266) |

## Owner may change
- Whether the AI employee, AI memory and the customer portal continue is not answered. Their notes are history; nothing is promised.

## Decisions
- ADR number 0095 is provisional (highest seen on fetched branches: 0094); it stays Proposed.
- AI-MEMORY and PORTAL-KIOSK carried too, per the orchestrator ruling (the design's list did not name them).
- Not carried: old packet records, review files and `scripts/perf/list-search-typo.mjs`; they stay on their branches, so some links inside the notes do not resolve here. **Keep those branches.**
- No migration, permission, code or control: there is no silent-harm claim, so no expected-red manifest was added (the design says "Red control: none").

## Gates
- `scripts/check-records.sh` (the design's proof): exit 0; no finding names this packet. It reports 122 `RECORD_*` findings on other records (build mode: reported, not failing).
- `node scripts/regen-shared.mjs --check`: current. Prettier ignores `docs/`; no code touched, so no typecheck, eslint, unit or PostgreSQL run.
- `CI tier: pending full`, not the bare `pending` of the brief: the tier check accepts only `pending quick` or `pending full`.

## Test it yourself
1. Open `docs/design-notes/AI-EMPLOYEE.md`: the second paragraph says it is historical and names AI-EMPLOYEE-S1.
2. Run `git diff --stat b242149d0 2644274e7`: only files under `docs/`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"NOTES-CARRY-1","base":"b242149d0047c6d04523366251aa32a676163f60","head":"2644274e7abd4b54d577312d72bb157b804dee80","changedPaths":["docs/decisions/ADR-0095-ai-employee-principal-and-governed-autonomy.md", "docs/design-notes/AI-EMPLOYEE.md", "docs/design-notes/AI-MEMORY.md", "docs/design-notes/BILLING-RULES.md", "docs/design-notes/FAB-GAPS-3.md", "docs/design-notes/LINKED-STEP-MOVE.md", "docs/design-notes/LINKED-STEP.md", "docs/design-notes/LIST-SEARCH-TYPO.md", "docs/design-notes/PORTAL-KIOSK.md", "docs/execution/measurements/LIST-SEARCH-TYPO-DESIGN.md"],"symbols":[]}
```
