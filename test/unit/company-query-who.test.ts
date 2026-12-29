/** CODE-READ-1: a company's own query is worked out for a person who asks, and
 * for nobody and nothing else. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { whoMayAsk } from '../../packages/postgres-provider/src/company-query-read.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  AuthenticatedRequestEntryAdapter,
  type AuthenticateRequest,
} from '../../packages/runtime/src/request-context.js';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SCOPE = { tenantId: id(1), environmentId: id(2), principalId: id(3) };
const context = (more: object = {}) =>
  new AuthenticatedRequestEntryAdapter((() =>
    Promise.resolve({ ...SCOPE, ...more })) as AuthenticateRequest).enter({});
const no = () => Promise.resolve(false);

test('a person who asks is answered', async () => {
  assert.equal(await whoMayAsk(await context(), no, true), null);
});

test('where the composition does not say that company code may run, nobody is', async () => {
  assert.equal(await whoMayAsk(await context(), no, false), 'notHere');
});

test('an AI employee, scheduled work and an automation are not', async () => {
  const agent = await context({
    agent: {
      issuanceId: id(4),
      humanId: id(5),
      companyId: id(6),
      approvingHumanId: null,
    },
  });
  const scheduled = await context({
    standing: {
      authorityId: id(4),
      holderId: id(5),
      companyId: id(6),
      work: `occurrence:${id(8)}:2026-06-30`,
      leaseToken: id(7),
      executor: 'robot',
    },
  });
  assert.deepEqual(
    [
      await whoMayAsk(agent, no, true),
      await whoMayAsk(scheduled, no, true),
      await whoMayAsk(await context(), () => Promise.resolve(true), true),
    ],
    ['notAPerson', 'notAPerson', 'notAPerson'],
    'somebody who is no person was answered',
  );
});

test('on the signed-in server nobody is, until a process without logins runs the code', async () => {
  const pool = {
    query: () => Promise.resolve({ rows: [{ principal: SCOPE.principalId }] }),
  };
  const staff = await staffRequestEntry(pool as never, () => ({
    tenantId: SCOPE.tenantId,
    environmentId: SCOPE.environmentId,
    digest: Buffer.alloc(32),
    foreground: true,
  })).enter({});
  assert.equal(
    await whoMayAsk(staff, no, true),
    'notHere',
    'a company’s code ran beside the logins of the signed-in server',
  );
});

test('a run of a workflow is answered, and nobody else passes as one', async () => {
  const yes = () => Promise.resolve(true);
  assert.equal(await whoMayAsk(await context(), yes, true, true), null);
  // A person, an AI employee and a composition that says no: as before.
  assert.equal(
    await whoMayAsk(await context(), no, true, true),
    'notAPerson',
    'somebody passed as a run',
  );
  const agent = await context({
    agent: {
      issuanceId: id(4),
      humanId: id(5),
      companyId: id(6),
      approvingHumanId: null,
    },
  });
  assert.equal(
    await whoMayAsk(agent, yes, true, true),
    'notAPerson',
    'somebody who is no person was answered',
  );
  assert.equal(await whoMayAsk(await context(), yes, false, true), 'notHere');
});
