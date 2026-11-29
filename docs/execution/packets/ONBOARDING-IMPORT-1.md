# ONBOARDING-IMPORT-1 · scalar record import

A release can now declare a CSV import Task for a record type. Its List opens File, Map, Rehearsal and Confirm through the compiled Task. Public execution still requires the durable job service.
Executable tip `08ff6f4af70b405fc20fc45e4c20e5e2434b7976` · S1a `b5f2428c5` · base `eada00ce1` · migration `0087_record_writer_attempts.sql` · surface reader 71 for a released import Task.
Evidence at S1a: [77 tests passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307328849), [all five controls killed and restored](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307332638), [CI-9 generated both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307336593). Only `db/schema.snapshot.json` differed. [Migration convergence and tenant census passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307967839).
S1b: [CSV, mapping and digest unit evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310024698) passed. [Gateway and rehearsal checkpoint](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310258539) and [six-term rehearsal evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310594222) each passed the PostgreSQL files and failed the gateway source-boundary assertion on the refusal wording. At the executable tip, [all 137 tests in five files passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311868363) and [all five controls killed and restored](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311897543). Local build typecheck, touched ESLint and Prettier, and both touched unit files passed.

**Rule 17.** A bounded table maps to ordered Semantic Operations on a declared record type. Fabrication can load grades of steel, rental and repair can load suppliers, and distribution can load items through the same parser, mapper, writer and transaction. The current internal runner rehearses scalar creates. The compiler binds the Task to the active target Create, List and Get and the Create contract’s writable fields.

## Design read

| Finding | Implementation and evidence |
| --- | --- |
| 1 | Pending. Store one committed receipt per job, prohibit forks after commit, and reserve (tenant, environment, company, declaration, mode, artifact SHA-256, mapping/parser hash, source range) with the receipt. A second job must name the earlier receipt in `import.alreadyCommitted`. |
| 4 | 0087 binds each attempt grant to mode, attempt ID, scope and principal. Its deferred trigger refuses forced rehearsal COMMIT. Consumption checks the marker and mode in SQL. Rehearsal and commit request keys differ. |
| 6 | A complete successful rehearsal produces job ID, revision, original SHA-256, mapping/parser hash, row count and ordered result digest. The digest covers both full typed envelopes, stable row IDs and order, with scalar provisional paths supplied by the host. A refusal produces no confirmation input. The released declaration derives provisional trust identities and allocated field paths from Create. Pending: attest the six terms to a human decision, recompute under lock, compare, and commit. |
| 10, S1a | READ COMMITTED, five-second lock timeout, request/pool-bound client, trust and press savepoints. The interactive create and replay test compares full wire output. |
| 10, S1b | The import channel refuses a capability without a context-joining executor declaration before preparation. The internal scalar rehearsal invokes ordinary Create and governed Get under the issued view. Pending: job and immutable scanned artifact, public upload/rehearsal/commit/result operations, active release and policy locks, attempt fence, recovery, and public execution of the compiled Task. |
| 13 | Pending: persist and rate-limit rehearsal attempts before making diagnostics available to callers. |
| 14 | The SQL host forces deferred writer checks before rollback, excluding only the unconditional rehearsal COMMIT fence. A boundary failure propagates above the row loop. Durable job-level failure reporting remains pending. |
| 15 | Literal text and strict UTF-8, bounded CSV, exact base-ten decimal and declared currency exponent. Only a declared signed field accepts a minus. Parentheses, currency signs and grouping refuse. `0.00` maps to the writer's canonical zero and an empty cell omits the input. |

**Controls.** `import-host-atomic-write` catches an escaped receipt. `import-rehearsal-commit-fence` catches a durable rehearsal. `import-grant-requires-marker` and `import-grant-matches-mode` catch mismatched spending. `import-deferred-writer-refusal` catches skipped deferred checks. The reservation, stored-company predicate and skipped-validation controls remain due.

## Checklist

S1a checklist: pass. S1b has no end-to-end sign-off.
1. The transaction binds to its issued request and pool. Rehearsal checks one issued company, the governed Get and the create writer. The two-company foreign/unknown, stored-artifact and receipt checks remain due.
2. Writable scalar fields come from the target create contract. Context joining is declared on the installed executor. The released import declaration and its operation, query and surface floors remain due.
3. Logical date-time cells enter as typed civil values with a server-selected working company. Full result digests include the governed read-back. A stored SavedDateTime and DST test through the import Task remains due.
4. The parser omits empty cells and retains zero. Tests distinguish missing values, exact decimal amounts and zero.
5. 0087 adds functions, overloads, columns and consume triggers. Existing SQL signatures and migration checksums are preserved. The strict pin ends at 0074 and build mode discovers later migrations.
6. CSV rows invoke the ordinary Semantic Operation gateway, press and trust writer. The sample fixture exercises a tenant-shared unique field. Company-owned creation, cross-field validation and committed receipt replay remain due.
7. Refusal search: `rg -l 'import\.(grantAttemptMismatch|rehearsalCannotCommit|targetUnavailable|invalidHeader|invalidUtf8|invalidMapping|invalidScalar|columnCount|fileTooLarge|cellTooLarge|tooManyRecords|tooManyColumns|invalidNewline|invalidQuote|emptyFile)' test apps/web/test -g '*.ts'`. Files evidence includes all three matches: the ledger PostgreSQL, semantic-gateways integration and CSV unit files.
8. All five control mutations preserve bound parameters.

## Test it yourself

Run `node --import tsx --test test/unit/record-import-task.test.ts test/unit/record-import-csv.test.ts`. The Task test compiles a tenant declaration, renders its four stages and rejects a field from another entity. The seven tests exercise parser limits, exact money, typed date-time, mapping and full result digests. Read the PostgreSQL test “three CSV creates rehearse through the press” in the files evidence for this sample.

```csv
Customer Code,Trading Name
C-001,"Apex, West"
c-001,Apex Service
C-003,North Works
```

Rows 1 and 3 pass. Row 2 identifies column 1 and `MODULE_UNIQUE_VIOLATION`. The internal rehearsal returns no confirmation input and leaves zero records and zero accepted receipts. Replacing row 2 with C-002 gives three successful rows and identical six-term inputs on two rehearsals. The remaining clerk-facing acceptance is one confirmed commit of three records, two reads of its original receipt, and a second upload of keyless rows refused with the earlier receipt.

Earlier evidence: [interactive press checkpoint passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305644949). The migration gap stopped [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597426), [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597603) and [snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597604). At `7b8a03073` the loader rejected standalone PL/pgSQL block delimiters in [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307197654), [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307201547) and [snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307205492). A [supplemental dispatch](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307815333) rejected the checklist's absent `expected-red-live-target.test.ts` filename before running tests.
