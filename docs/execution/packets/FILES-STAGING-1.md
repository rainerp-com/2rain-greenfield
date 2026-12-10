# FILES-STAGING-1 — files on an unsaved create or edit form are staged for their uploader and claimed by the record write

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48354856417

Tier: Critical (`db/migrations/**`, RLS/grant SQL). Slice 1 of `docs/design-notes/FILES-STAGING.md` (§5 items 1-6 and the core split). Branch `packet/FILES-STAGING-1` from `origin/main` 79fdcdac3 + `origin/packet/FILES-STAGING-DESIGN`, main 064a24fb0 (DROPZONE-FLAKE) merged in; no PR (cloud lane). Fix round 1 answers `docs/execution/reviews/FILES-STAGING-1-review.md` (FIX) on code head 7e7ad00a6; 0128 edited in place (unmerged).

## Claims

1. `platform.document_upload_staging.stage_kind` (`attach` default, `formCreate`, `formEdit`; D7); a form stage has a field and no generated source; partial index on live form stages per uploader.
2. `stage_document_upload(..., source, kind)`: `attach` keeps its record rule, messages and 24 h; `formCreate` needs the create permission for the record type in that company and an id that exists nowhere in the tenant (`document_record_exists`); `formEdit` needs the live record. `stage_kind` is in the same-input replay tuple.
3. Form stages expire after 2 h; one form file at most 10 MiB (`FILES_STAGE_TOO_BIG`), one person's form stages 10 MiB (`FILES_MY_STAGING_FULL`). **Form stages are admitted only while form stages plus the file stay within 12 MiB AND stages of every kind plus the file stay within 20 MiB (`FILES_STAGING_FULL`) of the 40 MiB tenant cap.** The 20 MiB share also counts staff attach stages, including dead ones (rejected scan, refused publish) for 24 h; no minimum is promised to customer uploads. The numbers are the named constants at the top of `stage_document_upload`. At most `maxCount` live stages per field and record; staging for a new create-form id retires that person's older unclaimed `formCreate` stages of that record type, skipping (never waiting for) one a running scan holds.
4. The scanner (`document_scan_stage`) applies the record rule by kind.
5. One publication core `document_publish_stage` (no grant) compares the record revision as main does (NULL refused); `publish_document_upload` wraps it for `attach` stages only; `apply_form_documents` (runtime only) claims after the write, passing the revision it read under the row lock.
6. A non-empty removals list is refused (`FILES_REMOVE_NOT_YET`). `unstage_document_upload` retires only the caller's own unclaimed form stage; a stage a running scan holds answers `FILES_BUSY` ("This file is still being checked. Try again in a moment."), never a wait.
7. Every refusal a form request can meet carries its `FILES_*` key in the HINT and the §4.7 sentence (the READ COMMITTED guard, a server misconfiguration, excepted); `attach` refusals keep their messages and gain a hint only.

## Review round 1

