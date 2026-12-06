# FILES-STAGING-DESIGN — design for files and images in the create form (route C)

Status: AMENDED 2

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47680891666

Tier: design only (docs). Critical paths touched: none. Stops taken: none. Branch
`packet/FILES-STAGING-DESIGN` (from `origin/main` + `origin/packet/FORMS-UX-DESIGN`; main
re-merged before the amendment round). Narrative-only packet: no executable change, no
`record-claim` block owed.

## Claims

1. `docs/design-notes/FILES-STAGING.md` compares record-free staging, draft-record-first and
   client-queue-after-save, and recommends record-free staging claimed at save.
2. The recommended design reuses the existing stage, scan and publish kernel: today's
   `publish_document_upload` body becomes one shared publication core used by both the
   upload path and the new in-transaction claim; no parallel writer.
3. Isolation holds by uploader (principal), tenant/environment (function predicates and
   RLS) and company (stored row's company equals the stage's scope); twenty silent-harm
   claims each name a red control.
4. A remove path does not exist today; the note designs it as an append-only link
   retirement that refuses issued PDFs and evidence a committed move or a live move
   approval relied on.
5. Amendment round: all 14 findings of the Critical design read
   (`docs/execution/reviews/FILES-STAGING-design-read.md`) were verified against
   `origin/main` and hold; each is applied, mapped in the note's §10.

## Decisions

- Stage kinds `attach` / `formCreate` / `formEdit` on the existing staging table, not a new table (smallest migration).
- No byte read and no metadata read for staged files in v1; stages do not survive a reload; a refused Save keeps its `recordId` and file inputs (ruling, F6).
- No re-scan: a verdict under an older scanner policy is `FILES_STAGE_STALE` (ruling, F4).
- Claim runs after RESET ROLE in the record write's transaction, beside `finish_record_template_create`; no module-role grant (ruling, F8: the code allows it).
- Form stages: own 20 MiB pool of the 40; per-uploader cap 10 MiB on form kinds only (ruling, F10; 10 not 20 so one person cannot fill the pool).
- Guard evidence (F1): reliance markers written in the move's own transaction, because record occurrences exist for company records only; removal of a marked link is refused. Amendment 2: a live move approval is no longer a refusal (it could lock files for ever); a removal changes the approval image so it goes stale out loud; consumed-approval and guard markers (D10) unchanged.
- `FILES_ALREADY_SAVED` dropped (unreachable: a stage binds one record id).
- Amendment 2 (confirming read, AMEND AGAIN): `FILES_STAGE_TOO_BIG` sentence for a file over the per-person cap; a new record id retires the person's older unclaimed stages on the surface; until slice 4 a non-empty removals list is refused; "replace the only image" moves to slice 4; C16 two mutations, C21-C22 added, C14 and C20 re-aimed; FOR SHARE named; D11 states the constants. Log in note §10.
- Migration provisional `0132`.

## Slices

1. Kernel migration, core split, absent-record probe, pools (C1-C3, C5-C8, C12, C17-C19).
2. Surface resolver, `mode=stage`/`unstage`, claims in the record writer (C4, C11, C20).
3. Square tile enabled on create (ordinary tests). 4. Remove, 0087/0119 readers, markers,
   `mode=detach` through the gateway (C9-C10, C13-C16, C21-C22).

## Gates

- Prettier 3.9.5 clean on the note and this record; `scripts/check-records.sh` exit 0 (preflight `records` ok).
- Preflight 12/13 ok on the committed tree; `lock-observability` red is environmental (root container defeats the lease-refusal cases), no docs relation.

## Test it yourself

Read `docs/design-notes/FILES-STAGING.md` §4.9 (removal and evidence), §9 (questions with
the read's verdicts) and §10 (finding → change).

## Filed

- Not verified, carried to slices 1 and 4: definer ownership/RLS bypass; `insertRecord` on an
  existing client-chosen id; reachability of the transition writer's evidence read and
  consume after RESET ROLE (fallback named in §4.9).
