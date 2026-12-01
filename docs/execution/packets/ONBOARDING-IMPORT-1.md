# ONBOARDING-IMPORT-1 · Import scalar records into the working company

Full CI passed on the executable tip `b861315cbccf3998a00c0ae6710708d2298e61fc` on `packet/ONBOARDING-IMPORT-1-s1`. S1a and S1b, gap X37. Critical paths include trust, authority, SQL grants and forced RLS.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46553011139
PR: #178 https://github.com/rainerp-com/2rain-greenfield/pull/178
Combined from #167. The writer and import jobs use migrations 0105 and 0107. Import requires operation 31, query 15 and surface 77.
**Rule 17.** Any release may declare a scalar Create import by canonical IDs. A fabricator loading steel grades, a rental and repair shop loading suppliers, and a distributor loading items use the same component, parser, mapper, transaction and writer unchanged.

## Claims and design-read amendments

1. Finding 10, S1a. A server-issued context joins the trust service and press interpreter on one PostgreSQL client. Interactive create and replay preserve the complete wire result. Only the host finalizes the transaction.
2. Finding 10, S1b. The registered Task binds the active release's Create, List, Get and writable scalar inputs. Upload, rehearsal, confirmed commit and scoped result have released contracts. A capability child needs a declared context-joining executor or gets `import.targetUnavailable`.
3. Finding 4. Migration 0105 binds grant mode, attempt and request key. A deferred SQL trigger refuses a forced rehearsal COMMIT with `import.rehearsalCannotCommit`. Consumption checks the marker in both directions. Commit has another request key.
4. Finding 6. The human decision covers job ID, revision, original SHA-256, mapping/parser hash, row count and rehearsal result digest. Commit locks the active release, policy and job, recomputes all six and compares the complete typed Create and governed Get envelopes, except the paths that Create declares provisional.
5. Finding 1. One receipt seals a job against revision or replay. Its partial unique indexes reserve tenant, environment, declaration, mode, file hash, mapping/parser hash and row range in the business transaction. Company-owned targets also reserve by company. A new matching job gets `import.alreadyCommitted` with the earlier receipt ID. A lost COMMIT reply recovers that receipt.
6. Finding 13. A scanner attests the original bytes and digest. Artifacts, attempts, findings and receipts stay under company and principal scope. The scheduler logs rehearsal attempts and admits ten per principal, tenant and environment per civil minute. Uploads have a separate ten-per-minute quota per principal and company. The scanner can attach only bytes matching a committed job’s scoped digest.
7. Finding 14. The host forces deferred writer checks at the final boundary. A deferred failure is job-wide and leaves zero saved. Attempts record the last evaluated row on timeout. Deadlock or serialization failure gets one whole-job retry within five monotonic seconds. The writer drops its connection at that deadline, including while idle between statements. Row statements and lock waits are capped at one second.
8. Finding 15. UTF-8 CSV is bounded to 1 MiB, 200 records, 64 columns and 16 KiB per decoded cell. Text is literal. Exact decimal and money inputs allow minus only for signed fields. Parentheses, currency signs and grouping refuse. Empty omits the operand and `0.00` supplies zero.

## Controls

| Manifest entry | Observation |
| --- | --- |
| `import-host-atomic-write` | A successful child Create and its trust receipt roll back with the host. |
| `import-rehearsal-commit-fence` | Forced COMMIT refuses and leaves zero rehearsal markers. |
| `import-grant-requires-marker` | An ordinary transaction cannot spend an attempt-bound rehearsal grant. |
| `import-grant-matches-mode` | Grant mode must match the transaction marker. |
| `import-deferred-writer-refusal`, `import-deferred-module-refusal` | Rehearsal exposes both ledger and module constraint refusals before rollback. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46552782288) |
| `import-source-reservation` | Importing the same three tenant-shared keyless rows from North and South leaves three records. Scoping the shared index by company produces six. |
| `import-released-ownership`, `import-reserved-digest` | A SQL reservation pins the shared Task’s released ownership. A reservation for a different digest cannot load an existing scanned artifact. |
| `import-upload-quota`, `import-upload-isolation` | Two concurrent uploads under a repeatable-read session default consume the tenth slot once and store one extra file. |
| `import-stored-company` | A serving-role query scoped to North sees only the North job when it asks for both companies' IDs. |
| `import-cross-field-validation` | The imported row receives the same declared cross-field refusal and anchor as interactive Create. |

## Checklist

checklist: pass

1. Company and current read grants protect jobs, artifacts, findings and receipts. Independent serving-role and HTTP observations cover foreign and unknown scopes and revoked access. Identical CSV rows posted to a foreign or unknown company return the same 404 bytes and create zero jobs.
2. Declaration presence selects the feature. Only releases using it take operation reader 31, query reader 15 and surface reader 77.
3. The governed Get returns a SavedDateTime object. The company-owned proof reads back 08:30 UTC with offset −07:00 at the DST fold. An ambiguous input receives the writer’s typed refusal.
4. Omitted inputs stay absent. Literal zero survives exact parsing and reaches the typed input.
5. Migrations 0105 and 0107 preserve previous signatures. The combined snapshot run regenerated both schemas after stock stack #176. The fresh-tenant replay was byte-identical. [Snapshot evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46549675636)
6. Every row runs through the normal Semantic Operation, grants, press validation, unique index, numbering, company scope, locks, trust and governed read-back. A conflict introduced at row 3 after review rolls back the first two rows.
7. Files evidence covers all five test files matching changed import refusal codes or wording, including ledger, semantic gateways, CSV, Task and composed HTTP/PostgreSQL.
8. Every SQL mutation retains all bound `$n` parameters. The controls observe the changed behavior after execution.