| Item | Answer |
|---|---|
| 1 quota seam | Ruling applied as claim 3; ADR-0078 D5, note §4.5, D5, D11 and C19 reworded. Scenario A test: forms fill 12 MiB, a further form stage is refused, a 20 MiB staff upload publishes. Scenario B test: 18 MiB customer stages + 2 MiB form stages, a further form stage is refused, a 2 MiB staff upload publishes and a 20 MiB one still stages (the 20 MiB share limits form stages only). Controls c19-form-pool, c19-shared-cap. |
| 2 retire stall | Retire UPDATE selects `FOR UPDATE OF y SKIP LOCKED`; unstage `FOR UPDATE SKIP LOCKED` then `FILES_BUSY`. Test holds the row in another connection under `lock_timeout` 2 s: the stage returns, the held stage stays live, unstage answers busy. Controls c23-retire-skip-locked, c23-unstage-skip-locked. |
| 3 NULL revision | Core restored to main's `stored_revision IS DISTINCT FROM expected_revision`; the claim passes its locked revision. Test + control c24-null-revision. |
| 4 hints | Added (claim 7): formEdit record gone, retried tile after stale/rejected/expired, probe raise, malformed claim, claim record missing, scanner, key reuse. Tests pin `FILES_SCAN_REJECTED` and `FILES_STAGE_GONE` on retried tiles. |
| 5 C8 release half | Test activates a real release between stage and Save; controls c8-release-fence (fence term alone) and c8-release-term (`active_release` vs `release_now`). |
| 6 probes | Tests + controls c12-scanner-probe, c12-replay-probe. |
| 7 C17 split | Two subtests, controls c17-field and c17-kind; a generated stage offered as a claim is refused. |
| 8 C7 hint | Asserts `D0404` with `FILES_FIELD_UNAVAILABLE`. |
| 9 create permission | Test (role without the create operation's permission can formEdit-stage, cannot formCreate-stage) + control c9-create-granted. |
| 10 receipt-first | Kind half fixed in one line (receipt only for the wanted kind). Authority half left: the receipt is the metadata of a file this person published to the record and field they are writing; nothing attaches. |
| 11 missing keys | Fixed in one line (`coalesce` in the validation). |
| 12 owner_scope | Left fail-closed: such a stage can never be claimed (`FILES_WRONG_COMPANY`), sits inside the caps and expires in 2 h; a company check is not one line. |
| 13 definer owner | Test names `postgres` as owner of the four definer functions, shows it bypasses row security on the staging table and that `north_star_runtime` holds no table right on it (C3's premise). |
| 14 PDF half | Still owed (below). |

## Decisions

- `apply_form_documents` takes no company: it reads the stored row's company under its lock.
- The core keeps the serving signature's unused `category_limit`/`retention` so DOCS-1's caller-value controls still mutate a live definition.
- Item 3 by restoring main's comparison in the core rather than a wrapper-only check, so the receipt-first order stays main's.
- The busy refusal reuses §4.7's `FILES_BUSY` key with D0409; slice 2 maps it to a retry.
- Release activation in the test costs about 96 s; the file ran 460 s locally (estimate tag 480 s, shard 59 alone).

## Controls

`test/evidence/FILES-STAGING-1.expected-red.json`, 21 entries, each killed with the declared reason and restored green on CI at 9304c195b: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47699548688 (the later merge of main adds only the DROPZONE-FLAKE browser spec fix). The first run at 8774647c0 (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47692361678) found c8-release-fence a survivor (activation also moves the policy epoch) and c8-fence-epoch with an undeclared kill; the subtest now isolates the fence and the kill is declared.
DOCS-1's seven retargeted entries are unchanged since round 0 (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47681059512).

## Integration

Cloud lane 2026-12-09. WORK-LOG-1 (#223) landed with 0134_work_log, so by the orchestrator's ruling this migration is `0136_files_form_staging.sql` (billing holds 0135, start-guard 0137). Merged origin/main, then the BILLING-BINDINGS-1B2 tip so the migration stream is contiguous (the loader refuses a gap); that merge drops out when #227 lands. Shard 74 kept (start-guard took 75). CLASSIFIED recomputed from the merged tree (679); expectedTableCount unchanged (241). Schema snapshot regenerated under the CI collation (a local en_US database orders the two attest_booking_approval overloads differently). Full CI green on 08c82484a: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48354856417

## Gates

Full CI green on 7e7ad00a6 (run above); also green on 8774647c0 (https://github.com/rainerp-com/2rain-greenfield/actions/runs/47692358755, shard 59 job 5 min 18 s). On 9304c195b two full runs failed only in the composed browser runner (Party restart lost its connection; files-dropzone file-chooser timeout, fixed on main by DROPZONE-FLAKE, hence the merge); the first full run on 7e7ad00a6 (47706919083) failed only in the browser runner on DROPZONE-FLAKE's own page spec (`files-dropzone-page.spec.ts:288`, file-chooser timeout), unchanged code passed on the next run (Filed). Local: tsc, eslint, prettier, `check:schema` PASS (snapshot regenerated on the pinned image; fresh-tenant replay unchanged), `document-form-staging` 27/27, `expected-red-live-target` 13/13 (CLASSIFIED 610). Architecture and unit reds locally are environmental only (shallow clone `git show` of history, dirty-tree expected-red guard, root lock cases).

## Test it yourself

Against Docker: `node --import tsx --test test/postgres/document-form-staging.test.ts` (about 8 minutes). Photos added before Save attach once; a colleague, another company or another business cannot take your waiting photo; a stale scan, a changed permission or a new release refuses Save; with forms full a 20 MiB staff upload still works; a form file can be refused because staff attach stages (dead ones too, for 24 h) fill the 20 MiB share; a running scan never makes the reload rule or "x" wait.

## Confirm round (orchestrator ruling: option (a))

Wording corrected everywhere (this record, ADR-0078 D5, note §4.5/D5/C19, migration and test comments): the 20 MiB share also counts staff attach stages, dead ones included for 24 h; the claim that customers keep 8 MiB is dropped. No executable SQL changed; the migration is renumbered to 0134 and the test moved to shard 74 (main took 0128 and shard 59). Confirm items R1-R3 are carried by the full green run on 742d26f1c (line 4; also green on 453ea469d, run 48246168962); controls on the same tip: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48250518884 (all 21 FILES-STAGING-1 entries green; only DOCS-1's `documents-publication-audit` and `documents-stored-quota` fail, as filed below and in DOCS-1's own run); N1 control dropped as a proxy; O1 stated as (A)/(B) in the confirm. The confirm file `FILES-STAGING-1-confirm.md` was not on the branch, so its text could not be copied here.

## Owed

- Slice 2: surface resolver, `mode=stage`/`unstage`, `documentClaims` in the gateway, refusal mapping by hint (`FILES_BUSY` retried), C4, C11, C20. Slices 3-4 as the note says.
- **HARD GATE for slice 2:** retire dead stages (rejected scan, refused publish) so they stop holding the 20 MiB share for 24 h. Recorded, not built here.
- From the confirm read, owed (orchestrator ruling, option (a)): nits 10 and 12, and H1.
- PDF issue under full forms is not exercised separately: generated stages take the same `attach` branch as the staff upload that is.

## Filed

- DOCS-1 controls `documents-publication-audit` and `documents-stored-quota` do not declare the later subtests their mutation also fails; red on main as well.
- `files-dropzone-page.spec.ts:288` ("the add tile keeps the focus…") timed out waiting for the file chooser in run 47706919083 after DROPZONE-FLAKE.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FILES-STAGING-1","base":"064a24fb0f08dad0c28592593aa5c811779f2c3e","head":"7e7ad00a6211d36bedd8a453a7a742a0139e7ab3","changedPaths":[".github/workflows/ci.yml","db/migrations/0136_files_form_staging.sql","db/schema.snapshot.json","docs/decisions/ADR-0078-governed-documents-files-templates-and-signatures.md","docs/design-notes/FILES-STAGING.md","docs/execution/packets/FILES-STAGING-DESIGN.md","docs/execution/reviews/FILES-STAGING-1-review.md","docs/execution/reviews/FILES-STAGING-design-check3.md","docs/execution/reviews/FILES-STAGING-design-confirm.md","docs/execution/reviews/FILES-STAGING-design-read.md","package.json","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/DOCS-1.expected-red.json","test/evidence/FILES-STAGING-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/document-form-staging.test.ts"],"symbols":[{"path":"test/postgres/document-form-staging.test.ts","name":"FORM_STAGING_TEST"}]}
```
