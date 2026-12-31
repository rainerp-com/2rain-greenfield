import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import type pg from 'pg';

import {
  createRequestWorkProbe,
  meterPoolStatements,
  parseServerTiming,
  RequestWorkMeter,
  serverTimingValue,
} from '../../packages/postgres-provider/src/request-work-meter.js';

const roleCheck = `SELECT current_user AS role FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`;
const identity = `SELECT set_config('north_star.tenant_id', $1, true)`;
const epoch = `SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id = $1`;
const read = `SELECT record_id FROM north_star_module.t WHERE record_id = $1`;

/** One trusted request transaction, as request-context.ts sends it. */
function envelope(meter: RequestWorkMeter, client: object, body: () => void) {
  meter.observe(client, 'BEGIN', undefined);
  meter.observe(client, roleCheck, undefined);
  meter.observe(client, identity, ['tenant']);
  body();
  meter.observe(client, 'COMMIT', undefined);
  // PUBLISH-SPEED-1: the release cleanup is one simple query, two statements.
  meter.observe(client, 'RESET ROLE; RESET ALL', undefined);
}

const roleFacts = `SELECT current_user AS current_role,
            session_user AS session_role,
            role.rolsuper AS superuser,
            role.rolbypassrls AS bypass_rls
       FROM pg_catalog.pg_roles AS role
      WHERE role.rolname = current_user`;

test('SPEED-1 meter: a transaction is a BEGIN, never the cleanup after its COMMIT', () => {
  const meter = new RequestWorkMeter();
  const client = {};
  envelope(meter, client, () => {
    meter.observe(client, epoch, ['tenant']);
    meter.observe(
      client,
      'SET LOCAL ROLE north_star_module_runtime',
      undefined,
    );
    meter.observe(client, read, ['a']);
  });
  assert.deepEqual(meter.counts(), {
    authorization: 1,
    repeats: 0,
    statements: 9,
    transactions: 1,
  });
  // A statement outside BEGIN is its own (implicit) transaction.
  meter.observe(client, read, ['b']);
  assert.equal(meter.counts().transactions, 2);
});

test('PUBLISH-SPEED-1 meter: a merged envelope query counts as the statements the server runs, exactly as when they were sent apart', () => {
  const apart = new RequestWorkMeter();
  const merged = new RequestWorkMeter();
  const one = {};
  const two = {};
  const body = (
    meter: RequestWorkMeter,
    client: object,
    send: (meter: RequestWorkMeter, client: object, role: string) => void,
  ) => {
    meter.observe(client, 'BEGIN', undefined);
    meter.observe(client, roleCheck, undefined);
    meter.observe(client, identity, ['tenant']);
    send(meter, client, 'SET LOCAL ROLE north_star_module_runtime');
    meter.observe(client, read, ['a']);
    send(meter, client, 'RESET ROLE');
    meter.observe(client, 'COMMIT', undefined);
  };
  body(apart, one, (meter, client, role) => {
    meter.observe(client, role, undefined);
    meter.observe(client, roleFacts, undefined);
  });
  apart.observe(one, 'RESET ROLE', undefined);
  apart.observe(one, 'RESET ALL', undefined);
  body(merged, two, (meter, client, role) =>
    meter.observe(client, `${role}; ${roleFacts}`, undefined),
  );
  merged.observe(two, 'RESET ROLE; RESET ALL', undefined);
  assert.deepEqual(
    merged.counts(),
    apart.counts(),
    'a merged envelope query was not counted as the statements the server runs',
  );
  assert.deepEqual(merged.counts(), {
    authorization: 0,
    repeats: 0,
    statements: 11,
    transactions: 1,
  });
  // Only a leading role statement is split: other text stays one statement.
  const other = new RequestWorkMeter();
  other.observe({}, `SELECT 1; SELECT 2`, undefined);
  other.observe({}, `RESET ALL; RESET ROLE`, undefined);
  assert.equal(other.counts().statements, 2);
});

test('SPEED-1 meter: an identical statement repeats only with identical parameters, and the envelope never counts', () => {
  const meter = new RequestWorkMeter();
  const first = {};
  const second = {};
  envelope(meter, first, () => {
    meter.observe(first, read, ['a']);
    meter.observe(first, read, ['b']);
  });
  envelope(meter, second, () => {
    meter.observe(second, read, ['a']);
    meter.observe(second, epoch, ['tenant']);
    meter.observe(second, epoch, ['tenant']);
  });
  const counts = meter.counts();
  assert.equal(counts.transactions, 2);
  assert.equal(counts.repeats, 2, 'read(a) again and the epoch again');
  assert.equal(counts.authorization, 2);
});

test('SPEED-1 meter: a metered pool counts only inside a probe, and Server-Timing round-trips', async () => {
  const sent: string[] = [];
  const pool = new EventEmitter() as unknown as pg.Pool;
  meterPoolStatements(pool);
  const client = {
    query(text: string) {
      sent.push(text);
      return Promise.resolve({ rows: [] });
    },
  };
  (pool as unknown as EventEmitter).emit('connect', client);

  await client.query('BEGIN');
  const probe = createRequestWorkProbe();
  const header = await probe.measure(async (serverTiming) => {
    await client.query('BEGIN');
    await client.query(read);
    await client.query('COMMIT');
    return serverTiming();
  });
  await client.query('COMMIT');
  assert.equal(sent.length, 5, 'every call still reaches the client');
  const parsed = parseServerTiming(header);
  assert.ok(parsed, header);
  assert.deepEqual(
    { ...parsed, milliseconds: 0 },
    {
      authorization: 0,
      milliseconds: 0,
      repeats: 0,
      statements: 3,
      transactions: 1,
    },
  );
  assert.equal(
    parseServerTiming(
      serverTimingValue(
        { authorization: 4, repeats: 3, statements: 2, transactions: 1 },
        12.5,
      ),
    )?.repeats,
    3,
  );
  assert.equal(parseServerTiming(null), null);
});

test('FILE-ROOM-1: the bytes of a file are never written out as text to be counted, and the same bytes are still a repeat', () => {
  const meter = new RequestWorkMeter();
  const client = {};
  const stored = 'SELECT platform.stage_document_upload($1)';
  const bytes = Buffer.alloc(200_000, 7);
  const written = Object.getOwnPropertyDescriptor(Buffer.prototype, 'toJSON')!;
  Object.defineProperty(Buffer.prototype, 'toJSON', {
    ...written,
    value: () => assert.fail('a file was written out as text'),
  });
  try {
    meter.observe(client, stored, [bytes]);
    meter.observe(client, stored, [Buffer.from(bytes)]);
    meter.observe(client, stored, [Buffer.alloc(200_000, 8)]);
  } finally {
    Object.defineProperty(Buffer.prototype, 'toJSON', written);
  }
  assert.equal(meter.counts().repeats, 1);
  assert.equal(meter.counts().statements, 3);
});
