# AI-IMPORT-DESIGN — the AI reads many files, proposes Customize changes to fit them, ships them as a release, then imports in one reconciled, undoable batch

Status: DRAFT (design; design read owed)
CI tier: docs

Design only, no product code, no migration written · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140). Design note: [`docs/design-notes/AI-IMPORT.md`](../../design-notes/AI-IMPORT.md).
Owner direction 2026-12-11: the AI reads the importing data (many files), understands it, proposes changes to the software, makes them, then imports.
INTEGRATIONS-DESIGN re-fetched at `936b01f8` before finishing; seams in note §2.

## Claims (for the build; the review tests these)

1. The AI acts as the importing person: targets, Customize drafts and writes are computed and executed under that person's live grants (note §10 N1).
2. Schema changes exist only as a `changeSet` through `CustomizationService.draft(...,'conversationalAi')`, compile and activation, from a closed list of six kinds (§4, N2).
3. A source row under a plan commits at most once; a source key maps to at most one record (§7, N3; INTEGRATIONS I1).
4. A batch is complete only when every per-file, per-currency source total minus listed exclusions equals the imported total in minor units (§7, N4).
5. Commit refuses unless plan digest, file digests and release root match the decision (§5, N5).
6. Model context holds only column names, types, ≤3 samples, visible release labels and (by setting) PDF/image bytes; never secrets, ERP record values or another company's or tenant's data (§3, N6).
7. Undo archives, voids and reverses through ordinary inverse operations, never deletes, and refuses on any built-on fact (§8, N7).
8. Customize, release, compile and budget limits are unchanged; settings raise only the import's own row and spend limits (N8).

## Slices (note §14; each about one day, one Opus lane)

| Packet | Size | Tier | Depends on |
| --- | --- | --- | --- |
| AIM-1 project, intake, code profiler (one migration) | L | Critical | FILL s2a, INT-1 |
| AIM-2 AI profiler, PDF/image tables, recorded-model harness | M | Light | AIM-1, FILL s1a |
| AIM-3 schema gaps → Customize change set | M | Light | AIM-2 |
| AIM-4 cross-file mapping plan | M | Light | AIM-2, INT-3 |
| AIM-5 review screen, decisions, `ai_settings` keys | M | Critical | AIM-3, AIM-4, AIE S1 |
| AIM-6 apply release + whole-batch dry run | M | Light | AIM-5, INT-4 |
| AIM-7a commit masters and documents | M | Critical | AIM-6 |
| AIM-7b opening positions and reconciliation | M | Critical | AIM-7a, INT-7, ONBOARDING S3 |
| AIM-8 report and batch undo | M | Critical | AIM-7a (7b for money) |
| AIM-9 mapping-quality eval (3-business corpus) | M | Light | AIM-2 |
| AIM-10 assistant hand-off (no sixth tool) | S | Light | AIM-5 |

Waves: AIM-1 · AIM-2 · AIM-3 ∥ AIM-4 ∥ AIM-9 · AIM-5 (∥ AIM-10 after) · AIM-6 · AIM-7a · AIM-7b ∥ AIM-8.
Only AIM-1 and AIM-5 take migration numbers. AIM-7b enters ledger/inventory posting only through INT-7 and ONBOARDING S3, serial with other work there.

## Decisions (one line each; owner decisions D1-D14 with Recommended in note §13)

- Seams: INTEGRATIONS owns mappings, links, items, runs, reconciliation, INT-4 import; FILL owns parsing and `read()`; AI-EMPLOYEE owns settings and AI publishing; AI-IMPORT owns intake, profiling, schema proposals, the review screen, batch order and undo.
- D1 AI applies software changes without asking: Rec always ask · D2 commit without asking: Rec always ask · D3 AI sees names, types, ≤3 samples (INTEGRATIONS D4 key) · D4 send PDFs/images: Rec on (FILL key).
- D5 limits: Rec 20 files, 10 MiB/file, 10 000 rows/table, 25 000/batch, 120 s dry run · D6 spend cap: Rec USD 2.00/project · D7 old statuses: Rec walk effect-free transitions, else legacy choice.
- D8 undo keeps the software changes (Rec) · D9 failed job: stop, Resume or Undo (Rec) · D10 QBO live via INTEGRATIONS, exports via AI-IMPORT (Rec) · D11 oversized plan: refuse and say what to skip (Rec).
- D12 near duplicates: person picks (Rec) · D13 AI-IMPORT replaces AIE S12; AIE S9 reuses AIM-8 undo (Rec) · D14 keep source files as long as the batch (Rec).
- Tension named for INTEGRATIONS: I5 should read "confirmed by a person or by a recorded owner setting".

## Controls (planned; note §12)

Fourteen expected-red controls, one per silent-harm claim: idempotency/links, tenant scope on key resolution, exact decimal, subtotal-row detection, reconciliation gate, secret canary to the model, person's target set, closed import kinds (prompt-injection cell), compile gate, plan digest, settings autonomy, built-on check, no hard delete in undo, opening stock only into empty stock. All on recorded fixtures (`test/fixtures/ai-import/harbour-supply/`) and a strict recorded model.

## Gates

`scripts/check-records.sh` on the docs commit. No CI dispatched, no PR (packet instruction).

## Test it yourself

Read `docs/design-notes/AI-IMPORT.md` §1 (what exists, cited), §2 (seams) and §14 (packet split). After AIM-7b and AIM-8 the note's §14 walk applies.

## Filed

- Owed outside this note: INTEGRATIONS I5 wording; AI-EMPLOYEE §12.4/S12 pointer to AI-IMPORT; ONBOARDING S3 to define the inverse of an opening stock adjustment.
