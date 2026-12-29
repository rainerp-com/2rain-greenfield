// BATCH-249F (R1): a Task step is recorded refused only on a door's certain
// "no". A lock wait that timed out, a cancelled statement, a serialization
// failure, a lost connection, or a code that wraps one says "busy" or "not
// known": an earlier attempt of the step may still commit, so it is never a
// refusal and the journal stays unknown.
import assert from 'node:assert/strict';
import test from 'node:test';

import { typedRefusal } from '../../apps/web/src/surface-composition.js';
import { uncertainFailure } from '../../packages/runtime/src/uncertain-failure.js';

class Named extends Error {
  constructor(
    override readonly name: string,
    readonly code: string,
    readonly details: Readonly<Record<string, string>> = {},
    readonly providerMetadata: { sqlstate: string } | null = null,
  ) {
    super(`${code}: test`);
  }
}

test('a business no from a refusal class is a refusal', () => {
  for (const failure of [
    new Named('InventoryPostingError', 'RECEIVABLES_AMOUNT_EXCEEDS_BALANCE'),
    new Named('InventoryPostingError', 'INVENTORY_STOCK_NEGATIVE'),
    new Named('ModuleRuntimeInterpreterError', 'MODULE_VALIDATION_FAILED'),
    new Named('SemanticOperationPolicyDeniedError', 'POLICY_DENIED'),
  ]) {
    assert.equal(uncertainFailure(failure), false, failure.code);
    assert.equal(typedRefusal(failure), true, failure.code);
  }
});

test('a stock posting lock timeout is never a refusal', () => {
  const failure = new Named(
    'InventoryPostingError',
    'INVENTORY_POSTING_LOCK_TIMEOUT',
    { sqlstate: '55P03', lockTimeoutMilliseconds: '15000' },
  );
  assert.equal(uncertainFailure(failure), true);
  assert.equal(typedRefusal(failure), false);
});

test('wrapped raw storage, provider, retry and busy codes are never a refusal', () => {
  for (const failure of [
    new Named('InventoryPostingError', 'INVENTORY_POSTING_STORAGE_REJECTED', {
      sqlstate: '23514',
    }),
    new Named(
      'InventoryPostingError',
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
    ),
    new Named(
      'ModuleRuntimeInterpreterError',
      'MODULE_PROVIDER_FAILURE',
      {},
      { sqlstate: '23514' },
    ),
    new Named('ModuleRuntimeInterpreterError', 'MODULE_WRITE_RETRYABLE'),
    new Named('ModuleRuntimeInterpreterError', 'MODULE_HEADER_LINES_BUSY'),
    new Named('ModuleRuntimeInterpreterError', 'MODULE_SOMETHING_TIMEOUT'),
  ])
    assert.equal(typedRefusal(failure), false, failure.code);
});

test('a timeout, cancel, serialization, deadlock or connection state is never a refusal, at any depth', () => {
  for (const state of [
    '55P03',
    '57014',
    '57P01',
    '40001',
    '40P01',
    '08006',
    '53300',
    '58030',
    'XX000',
  ]) {
    const direct = Object.assign(
      new Named('ModuleRuntimeInterpreterError', 'MODULE_X'),
      { code: state },
    );
    assert.equal(typedRefusal(direct), false, `direct ${state}`);
    const wrapped = new Named('BusinessWriteFenceError', 'FENCE');
    (wrapped as { cause?: unknown }).cause = Object.assign(new Error('pg'), {
      code: state,
    });
    assert.equal(typedRefusal(wrapped), false, `cause ${state}`);
  }
});

test('BILL-TAKEN-1: an engine that says no in words is a refusal; a bare key is not', () => {
  const said = (message: string, code = 'SEMANTIC_OPERATION_INPUT_INVALID') =>
    typedRefusal(Object.assign(new Error(message), { code }));
  assert.equal(said('Nothing new to bill on Order 1.'), true);
  assert.equal(said('docgen.unknownKey'), false);
  assert.equal(said('Nothing new to bill on Order 1.', 'OTHER'), false);
  assert.equal(said('Nothing new to bill on Order 1.', '40001'), false);
});

test('an unknown error is never a refusal', () => {
  assert.equal(typedRefusal(new Error('connection terminated')), false);
  assert.equal(typedRefusal('refused'), false);
});
