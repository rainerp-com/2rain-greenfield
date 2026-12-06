# FILES-STAGING-DESIGN — design for files and images in the create form (route C)

Status: DESIGNED

CI tier: pending quick

Tier: design only (docs). Critical paths touched: none. Stops taken: none. Branch
`packet/FILES-STAGING-DESIGN` (from `origin/main` + `origin/packet/FORMS-UX-DESIGN`).
Narrative-only packet: no executable change, no `record-claim` block owed.

## Claims

1. `docs/design-notes/FILES-STAGING.md` compares record-free staging, draft-record-first and
   client-queue-after-save, and recommends record-free staging claimed at save.
2. The recommended design reuses the existing stage, scan and publish kernel: today's
   `publish_document_upload` body becomes one shared publication core used by both the
   upload path and the new in-transaction claim; no parallel writer.
3. Isolation holds by uploader (principal), tenant/environment (RLS) and company (stored
   row's company equals the stage's scope); ten silent-harm claims each name a red control.
4. A remove path does not exist today (immutable `document_versions`, no detach mode); the
   note designs it as an append-only link retirement.

## Decisions

- Stage kinds `attach` / `formCreate` / `formEdit` on the existing staging table, not a new table (smallest migration).
- No byte read for staged files; tiles preview from the browser's copy (fewer isolation paths).
- Re-scan on scanner-policy change runs before the write transaction, never inside it.
- Owner questions Q1-Q7 and one-way doors D1-D5 are listed with recommended answers.

## Slices

1. Kernel migration and core split (C1-C8). 2. `mode=stage`/`unstage` and claims in the
   record writer. 3. Square tile enabled on create. 4. Remove (`mode=detach`, C9-C10).

## Gates

- Prettier 3.9.5 clean; `scripts/check-records.sh` exit 0 (build-mode report only, nothing for this packet).
- Preflight 12/13 ok; `lock-observability` red is environmental (root container defeats the lease-refusal cases), no docs relation.

## Test it yourself

Read `docs/design-notes/FILES-STAGING.md` §1 (scenario) and §9 (questions); answer Q1-Q7.

## Filed

- The create form's re-render after a refused save must reuse the submitted `recordId`
  (`component-registry.ts` ~:2063); verify in slice 2.
