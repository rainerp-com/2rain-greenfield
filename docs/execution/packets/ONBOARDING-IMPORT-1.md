# ONBOARDING-IMPORT-1 · Import scalar records into the working company

A clerk opens a declared import Task from a List, uploads CSV, maps columns, rehearses the real Create operation and confirms the reviewed rows once. Reopening the receipt shows the records created.
Fix-round executable tip `5bf3f6dead95ca2fd84c4b91b09e7e96e213085c` on `packet/ONBOARDING-IMPORT-1-s1`. S1a and S1b, gap X37. Critical paths include trust, authority, SQL grants and forced RLS.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46326192577
That run on 7e5fbcd4b ended cancelled with quality and architecture failures. The fix round uses targeted hosted evidence on the delivery tip.

**Rule 17.** Any release may declare a scalar Create import by canonical IDs. A fabricator loading steel grades, a rental and repair shop loading suppliers, and a distributor loading items use the same component, parser, mapper, transaction and writer unchanged.

## Claims and design-read amendments

1. Finding 10, S1a. A server-issued context joins the trust service and press interpreter on one PostgreSQL client. Interactive create and replay preserve the complete wire result. Only the host finalizes the transaction.
2. Finding 10, S1b. The registered Task binds the active release's Create, List, Get and writable scalar inputs. Upload, rehearsal, confirmed commit and scoped result have released contracts. A capability child needs a declared context-joining executor or gets `import.targetUnavailable`.
3. Finding 4. Migration 0087 binds grant mode, attempt and request key. A deferred SQL trigger refuses a forced rehearsal COMMIT with `import.rehearsalCannotCommit`. Consumption checks the marker in both directions. Commit has another request key.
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
| `import-deferred-writer-refusal` | Rehearsal exposes the writer's deferred refusal before rollback. |
| `import-source-reservation` | Importing the same three tenant-shared keyless rows from North and South leaves three records. Scoping the shared index by company produces six. |
| `import-stored-company` | A serving-role query scoped to North sees only the North job when it asks for both companies' IDs. |
| `import-cross-field-validation` | The imported row receives the same declared cross-field refusal and anchor as interactive Create. |

## Checklist

checklist: pass

1. Company and current read grants protect jobs, artifacts, findings and receipts. Independent serving-role and HTTP observations cover foreign and unknown scopes and revoked access. Identical CSV rows posted to a foreign or unknown company return the same 404 bytes and create zero jobs.
2. Declaration presence selects the feature. Only releases using it take operation reader 17, query reader 10 and surface reader 73.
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
3. The hosted fixture runs these steps, the keyless replay and the two-company case with `gh workflow run evidence.yml --ref main -f mode=files -f ref=5bf3f6dead95ca2fd84c4b91b09e7e96e213085c -f files=test/postgres/record-import.test.ts`. It uses the isolated scanner fixture.

## Fix round

| Fable finding | Change | Commit |
| --- | --- | --- |
| 1, DEFECT | Jobs pin the released ownership and receipts copy it. The shared lookup crosses working companies and returns the first receipt. The control changes only the shared index. | `a2f815d80`, shared release proof `2d620efd2` |
| 2, AMEND | An independent database connection acquires the held lock while the expired import callback is still suspended. | `a2f815d80` |
| 3, AMEND | Attempt findings survive host rollback with the child’s stable refusal, row and available field anchors. The composed test exercises a real policy denial. | `a2f815d80`, unsupported results `2d620efd2` |
| 4, AMEND | Reserve quota and job before scanning. A scoped digest foreign key prevents orphan bytes. Two uploads race for the last place and store one file. A refused scan retains its quota reservation. | `a2f815d80`, invoker-scoped quota count `2d620efd2` |
| 6 and 11, NOTE | Declared import Tasks alone accept multipart uploads and dispatch import actions. Only the writer host has the child-view token. | `a2f815d80` |

Notes 5 and 7 confirmed interactive parity and the rehearsal fence. Note 8 is due before S4 money imports (bind human and channel in SQL and restrict outcome writing). Note 9 is due for restore (transaction marker handling). Note 10 is due with CSV refinements (a blank single-column line is a visible empty row).
Gateway mapping, unit inventory and reviewed language axes landed in `347bea312`. The PostgreSQL file moved to shard 38 at 100 estimated seconds in `a2f815d80`. All six import tables were already classified (177/177). Main’s tenant tests intentionally add one to the count and create the g3_p2a probes.
Merge `559061c06` takes main `69247dba2`. Migrations remain 0087/0088. In `f89afdc7d` the renumberer moved the surface reader to 73, alongside operation 17 and query 10. Rule 21(c) defers preceding-binary proof to first-tenant admission.
[Five merged-tree files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46331750389) passed, including the web contract, suite and shard coverage, live targets and the composed PostgreSQL import. [CI-9 schema generation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46332024419) supplies the committed snapshot. [Earlier S1 gates and eight controls](https://github.com/rainerp-com/2rain-greenfield/blob/7e5fbcd4b2f89f4ad629da451092ba6e5b43f297/docs/execution/packets/ONBOARDING-IMPORT-1.md).
S1 covers scalar Create. Later slices handle references, updates and opening positions.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ONBOARDING-IMPORT-1","base":"69247dba24f87d982f35832be98a074aff3cfe0a","head":"5bf3f6dead95ca2fd84c4b91b09e7e96e213085c","changedPaths":["apps/api/src/composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/gateway-error-codes.ts","apps/web/src/receiving-section.ts","apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","db/migrations/0087_record_writer_attempts.sql","db/migrations/0088_record_import_jobs.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/date-time-field.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/record-import.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/record-import-csv.ts","packages/postgres-provider/src/record-import-decision.ts","packages/postgres-provider/src/record-import-jobs.ts","packages/postgres-provider/src/record-import-mapping.ts","packages/postgres-provider/src/record-import-rehearsal.ts","packages/postgres-provider/src/record-writer-transaction.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","packages/runtime/src/record-import.ts","packages/runtime/src/record-writer-host.ts","packages/runtime/src/request-runtime-view.ts","packages/runtime/src/semantic-operation-gateway.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/fixtures/g2/language-conformance/decisions/ONBOARDING-IMPORT-1.json","test/helpers/reachability-producers.ts","test/helpers/record-import-fixture.ts","test/helpers/web-surface-contract.ts","test/integration/semantic-gateways.test.ts","test/postgres/ledger-books-by-hand.test.ts","test/postgres/module-runtime.test.ts","test/postgres/record-import.test.ts","test/unit/record-import-csv.test.ts","test/unit/record-import-task.test.ts","test/unit/record-writer-request-key.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/record-import-jobs.ts","name":"PostgresRecordImportGateway"},{"path":"packages/postgres-provider/src/record-writer-transaction.ts","name":"rehearseRecordWrites"},{"path":"apps/web/src/component-registry.ts","name":"renderRecordImportSlot"}]}
```
