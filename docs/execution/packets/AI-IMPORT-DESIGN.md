# AI-IMPORT-DESIGN — the AI reads many files, proposes Customize changes to fit them, ships them as a release, then imports in one reconciled, undoable batch

Status: AMENDED (fold round 2 done)
CI tier: docs

Design only, no product code, no migration written · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140). Design note: [`docs/design-notes/AI-IMPORT.md`](../../design-notes/AI-IMPORT.md).
Owner direction 2026-12-11: the AI reads the importing data (many files), understands it, proposes changes to the software, makes them, then imports.
Design read: [`AI-IMPORT-DESIGN-design-read.md`](../reviews/AI-IMPORT-DESIGN-design-read.md) GO; amendments 1-31 and the orchestrator ruling folded into the note; fold round 2 ([fold-confirm](../reviews/AI-IMPORT-DESIGN-fold-confirm.md), issues 1-7) applied. AIM-7b and AIM-8c HELD (opening engine). Demo-only until sign-in closes.

## Claims (for the build; the review tests these)

1. The AI acts as the importing person; a second person approves the schema change (checker, `release-approval-service.ts:678`); who is recorded as maker is proved in AIM-5a; the one-person case is OPEN-OWNER (note §5, D15, N1).
2. Schema changes exist only as a `changeSet` through `CustomizationService.draft(...,'conversationalAi')`, compile and activation, from a closed list of six kinds; the compiled diff leaves grants, validations, workflows, posting and templates byte-identical (§4, N2).
3. A row (file digest + sheet + source key) commits at most once per generation; the link (table meaning, not file sha) decides first (§7.1, N3).
4. A money batch is complete only when an independent total minus listed exclusions equals the imported still-open total in minor units; stock reconciles to the unit (§7.5, N4, N9).
5. Commit refuses unless plan digest, file digests and release root match the decision; reviewed counts equal committed counts (§7.2, N5).
6. Model context holds only column names, types, ≤3 samples, visible release labels and (by setting) PDF/image bytes; never secrets in columns or samples, never another company's or tenant's data; whole PDF/image bytes (D4) cannot be checked for secrets (§3, N6).
7. Undo archives, voids and reverses under the writers' locks, never deletes, refuses on any built-on fact or a closed period (§8, N7).
8. Customize, release, compile and budget limits are unchanged (N8); opening positions go only through the one opening engine, once per cutover (§7.4, N10).

## Slices (note §14)

| Packet | Size | Tier | Depends on |
| --- | --- | --- | --- |
| AIM-0 fixtures and gold corpus (tests only) | M | Light | — |
| AIM-1a migration, intake, project | M | Critical | FILL s2a, INT-1a |
| AIM-1b code profiler (pure) | M | Light | FileTable shape |
| AIM-2 AI profiler, PDF/image tables, recorded model | M | Light | AIM-1a, AIM-1b, AIM-0, FILL s1a |
| AIM-4 cross-file mapping plan | M | Light | AIM-2, INT-3, INT-1a, FILL `fillableFields` |
| AIM-3 schema gaps → Customize change set | M | Light | AIM-4 |
| AIM-5a decisions and settings | M | Critical | AIM-3, AIE S1 |
| AIM-5b review screen | M | Light | AIM-5a |
| AIM-6a apply release, re-validate | S | Light | AIM-5b (wave 6 waits on INT-4, S2 for 6b) |
| AIM-6b staged dry run | M | Light | AIM-6a, INT-4, ONBOARDING S2 |
| AIM-7a commit masters and documents (+ end-to-end commit reds) | M | Critical | AIM-6b, INT-2 |
| AIM-7b opening positions (HELD) | M | Critical | AIM-7a, opening engine, ONBOARDING S3 |
| AIM-8a report · AIM-8b undo masters · AIM-8c undo money (HELD) | S/M/M | Light/Critical/Critical | AIM-7a; 8c after AIM-7b |
| AIM-9 mapping eval | M | Light | AIM-0, AIM-2, AIM-4, AIM-3 |
| AIM-10 assistant hand-off | S | Light | AIM-5b |

Waves (note §14; 7a → 8a → 8b serial, then HELD 7b → 8c): 1 AIM-0 ∥ AIM-1b ∥ docs fold · 2 AIM-1a · 3 AIM-2 · 4 AIM-4 → AIM-3 (AIM-9 lands last) · 5 AIM-5a → 5b → 10 · 6 AIM-6a → 6b · 7 AIM-7a → AIM-8a, 8b · 8 HELD: opening engine, ONBOARDING S3 → AIM-7b → AIM-8c. About 14 working days after prerequisites.
Shared files: build side by side, land one at a time; each record names its PostgreSQL shard.

## Decisions (one line each; note §13)

- Seams: INTEGRATIONS owns mappings, links, items, runs, reconciliation, INT-4 import; FILL owns parsing and `read()`; AI-EMPLOYEE owns settings; the one opening engine owns opening positions (not INT-7); AI-IMPORT owns intake, profiling, schema proposals, the review screen, batch order and undo.
- I5 (orchestrator ruling): a per-business setting, Recommended default "a person confirms every import mapping and commit"; only D1(a)/D2(a) built now; D2(c) not built (kernel requires a person).
- D15 one-person self-approval: OPEN-OWNER, strict rule holds, Recommended allowed alone and audited · D16 never-from-import kinds are owner settings, Recommended off · D3, D4, D14 wait on the lawyer (AIM-2 builds on D3/D4 Recommended, nothing irreversible) · D5 FILL's limits, 20 files, 120 s for masters · D6 USD 2.00, one meter · D7 effect-free walk, else legacy choice.
- D8 undo keeps the changes · D9 stop, Resume or Undo · D10 QBO live via INTEGRATIONS · D11 refuse oversize · D12 every duplicate asks, no merge · D13 replaces AIE S12 · D14 retire at project end.

## Controls (planned; note §12)

Expected-red controls per packet for every silent-harm claim (note §12 table; commit-time reds in AIM-7a), including the read's additions: row identity without mapping, link kind, keyless refusal, maker/checker, rehearsal grant at commit, reviewed = committed, file digest and release root change, import after undo, stock to the unit, once per cutover, payment during undo. On recorded fixtures (`test/fixtures/ai-import/harbour-supply/`) and one strict recorded model.

## Gates

`scripts/check-records.sh` on the docs commit. No CI dispatched, no PR (packet instruction).

## Test it yourself

Read `docs/design-notes/AI-IMPORT.md` §1 (cited), §2 (seams), §7 (key, staged dry run, opening engine) and §14 (packets and waves). After AIM-7a and AIM-8b the note's §14 walk applies.

## Filed

- Owed outside this note: INTEGRATIONS I5 pointer to the setting (wording unchanged) and INT-2 as prerequisite; AI-EMPLOYEE S12 pointer to AI-IMPORT; ONBOARDING S3 defines the inverse of an opening stock adjustment.
- Owner told: I5 setting with Recommended default; accountant questions in note §13 block AIM-7b.
