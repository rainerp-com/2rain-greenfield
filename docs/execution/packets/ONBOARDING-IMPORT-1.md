# ONBOARDING-IMPORT-1 · scalar record import

A clerk can use the existing interactive create. S1a supplies the shared writer transaction for the CSV Task planned in S1b.
Executable tip `b5f2428c5e494b74218597dcdcd57772c791973b` · base `eada00ce1` · migration 0087 · reader floors unchanged.
On the executable tip, [77 files-mode tests passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307328849), [five controls killed and restored](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307332638), and [CI-9 generated both snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307336593). Only the base schema snapshot differed. The tenant completeness manifest includes the transaction marker. Local build typecheck, touched ESLint, Prettier and the unit file passed.
Earlier runs: [initial press checkpoint, green](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305644949). The migration gap stopped [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597426), [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597603) and [snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306597604). At 7b8a03073, the migration loader refused standalone PL/pgSQL block delimiters in [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307197654), [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307201547) and [snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307205492).

**Rule 17.** A server can rehearse or commit a sequence of declared record operations under one issued request. Fabrication, rental and repair, and distribution use the same press, transactional read-back and grant fence. The host currently joins trust and interpreter calls. The import gateway and declaration-based admission of capability executors belong to S1b.

## Design amendments

| Read finding | Implementation or remaining work |
| --- | --- |
| 4 | Migration 0087 binds each booking, ledger and open-item grant to a mode and attempt. The three consumers enforce the binding at their protected UPDATE. The issuer keeps its existing interactive signature. A deferred trigger refuses rehearsal COMMIT. The host assigns mode-specific row request keys. |
| 10, S1a | The host opens READ COMMITTED with a five-second lock timeout. The press and trust opt in. An issued request and pool identify the one client. Child savepoints restore data and role on refusal. Ordinary interactive calls retain their database entry points. |
| 14 | The final boundary forces deferred writer checks under the serving login. Rehearsal forces all deferrable constraints except its unconditional COMMIT fence, then rolls back. Job-level presentation of a deferred failure belongs to S1b. |
| 1 | S1b owes one receipt per job, refusal of a fork after commit, atomic file/mapping/range reservation and `import.alreadyCommitted` with the original receipt. |
| 6 | S1b owes the six-input human confirmation, locked recomputation, and full typed result and read-back comparison with only declared provisional fields excluded. |
| 10, S1b | Job, immutable artifact, attempt scheduling and recovery, scoped reads, capability admission and registered Task remain open. |
| 13, 15 | Attempt logging and rate limiting, strict CSV limits, exact scalar parsing including declared signs and zero, and column mapping remain open. |

**Expected-red controls.** `import-host-atomic-write` (receipt visibility), `import-rehearsal-commit-fence` (forced COMMIT), `import-grant-requires-marker`, `import-grant-matches-mode`, and `import-deferred-writer-refusal`. The reservation, company-predicate and validation controls require S1b.

## Checklist

S1a checklist: pass. End-to-end import claims remain open in S1b.
- 1. The joined client is bound to the exact issued request and pool. The two-company import lookup and foreign/unknown response comparison remain in S1b.
- 2. S1a adds no released declaration or reader rung. S1b must use a declared context-joining executor.
- 3–4. S1a delegates values to the existing press. Date-time, absent inputs and zero need S1b parser evidence.
- 5. The migration adds overloads and consume triggers. All pre-existing function signatures and migration checksums are preserved.
- 6. The press runs ordinary Semantic Operations and trust writes on the joined client. The sample import's end-to-end writer test remains in S1b.
- 7. `rg -l 'import\.(grantAttemptMismatch|rehearsalCannotCommit)' test apps/web/test -g '*.ts'` selects `test/postgres/ledger-books-by-hand.test.ts`, included in files mode.
- 8. None of the five controls removes a bound query parameter.

## Test it yourself

Read the PostgreSQL checkpoint with `gh run view 46307328849 --log`. The press test reads one uncommitted record on the host connection, observes zero receipts outside it, then reads zero records after rollback. Interactive create and replay leave one receipt.

Use this CSV for S1b acceptance.

```csv
Customer Code,Trading Name
C-001,"Apex, West"
c-001,Apex Service
C-003,North Works
```

With a company-unique case-folded Code, rehearsal must identify row 2 and `MODULE_UNIQUE_VIOLATION`, and commit must create zero records. Changing row 2 to C-002 must allow one confirmed commit of three records and repeat reads of its receipt.