## Test it yourself

Open the Customer import Task in North with a configured scanner. Upload this file and map both headers.

```csv
Customer Code,Trading Name
C-001,"Apex, West"
c-001,Apex Service
C-003,North Works
```

1. Rehearse. Rows 1 and 3 pass. Row 2 names Customer Code, column 1 and `MODULE_UNIQUE_VIOLATION`. Zero customers are saved and confirmation is unavailable.
2. Upload a corrected file with C-002 in row 2. Rehearse, confirm once and reopen twice. The same receipt identifies three new customers and three child invocations.
3. The hosted fixture runs these steps, the keyless replay and the two-company case with `gh workflow run evidence.yml --ref main -f mode=files -f ref=b861315cbccf3998a00c0ae6710708d2298e61fc -f files=test/postgres/record-import.test.ts`. It uses the isolated scanner fixture.

## Fix rounds

The first round fixed the shared index, writer lifetime, child findings, scan admission and Task boundaries in `a2f815d80` and `2d620efd2`. Notes 8–10 remain due for S4 money, restore and CSV refinements. [First-round findings and evidence](https://github.com/rainerp-com/2rain-greenfield/blob/06e8edfca8b90dc89ad58e582e5ada0a5a7cf468/docs/execution/packets/ONBOARDING-IMPORT-1.md).

| Round 2 finding | Change | Commit |
| --- | --- | --- |
| Ownership and source binding | The SQL reservation reads ownership from the active Task. The serving role’s malformed insert is refused. Both job load and finalization require the reserved digest. | `b40156fa5` |
| Tenth-slot race | The upload starts at READ COMMITTED. SQL checks isolation before locking and counting. Two sessions with REPEATABLE READ defaults reach the reservation together. | `b40156fa5`, pool instrumentation `5bba70b38` |
| Child denial | A failure-only function locks the job and closes the actor’s running attempt, including after policy changes. The test advances the real epoch after rollback and reads the stored refusal and row. | `b40156fa5` |
| Company admission | SQL checks the principal’s read scope and locks the active company master before insertion. Tenant-wide unknown-company and narrowed foreign-company posts return identical 404 bodies and reserve zero jobs. | `b40156fa5` |
| Shard 3 grants | The full run on `06e8edfca` failed on these grants and dependent reachability. Five runtime column grants. Artifact SELECT matches scoped bytes and digest. Job SELECT resolves the release, mapping and attempt. Attempt SELECT reads review state and UPDATE saves findings, terms and outcome. Receipt SELECT recovers the decision and result links. | `b40156fa5`, allowlist `7aad5ad4b` |
| Migration loader | Closed the function body using the repository’s migration syntax. | `015b6fcc8` |

Round 2 used merge `559061c06` over main `69247dba2`. Merge `916824b4d7` took TRAIN-AO main `7c59b6f478`. Merge `d71a195186` took main `75adba2b93`, moving the import migrations to 0092 and 0093 and the reader rungs to surface 73, operation 24 and query 13. [CI-9 regenerated both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46397331494). [Composed import proof](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46340210870) passed. [Shard 3 grant test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46339818062/job/141588625719) passed. [CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46339814140) supplied the migration snapshot in `bf02e21fc` and confirmed identical fresh-tenant replay output. [Merge CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46352876063) supplied the cumulative migration snapshot and confirmed the replay snapshot was byte-identical. On `fccacf4b0`, all five [targeted files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46353781025) and all twelve [expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46353781128) passed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ONBOARDING-IMPORT-1","base":"f62904aac1f74a493705e07d97d14ff18168491e","head":"b861315cbccf3998a00c0ae6710708d2298e61fc","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/receiving-section.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","db/migrations/0098_record_writer_attempts.sql","db/migrations/0099_record_import_jobs.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/record-import.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/record-import-csv.ts","packages/postgres-provider/src/record-import-decision.ts","packages/postgres-provider/src/record-import-jobs.ts","packages/postgres-provider/src/record-import-mapping.ts","packages/postgres-provider/src/record-import-rehearsal.ts","packages/postgres-provider/src/record-writer-transaction.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","packages/runtime/src/record-import.ts","packages/runtime/src/record-writer-host.ts","packages/runtime/src/request-runtime-view.ts","packages/runtime/src/semantic-operation-gateway.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/fixtures/g2/language-conformance/decisions/ONBOARDING-IMPORT-1.json","test/helpers/reachability-producers.ts","test/helpers/record-import-fixture.ts","test/helpers/web-surface-contract.ts","test/integration/semantic-gateways.test.ts","test/postgres/application-grants.tsv","test/postgres/ledger-books-by-hand.test.ts","test/postgres/module-runtime.test.ts","test/postgres/record-import.test.ts","test/unit/record-import-csv.test.ts","test/unit/record-import-task.test.ts","test/unit/record-writer-request-key.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/record-import-jobs.ts","name":"PostgresRecordImportGateway"},{"path":"packages/postgres-provider/src/record-writer-transaction.ts","name":"rehearseRecordWrites"},{"path":"apps/web/src/component-registry.ts","name":"renderRecordImportSlot"}]}
```
