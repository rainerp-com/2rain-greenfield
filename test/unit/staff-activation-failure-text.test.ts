import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNEXPECTED_ACTIVATION_FAILURE,
  describeRefusal,
  workerLogDetail,
} from '../../apps/api/src/staff-decisions.js';
import { CustomizationServiceRefusal } from '../../packages/postgres-provider/src/customization-service.js';

// HARDEN-1 (L1, L3): an unexpected failure is stored and shown as one fixed
// sentence; the raw error goes to the worker's log only, without connection
// strings, passwords or the values the error echoes. An empty message still
// gives a non-empty reason, so the give-up row's CHECK can never refuse it.
test('an unexpected activation failure stores a fixed sentence and logs a redacted detail', () => {
  const raw = Object.assign(
    new Error(
      'duplicate key value violates unique constraint "release_x" for "Acme Ltd" ' +
        "at postgresql://installer:hunter2@db.internal:5432/erp, open '/srv/release/app.json' password=hunter2",
    ),
    { code: '23505', table: 'release_x', constraint: 'release_x_key' },
  );
  const failed = describeRefusal(raw);
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.reason, UNEXPECTED_ACTIVATION_FAILURE);
  assert.ok(failed.detail);
  for (const leaked of [
    'hunter2',
    'Acme',
    'installer',
    '/srv/release',
    'db.internal',
  ])
    assert.ok(!failed.detail.includes(leaked), leaked + ' reached the log');
  assert.match(
    failed.detail,
    /duplicate key value violates unique constraint/u,
  );
  assert.match(
    failed.detail,
    / code=23505 table=release_x constraint=release_x_key$/u,
  );

  for (const empty of [new Error(''), new Error('   '), '', undefined]) {
    const outcome = describeRefusal(empty);
    assert.equal(outcome.status, 'FAILED');
    assert.equal(outcome.reason, UNEXPECTED_ACTIVATION_FAILURE);
    assert.ok(outcome.reason.trim());
    assert.ok(workerLogDetail(empty).trim());
  }

  // Refusals keep their coded text: the owner needs the reason to fix it.
  const refused = describeRefusal(
    new CustomizationServiceRefusal('CUSTOMIZE_NOT_APPROVED', 'not approved'),
  );
  assert.deepEqual(refused, {
    status: 'REFUSED',
    reason: 'CUSTOMIZE_NOT_APPROVED: not approved',
  });
  // Retryable conditions keep theirs too; they are never stored.
  assert.equal(
    describeRefusal(Object.assign(new Error('gone'), { code: '08006' })).status,
    'WAITING',
  );
});

test('the worker log detail is bounded and linear on long input', () => {
  const long =
    "'".repeat(1) + 'a'.repeat(200_000) + ' password=' + 'x'.repeat(50_000);
  const started = performance.now();
  const detail = workerLogDetail(new Error(long));
  assert.ok(performance.now() - started < 1000);
  assert.ok(detail.length <= 500);
});
