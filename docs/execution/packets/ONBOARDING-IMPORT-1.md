# ONBOARDING-IMPORT-1 · Import scalar records into the working company

A clerk opens a declared import Task from a List, uploads CSV, maps columns, rehearses the real Create operation and confirms the reviewed rows once. Reopening the receipt shows the records created.
Executable tip `248b0d69b1b5ae95f4e3461ee3589690f7b822e1` on `packet/ONBOARDING-IMPORT-1-s1`. S1a and S1b, gap X37. Critical paths include trust, authority, SQL grants and forced RLS.
Evidence at the executable tip: [five refusal-bearing files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46325159889) and [interactive, floor, seam and tenant checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46325194377) passed. [Eight expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46325182712) passed with all eight mutations killed and restored. [CI-9 snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323450040) and [migration convergence and tenant isolation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323836767) passed.

**Rule 17.** Any release may declare a scalar Create import by canonical IDs. A fabricator loading steel grades, a rental and repair shop loading suppliers, and a distributor loading items use the same component, parser, mapper, transaction and writer unchanged.

## Claims and design-read amendments

1. Finding 10, S1a. A server-issued context joins the trust service and press interpreter on one PostgreSQL client. Interactive create and replay preserve the complete wire result. Only the host finalizes the transaction.
2. Finding 10, S1b. The registered Task binds the active release's Create, List, Get and writable scalar inputs. Upload, rehearsal, confirmed commit and scoped result have released contracts. A capability child needs a declared context-joining executor or gets `import.targetUnavailable`.
3. Finding 4. Migration 0087 binds grant mode, attempt and request key. A deferred SQL trigger refuses a forced rehearsal COMMIT with `import.rehearsalCannotCommit`. Consumption checks the marker in both directions. Commit has another request key.
4. Finding 6. The human decision covers job ID, revision, original SHA-256, mapping/parser hash, row count and rehearsal result digest. Commit locks the active release, policy and job, recomputes all six and compares the complete typed Create and governed Get envelopes, except the paths that Create declares provisional.
5. Finding 1. One receipt seals a job against revision or replay. Its unique key reserves tenant, environment, company, declaration, mode, file hash, mapping/parser hash and source row range in the business transaction. A new matching job gets `import.alreadyCommitted` with the earlier receipt ID. A lost COMMIT reply recovers that receipt.
6. Finding 13. A scanner attests the original bytes and digest. Artifacts, attempts, findings and receipts stay under company and principal scope. The scheduler logs attempts and admits ten rehearsals per principal, tenant and environment per civil minute. The eleventh is logged as rate-limited.
7. Finding 14. The host forces deferred writer checks at the final boundary. A deferred failure is job-wide and leaves zero saved. Attempts record the last evaluated row on timeout. Deadlock or serialization failure gets one whole-job retry within a monotonic 30-second budget.
8. Finding 15. UTF-8 CSV is bounded to 1 MiB, 200 records, 64 columns and 16 KiB per decoded cell. Text is literal. Exact decimal and money inputs allow minus only for signed fields. Parentheses, currency signs and grouping refuse. Empty omits the operand and `0.00` supplies zero.

## Controls

All eight mutations run on CI with independent observations. Each must kill the stated test and restore it on the unmodified source.

| Manifest entry | Observation |
| --- | --- |
| `import-host-atomic-write` | A successful child Create and its trust receipt roll back with the host. |
| `import-rehearsal-commit-fence` | Forced COMMIT refuses and leaves zero rehearsal markers. |
| `import-grant-requires-marker` | An ordinary transaction cannot spend an attempt-bound rehearsal grant. |
| `import-grant-matches-mode` | Grant mode must match the transaction marker. |
| `import-deferred-writer-refusal` | Rehearsal exposes the writer's deferred refusal before rollback. |
| `import-source-reservation` | Reuploading three keyless rows leaves three records. Removing the reservation produces six. |
| `import-stored-company` | A serving-role query scoped to North sees only the North job when it asks for both companies' IDs. |
| `import-cross-field-validation` | The imported row receives the same declared cross-field refusal and anchor as interactive Create. |

## Checklist

checklist: pass

1. Company and current read grants protect jobs, artifacts, findings and receipts. Independent serving-role and HTTP observations cover foreign and unknown scopes and revoked access. Identical CSV rows posted to a foreign or unknown company return the same 404 bytes and create zero jobs.
2. Declaration presence selects the feature. Only releases using it take operation reader 17, query reader 10 and surface reader 71.
3. The governed Get returns a SavedDateTime object. The company-owned proof reads back 08:30 UTC with offset −07:00 at the DST fold. An ambiguous input receives the writer’s typed refusal.
4. Omitted inputs stay absent. Literal zero survives exact parsing and reaches the typed input.
5. Migrations 0087 and 0088 preserve previous signatures. The regenerated schema passed migration replay and the control selector resolved the live SQL and form mutation targets.
6. Every row runs through the normal Semantic Operation, grants, press validation, unique index, numbering, company scope, locks, trust and governed read-back. A conflict introduced at row 3 after review rolls back the first two rows.
7. Files evidence covers all five test files matching changed import refusal codes or wording, including ledger, semantic gateways, CSV, Task and composed HTTP/PostgreSQL.
8. Every SQL mutation retains all bound `$n` parameters. The controls observe the changed behavior after execution.

