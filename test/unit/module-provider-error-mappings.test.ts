import assert from 'node:assert/strict';
import test from 'node:test';
import { format } from 'node:util';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { runThenCleanup } from '../../packages/postgres-provider/src/run-then-cleanup.js';
import {
  SemanticOperationExecutionFailedError,
  typedOperationFailure,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import {
  ModuleRuntimeInterpreterError,
  translateModuleProviderError,
  type ModuleProviderErrorMapping,
} from '../../packages/postgres-provider/src/module-runtime-interpreter.js';

const entityId = 'northstar.control:entity.subject';
const storage = {
  entities: [
    {
      entityId,
      indexes: [],
      physicalTableName: 'nsm_t_control_subject',
      uniqueKeys: [],
    },
  ],
  relations: [],
} as unknown as StorageTargetPayloadV1;

test('a second module can register a typed mapping for the same SQLSTATE', () => {
  const secondModuleMapping = Object.freeze({
    providerMessage: 'PARTY_REFERENCE_IMMUTABLE',
    sqlstate: 'P0001',
    translate(input) {
      const match = /^partyId=(\S+)$/u.exec(input.detail ?? '');
      if (!match?.[1]) return null;
      return Object.freeze({
        code: 'PARTY_REFERENCE_IMMUTABLE',
        details: Object.freeze({ partyId: match[1] }),
        message: 'party reference cannot change',
        subjectId: input.subjectId,
      });
    },
  } satisfies ModuleProviderErrorMapping);

  const translated = translateModuleProviderError(
    {
      code: 'P0001',
      detail: 'partyId=party-control-17',
      message: 'PARTY_REFERENCE_IMMUTABLE',
    },
    storage,
    entityId,
    [...INVENTORY_PROVIDER_ERROR_MAPPINGS, secondModuleMapping],
  );

  assert.equal(translated.code, 'PARTY_REFERENCE_IMMUTABLE');
  assert.equal(translated.subjectId, entityId);
  assert.deepEqual(translated.details, { partyId: 'party-control-17' });
  assert.equal(translated.providerMetadata, null);
});

test('an unregistered provider failure keeps only exact schema metadata', () => {
  const rowValue = 'Customer Rowan / account 8472';
  const parameterValue = 'private-parameter-9921';
  const translated = translateModuleProviderError(
    {
      code: 'P7701',
      column: 'nsm_c_control_column',
      constraint: 'nsm_k_control_constraint',
      detail: `Key (customer_name)=(${rowValue}) was rejected`,
      message: `provider rejected row ${rowValue}`,
      parameters: [parameterValue],
      query: `UPDATE control SET value = '${parameterValue}'`,
      table: 'nsm_t_control_relation',
    },
    storage,
    entityId,
    INVENTORY_PROVIDER_ERROR_MAPPINGS,
  );

  assert.ok(translated instanceof ModuleRuntimeInterpreterError);
  assert.equal(translated.code, 'MODULE_PROVIDER_FAILURE');
  assert.equal(translated.subjectId, entityId);
  assert.equal(
    translated.message,
    'module provider rejected the operation (sqlstate=P7701 relation=nsm_t_control_relation constraint=nsm_k_control_constraint column=nsm_c_control_column)',
  );
  assert.deepEqual(translated.details, {});
  assert.deepEqual(translated.providerMetadata, {
    columnName: 'nsm_c_control_column',
    constraintName: 'nsm_k_control_constraint',
    relationName: 'nsm_t_control_relation',
    sqlstate: 'P7701',
  });
  assert.equal(Object.hasOwn(translated, 'cause'), false);
  const renderedError = [
    translated.message,
    JSON.stringify(translated),
    format('%o', translated),
  ].join('\n');
  assert.doesNotMatch(renderedError, /Customer Rowan|account 8472/u);
  assert.doesNotMatch(renderedError, /private-parameter-9921/u);
  assert.doesNotMatch(renderedError, /customer_name/u);
  assert.doesNotMatch(renderedError, /UPDATE control/u);
});

// ERROR-SURFACE-1: first error and SQLSTATE must reach the caller.
const pgError = (code: string, message: string) =>
  Object.assign(new Error(message), { code });

test('runThenCleanup keeps the first error and attaches the cleanup error', async () => {
  const first = pgError('53100', 'could not extend file');
  const second = new Error('archive failed');
  await assert.rejects(
    runThenCleanup(
      () => Promise.reject(first),
      () => Promise.reject(second),
    ),
    (error) => {
      assert.equal(error, first);
      assert.equal((error as { cleanupError?: unknown }).cleanupError, second);
      return true;
    },
  );
});

test('runThenCleanup makes the cleanup failure visible in the rendered error', async () => {
  const first = pgError('53100', 'could not extend file');
  const second = new Error('archive failed: probe records p1,p2 not archived');
  await assert.rejects(
    runThenCleanup(
      () => Promise.reject(first),
      () => Promise.reject(second),
    ),
    (error) => {
      assert.equal((error as { code?: string }).code, '53100');
      assert.ok(Object.keys(error as object).includes('cleanupError'));
      for (const text of [String(error), (error as Error).message]) {
        assert.match(text, /could not extend file/);
        assert.match(text, /cleanup also failed: archive failed/);
        assert.match(text, /probe records p1,p2 not archived/);
      }
      return true;
    },
  );
});

test('runThenCleanup wraps a non-object first error with the cleanup error', async () => {
  const second = new Error('archive failed');
  await assert.rejects(
    runThenCleanup(
      () => Promise.reject('boom'),
      () => Promise.reject(second),
    ),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.deepEqual(error.errors, ['boom', second]);
      return true;
    },
  );
});

