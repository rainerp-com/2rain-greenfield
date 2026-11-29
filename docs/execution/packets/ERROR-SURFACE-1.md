# ERROR-SURFACE-1

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46222396084

Status: DONE (cloud lane; pushed on branch `packet/ERROR-SURFACE-1`, no PR; merge train runs full CI)
Code tip SHA: bcaa6006bec4796d5ce44454f71b75b23e7a16e3 (this record is the commit after it)

## What changed
1. `packages/postgres-provider/src/run-then-cleanup.ts` (new) + `release-verification-service.ts`: the
   `try { ... } finally { archiveProbeRecords() }` is now `runThenCleanup`. If the body throws and cleanup also
   throws, the body's FIRST error is rethrown with the cleanup error attached as `cleanupError`
   (AggregateError([first, cleanup]) only when the first error is a primitive/unfreezable, matching
   `request-context.ts`). Cleanup-only failure throws the cleanup error.
2. `packages/runtime/src/semantic-operation-gateway.ts`: `SemanticOperationExecutionFailedError` now takes the
   cause and, for SQLSTATE class 53 (53100 disk_full, 53200, 53300 ...) and class 57 (57P01-57P03), carries
   `sqlState`, `detail`, a message with the SQLSTATE and text, and `cause`. The code stays
   `SEMANTIC_OPERATION_EXECUTION_FAILED`; non-resource faults keep the old generic message. Typed business
   refusals still pass through unchanged. `typedOperationFailure` and `resourceFaultOf` are exported for tests.
3. Record-state-writers census: every UPDATE regex in `test/architecture` is already `/iu`/`/giu`. No change; no test count moved.

## Tests run
- `test/unit/module-provider-error-mappings.test.ts` (existing listed file; 12 new tests, 14 pass): first error kept,
  cleanup-only error, primitive wrap, SQLSTATE 53100/53200/53300/57P01-03 carried, AggregateError/cause lookup, refusal/23505 unchanged.
- `test/unit/customization.test.ts`, `sales-definition.test.ts` (gateway users) pass.
- preflight: format, lint, typecheck, hygiene, expected-red, language-coverage, reachability, ci-evidence ok.
  records, lock-observability, surface fail identically on origin/main in this container (shallow clone / no Docker).
- `test/architecture`: 284/289 pass; the same 5 fail on origin/main (Docker/PostgreSQL absent). `dependency-boundaries.test.ts`
  hangs here on its postgres-leak-victim fixture (needs PostgreSQL); not run to completion.
- No PostgreSQL control added, so no evidence.yml dispatch.

## What stays narrow
- Only the semantic gateway mapping is changed; other `SemanticOperationExecutionFailedError` call sites get the generic message.
- The failure-record outcome code for resource faults stays `SEMANTIC_OPERATION_EXECUTION_FAILED`; SQLSTATE lives on the thrown error, not in the recorded row (no migration).
- No logger exists in the gateway; callers/logs see the SQLSTATE through the error message and fields.
- Review finding 1 fixed: runThenCleanup now makes cleanupError enumerable and appends the cleanup message to the thrown error message.