## Test it yourself

In a release with the sample company-owned Customer declaration and a configured scanner, open its import Task in North. Upload this file and map both headers to the suggested fields.

```csv
Customer Code,Trading Name
C-001,"Apex, West"
c-001,Apex Service
C-003,North Works
```

1. Rehearse. Rows 1 and 3 pass. Row 2 names Customer Code, column 1 and `MODULE_UNIQUE_VIOLATION`. Zero customers are saved and confirmation is unavailable.
2. Upload a corrected file with C-002 in row 2. Rehearse, confirm once and reopen twice. The same receipt identifies three new customers and three child invocations.
3. The hosted fixture runs these steps, the keyless replay and the two-company case with `gh workflow run evidence.yml --ref main -f mode=files -f ref=248b0d69b1b5ae95f4e3461ee3589690f7b822e1 -f files=test/postgres/record-import.test.ts`. It uses the isolated scanner fixture.

## Gates and delivery

Local build typecheck, ESLint on changed TypeScript, Prettier and all 12 tests in the touched unit files passed. The regenerated schema snapshot came from CI-9. Migrations are `0087_record_writer_attempts.sql` and `0088_record_import_jobs.sql`. S1 provides scalar creates. Reference resolution, updates and opening positions are covered by later slices. Rule 21(c) defers the preceding-binary proof for operation 17, query 10 and surface 71 to first-tenant admission. The lead owns its entry in the external FIRST-TENANT-OWED register.

- Earlier S1a and internal rehearsal · **passed** · S1a interactive parity [46305644949](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305644949). S1a writer, five controls, CI-9 [46307328849](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307328849), [46307332638](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307332638), [46307336593](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307336593). Migration and tenant census [46307967839](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307967839). CSV and mapping [46310024698](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310024698). Private rehearsal and five controls [46311868363](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311868363), [46311897543](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311897543).
- Earlier S1a and internal rehearsal · **failed before correction** · S1a migration gap [46306597426](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597426), [46306597603](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597603), [46306597604](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597604). 0087 loader [46307197654](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307197654), [46307201547](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307201547), [46307205492](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307205492). Missing test selector [46307815333](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307815333). Gateway wording assertion [46310258539](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310258539), [46310594222](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310594222).
- Task, job and receipt · **passed** · Original five controls, then registered Task [46320976408](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320976408), [46321412617](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321412617). Interim CI-9, then migration and tenant tests [46321739652](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321739652), [46322364925](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322364925). Company and keyless proofs [46322844782](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322844782).
- Task, job and receipt · **failed before correction** · Task renderer seam [46320976337](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320976337). 0088 SQL loader [46321629084](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321629084), [46321629262](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321629262). Scanner fixture isolation [46321739648](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321739648), [46321871705](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321871705). Reused request ID for creation occurrences [46321939055](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46321939055), [46322220880](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322220880), [46322475432](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322475432). Fixture activation with a unique validation sample [46322600542](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322600542), [46322794617](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322794617). Operation reader and formula-rule admission [46322974810](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46322974810).
- Public HTTP and final snapshot · **passed** · CI-9, intermediate and final snapshots [46323307784](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323307784), [46323450040](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323450040). Date-time, reader and interactive suites [46323455453](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323455453). HTTP, lost COMMIT reply and row-3 rollback [46323545736](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323545736). Eight controls on the scoped form fix [46323590896](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323590896). Snapshot convergence and tenant isolation [46323836767](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323836767).
- Public HTTP and final snapshot · **failed before correction** · List-backed Task ingress [46323304484](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323304484), [46323446827](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323446827). Ambiguous legacy scoped-form mutation [46323452865](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323452865).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ONBOARDING-IMPORT-1","base":"eada00ce146ea5747511c3b3d9209a5c33b3408b","head":"248b0d69b1b5ae95f4e3461ee3589690f7b822e1","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/receiving-section.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","db/migrations/0087_record_writer_attempts.sql","db/migrations/0088_record_import_jobs.sql","db/schema.snapshot.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/record-import.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/record-import-csv.ts","packages/postgres-provider/src/record-import-decision.ts","packages/postgres-provider/src/record-import-jobs.ts","packages/postgres-provider/src/record-import-mapping.ts","packages/postgres-provider/src/record-import-rehearsal.ts","packages/postgres-provider/src/record-writer-transaction.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","packages/runtime/src/record-import.ts","packages/runtime/src/request-runtime-view.ts","packages/runtime/src/semantic-operation-gateway.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/helpers/record-import-fixture.ts","test/integration/semantic-gateways.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/module-runtime.test.ts","test/postgres/record-import.test.ts","test/unit/record-import-csv.test.ts","test/unit/record-import-task.test.ts","test/unit/record-writer-request-key.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/record-import-jobs.ts","name":"PostgresRecordImportGateway"},{"path":"packages/postgres-provider/src/record-writer-transaction.ts","name":"rehearseRecordWrites"},{"path":"apps/web/src/component-registry.ts","name":"renderRecordImportSlot"}]}
```