test('runThenCleanup throws the cleanup error when only cleanup fails', async () => {
  const second = new Error('archive failed');
  await assert.rejects(
    runThenCleanup(
      async () => 1,
      () => Promise.reject(second),
    ),
    (error) => error === second,
  );
});

test('runThenCleanup returns the result and always runs cleanup', async () => {
  let cleaned = 0;
  assert.equal(
    await runThenCleanup(
      async () => 7,
      async () => void cleaned++,
    ),
    7,
  );
  assert.equal(cleaned, 1);
});

for (const code of ['53100', '53200', '53300', '57P01', '57P02', '57P03']) {
  test(`typedOperationFailure carries SQLSTATE ${code}`, () => {
    const error = typedOperationFailure(
      pgError(code, 'No space left on device'),
    );
    assert.ok(error instanceof SemanticOperationExecutionFailedError);
    assert.equal(error.code, 'SEMANTIC_OPERATION_EXECUTION_FAILED');
    assert.equal(error.sqlState, code);
    assert.equal(error.detail, 'No space left on device');
    assert.match(error.message, new RegExp(code));
  });
}

test('typedOperationFailure finds the SQLSTATE in an AggregateError and a cause', () => {
  const inner = pgError('53100', 'disk full');
  const agg = typedOperationFailure(new AggregateError([inner], 'x'));
  assert.equal(
    (agg as SemanticOperationExecutionFailedError).sqlState,
    '53100',
  );
  const caused = typedOperationFailure(new Error('wrap', { cause: inner }));
  assert.equal(
    (caused as SemanticOperationExecutionFailedError).sqlState,
    '53100',
  );
});

test('business refusals and other faults keep their classification', () => {
  const refusal = pgError('PURCHASE_ORDER_CLOSED', 'closed');
  assert.equal(typedOperationFailure(refusal), refusal);
  const unique = typedOperationFailure(pgError('23505', 'duplicate key'));
  assert.ok(unique instanceof SemanticOperationExecutionFailedError);
  assert.equal(unique.sqlState, null);
  assert.equal(unique.message, 'semantic operation execution failed');
});
