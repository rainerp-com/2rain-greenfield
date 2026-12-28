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
  for (const leaked of ['hunter2', 'Acme', 'installer', 'db.internal'])
    assert.ok(!failed.detail.includes(leaked), leaked + ' reached the log');
  // Owner ruling 5 (review L2): the operator's own log keeps file paths and
  // identifier names; they are not secrets and say where to look.
  assert.match(failed.detail, /open '\/srv\/release\/app\.json'/u);
  assert.match(failed.detail, /unique constraint "release_x"/u);
  assert.match(
    failed.detail,
    /duplicate key value violates unique constraint/u,
  );
  assert.match(
    failed.detail,
    / code=23505 table=release_x constraint=release_x_key name=Error at=\S+staff-activation-failure-text\.test\.ts:\d+:\d+(?:,[^\s,]+:\d+:\d+)?$/u,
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
    owner: 'CUSTOMIZE_NOT_APPROVED: not approved',
  });
  // Retryable conditions keep theirs too; they are never stored.
  assert.equal(
    describeRefusal(Object.assign(new Error('gone'), { code: '08006' })).status,
    'WAITING',
  );
});

// ROLLBACK-DRIFT-2 slice 5: a table held for minutes (a backup, a stuck
// session) never ends an approved go-live. Waiting is not counted, whatever
// the number of passes, and the owner reads why.
test('a busy table is waiting, never a failure of the go-live', () => {
  const busy = describeRefusal(
    new CustomizationServiceRefusal(
      'CUSTOMIZE_ACTIVATION_DATABASE_BUSY',
      'Waiting for the database.',
    ),
  );
  assert.equal(busy.status, 'WAITING');
  assert.match(
    busy.owner,
    /^Waiting for the database, tried again by itself\./u,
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

// HARDEN-1 review L2, L3 (owner ruling 5): a password-like setting is
// redacted whatever its prefix, an address without a scheme is dropped, and
// the log keeps the error's name and a file:line stack for the operator.
test('the worker log redacts prefixed password settings and bare addresses and keeps a redacted stack', () => {
  const secret = 'Zq9-secret-value';
  for (const [text, kept] of [
    [`connect failed PGPASSWORD=${secret} PGUSER=ops`, 'PGPASSWORD=<redacted>'],
    [`bad setting db_password=${secret}`, 'db_password=<redacted>'],
    [
      `bad setting STAFF_DB_PASSWORD: ${secret}`,
      'STAFF_DB_PASSWORD=<redacted>',
    ],
    [`bad header api_key: ${secret}`, 'api_key=<redacted>'],
    [`cannot reach ops:${secret}@db.internal:5432/erp`, '<address>'],
    [`value "${secret} x" rejected`, '<value>'],
  ] as const) {
    const detail = workerLogDetail(new Error(text));
    assert.ok(!detail.includes(secret), text + ' leaked into the log');
    assert.ok(detail.includes(kept), kept + ' missing from ' + detail);
  }
  const bug = (() => {
    try {
      return String(
        (undefined as unknown as { release: { id: string } }).release.id,
      );
    } catch (error) {
      return error;
    }
  })();
  const detail = workerLogDetail(bug);
  assert.match(detail, / name=TypeError at=\S+\.ts:\d+:\d+/u);
  assert.match(detail, /reading 'release'/u);
  const missing = Object.assign(
    new Error(
      "ENOENT: no such file or directory, open '/srv/erp/app.compiled/x.json'",
    ),
    { code: 'ENOENT' },
  );
  assert.match(
    workerLogDetail(missing),
    /^ENOENT: no such file or directory, open '\/srv\/erp\/app\.compiled\/x\.json' code=ENOENT name=Error at=/u,
  );
});
