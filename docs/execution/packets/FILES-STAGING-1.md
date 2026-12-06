# FILES-STAGING-1 — files on an unsaved create or edit form are staged for their uploader and claimed by the record write

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47680891666

Tier: Critical (`db/migrations/**`, RLS/grant SQL). Slice 1 of `docs/design-notes/FILES-STAGING.md` (§5 items 1-6 and the core split). Stops taken: none. Branch `packet/FILES-STAGING-1` from `origin/main` 79fdcdac3 + `origin/packet/FILES-STAGING-DESIGN`; no PR (cloud lane).

## Claims

1. `platform.document_upload_staging.stage_kind` (`attach` default, `formCreate`, `formEdit`; D7); a form stage has a field and no generated source; partial index on live form stages per uploader.
2. `stage_document_upload(..., source, kind)`: `attach` keeps its record rule, messages and 24 h; `formCreate` needs the create permission for the record type in that company and an id that exists nowhere in the tenant (`document_record_exists`: identity only, any company, archived or not; raises for an unreadable entity); `formEdit` needs the live record. `stage_kind` is in the same-input replay tuple (reused key with another kind: D0409).
3. Form stages expire after 2 h; a file over 10 MiB is `FILES_STAGE_TOO_BIG` after the category limit; 10 MiB per uploader (`FILES_MY_STAGING_FULL`), 20 MiB form pool (`FILES_STAGING_FULL`), the 40 MiB cap over every stage unchanged; at most `maxCount` live stages per field and record; staging for a new create-form id retires that person's own older unclaimed `formCreate` stages of that record type.
4. The scanner (`document_scan_stage`) applies the record rule by kind.
5. One publication core `document_publish_stage` (no grant); `publish_document_upload` is its wrapper and refuses non-`attach` stages; `apply_form_documents` (runtime only) claims after the write: pointer, epoch, stored row `FOR SHARE`, documents lock, then each stage by the caller's own principal; receipt first; kind, entity, field, record; owner scope against the stored row's company; clean verdict for the writer's scanner policy; fence and epoch in the core.
6. A non-empty removals list is refused (`FILES_REMOVE_NOT_YET`), never ignored. `unstage_document_upload` retires only the caller's own unclaimed form stage; anything else is the same not found.
7. Form refusals carry the `FILES_*` key (D8) in the SQLSTATE HINT and the §4.7 sentence as the message; `attach` refusals keep their messages (the core adds a hint only).

## Decisions

- `apply_form_documents` takes no company: it reads the stored row's company under its lock, so a request cannot steer it (note §4.3 signature was provisional).
- The core keeps the serving signature's unused `category_limit`/`retention` parameters so DOCS-1's caller-value controls still mutate a live, compiling definition.
- C19's mutation is "form pool raised to the tenant cap"; the note's "sum over all kinds" would not turn the stated test red (it blocks form stages, not uploads).
- C2's mutation drops the company comparison (there is no request company to compare with, see the first decision).
- C7 is shown with a stage re-owned by an admin to a person without attach (that person cannot stage); C3 aligns the second tenant's epoch to the first so only the tenant term stands between them.
- FILES-STAGING-DESIGN record: its "CI tier: pending quick" (refused by the queue) now names this branch's green full run, which carries the note.
- Rulings recorded in note §11 (first commit); ADR-0078 D5 line covers expiry, pool and per-uploader cap only.
- New shard 59 (two tenant installs and two Customize activations, about 320 s locally); no shard had room.

## Controls

`test/evidence/FILES-STAGING-1.expected-red.json`, 11 entries, all red on CI then restored: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47680894176
c1-claim-principal -> C1 · c2-stored-company -> C2 · c3-claim-tenant -> C3 · c5-receipt-first -> C5 · c6-current-policy -> C6 · c7-attach-authority -> C7 · c8-fence-epoch -> C8 · c12-absent-probe -> C12 · c17-kind-field -> C17 · c18-unstage-principal -> C18 · c19-form-pool -> C19.
DOCS-1's seven publish/stage entries moved their target to 0128 (same text): five red on https://github.com/rainerp-com/2rain-greenfield/actions/runs/47681059512; `documents-publication-audit` and `documents-stored-quota` fail the runner identically on main 79fdcdac3 (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47684574638): undeclared collateral subtests, pre-existing (Filed).

## Gates

Full CI green on 66c1ad16f (run above). Local: tsc, eslint, prettier, `check-expected-red.sh` validate, migrations 1-128 apply, `check:schema` PASS (snapshot regenerated locally on the pinned image; fresh-tenant replay snapshot unchanged), `document-form-staging` 18/18 twice, architecture 364 pass; 3 red are the root-container lock cases (environmental, as FILES-DROPZONE-1 recorded). `check-records.sh` report-only findings belong to other packets.

## Test it yourself

Against Docker: `node --import tsx --test test/postgres/document-form-staging.test.ts` (about 6 minutes). It builds an Equipment type with a Photos field in two businesses and shows, in plain steps: two photos added before Save attach with the record, once; a colleague, another company or another business cannot take your waiting photo; a stale scan or a changed permission refuses Save; a 12 MB photo gets "Too large to add before saving…"; a reload frees your old waiting photos; idle waiting photos never block a detail-page upload; "remove" is refused until slice 4.

## Owed

- Slice 2: create/edit surface resolver, `mode=stage`/`unstage`, `documentClaims` in the gateway (digest, channel refusal, scanner policy on the invocation), the call after RESET ROLE, refusal mapping (`D0415`, `D0503` and the hint), C4, C11, C20.
- Slice 3 (check 3, A): the tile re-shows the person's own live stages for an edit form's record and field. Slice 4: removal, retirements, reliances, item 7; delete `FILES_REMOVE_NOT_YET`.
- Customer uploads (X14-CUSTOMER-LINKS-S2, PR #204, its 0128): not on main at this record. Trial merge of its head 3bf4be634 with this migration renumbered to 0129: `customer-link-uploads` green locally with an added step "a contact stage is an attach stage outside the form pool" (stage_kind `attach`; two staff fill the 20 MiB form pool with 1 MiB files while the contact stage is live). 0128 needs no change. When it lands: merge main, `renumber-migrations.mjs`, regenerate snapshots, add that step, full CI.
- PDF issue under a full form pool is not exercised separately: generated stages take the same `attach` branch as the detail-page upload that is.

## Filed

- DOCS-1 controls `documents-publication-audit` and `documents-stored-quota` do not declare the later subtests their mutation also fails; red on main as well.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILES-STAGING-1","base":"79fdcdac3efdd4f89d7be78bc655afeba60ac18e","head":"66c1ad16f6ce28f79fef508748128537d12df5cf","changedPaths":[".github/workflows/ci.yml","db/migrations/0128_files_form_staging.sql","db/schema.snapshot.json","docs/decisions/ADR-0078-governed-documents-files-templates-and-signatures.md","docs/design-notes/FILES-STAGING.md","docs/execution/packets/FILES-STAGING-DESIGN.md","docs/execution/reviews/FILES-STAGING-design-check3.md","docs/execution/reviews/FILES-STAGING-design-confirm.md","docs/execution/reviews/FILES-STAGING-design-read.md","package.json","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/DOCS-1.expected-red.json","test/evidence/FILES-STAGING-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/document-form-staging.test.ts"],"symbols":[{"path":"test/postgres/document-form-staging.test.ts","name":"FORM_STAGING_TEST"}]}
```
