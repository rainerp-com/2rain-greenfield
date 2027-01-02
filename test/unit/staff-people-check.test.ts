/** PEOPLE-1. Only invented staff, two companies and an invented type. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';

import type { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { staffPeopleCheck } from '../../apps/api/src/staff-people-check.js';
import { SETUP_WORDS } from '../../packages/canonical-model/src/config-told.js';
import {
  checkedPeople,
  type PeopleJob,
} from '../../packages/postgres-provider/src/setup-people.js';
import {
  readStaffRoster,
  type StaffReader,
  type StaffScope,
} from '../../packages/postgres-provider/src/staff-roster.js';
import { designOf, entity, MADE_UP } from '../helpers/config-made-up.js';

const order = entity('oil_order');
const design = Buffer.from(
  JSON.stringify(
    designOf(
      MADE_UP.find(({ about }) => about.includes('approval'))!.patches(),
    ),
  ),
);
const version = '10000000-0000-4000-b000-000000000001';
const key = `staff-business:keeper:${version}`;
const read: [string, string] = [
  'northstar.app:permission.custom_oil_order_read',
  order,
];
const approve: [string, string] = [
  'northstar.app:permission.custom_oil_order_approve_send',
  order,
];
const keeper = (company: string, grants: string[][] = [read, approve]) => ({
  company,
  key,
  grants,
  version,
});
const companies = new Map([
  ['A', { name: 'East' }],
  ['B', { name: 'West' }],
]);
const scope: StaffScope = {
  pointerId: 'live',
  releaseId: 'design',
  fence: 1,
  policyEpoch: '1',
  companies,
  hidden: () => false,
};
const account = {
  principal: 'private-owner',
  tenantId: 'tenant',
  environmentId: 'test',
};
const identity = (owner = true, allowed = true) =>
  ({
    realm: account,
    account: async () => ({ ...account, owner }),
    pool: {
      connect: async () => ({
        query: async () => ({ rows: [{ allowed }] }),
        release: () => {},
      }),
    },
  }) as unknown as StaffIdentity;
const present = { kind: 'present' } as const;
const leave = { kind: 'deactivate', subject: 'private-subject' } as const;
const person = {
  staff: 'private-subject',
  name: 'Do not copy',
  previousRoleVersion: version,
  assignmentRevision: 4,
};
const review = (kind = 'revoke', extra: object[] = []) => ({
  kind: 'review' as const,
  terms: {
    kind,
    outcome: kind,
    company: 'A',
    tenant: account.tenantId,
    environment: account.environmentId,
    principal: account.principal,
    targets: [person, ...extra],
  },
});
const reader =
  (held: () => ReturnType<typeof keeper>[], context = scope): StaffReader =>
  async (who, change) => {
    const client = {
      query: async () => ({
        rows: [
          {
            desired_state: design,
            revision: '4',
            members: [
              { owner: true, selected: false, roles: [] },
              {
                owner: false,
                selected: change.kind !== 'present',
                roles: held(),
              },
              { owner: false, selected: false, roles: [keeper('B')] },
            ],
          },
        ],
      }),
    } as unknown as PoolClient;
    return readStaffRoster(client, who, change, context);
  };
const run = async (work: Uint8Array | PeopleJob) => {
  assert.ok(!('byteLength' in work));
  assert.doesNotMatch(JSON.stringify(work.companies), /private-|Do not copy/u);
  return checkedPeople(work);
};

test('losing the last approver warns before revocation, while absent, and clears on reassignment', async () => {
  let roles = [keeper('A')];
  const check = staffPeopleCheck(
    identity(),
    reader(() => roles),
    run,
  );
  assert.deepEqual(await check('session', present), []);
  const before = await check('session', review());
  assert.match(
    before.join(' '),
    /In East, this change affects who can do the work.*Send/u,
    'the revocation did not warn about the work that would wait',
  );
  assert.doesNotMatch(before.join(' '), /West|private-|Do not copy/u);
  assert.deepEqual(
    await check('session', present),
    [],
    'a review changed the staff',
  );
  roles = [];
  const now = await check('session', present);
  assert.match(
    now.join(' '),
    /In East, this work already needs someone.*Send/u,
    'the other company supplied the missing approver',
  );
  assert.doesNotMatch(now.join(' '), /West|private-|Do not copy/u);
  roles = [keeper('A')];
  assert.deepEqual(
    await check('session', present),
    [],
    'a cured fault was cached',
  );
});

test('an account leaving warns in every affected company, but a second holder suffices', async () => {
  const check = staffPeopleCheck(
    identity(),
    reader(() => [keeper('A'), keeper('B')]),
    run,
  );
  const words = (await check('session', leave)).filter((line) =>
    line.includes('Send'),
  );
  assert.equal(
    words.length,
    1,
    'removing a person missed a company or counted a second holder away',
  );
  assert.match(words[0]!, /In East, this change/u);
  assert.doesNotMatch(words[0]!, /West|private-|Do not copy/u);
});

test('a role change uses the reviewed rights and a held role uses its own version and resource', async () => {
  const reduced = {
    roleKey: 'keeper',
    roleVersion: '20000000-0000-4000-b000-000000000002',
    permissions: [read],
    release: 'design',
    fence: 1,
  };
  const check = staffPeopleCheck(
    identity(),
    reader(() => [keeper('A')]),
    run,
  );
  assert.match(
    (await check('session', review('grant', [reduced]))).join(' '),
    /this change.*Send/u,
    'a replacement role inherited the old approval',
  );
  for (const grants of [
    [read],
    [read, [approve[0]!, 'a different type']],
    [],
    [approve],
  ]) {
    const held = staffPeopleCheck(
      identity(),
      reader(() => [keeper('A', grants)]),
      run,
    );
    assert.match(
      (await held('session', present)).join(' '),
      /In East, this work.*Send/u,
      'a held version borrowed a right from the design',
    );
  }
  assert.deepEqual(
    await check('session', review('grant', [{ ...reduced, fence: 2 }])),
    [SETUP_WORDS.notChecked],
  );
  const removed = staffPeopleCheck(
    identity(),
    reader(() => []),
    run,
  );
  assert.deepEqual(await removed('session', review()), [
    SETUP_WORDS.notChecked,
  ]);
});

test('an owner needs the grant on the named role when another owner asks', () => {
  const named = designOf(
    MADE_UP.find(({ about }) => about.includes('approval'))!
      .patches()
      .map((patch) =>
        patch &&
        typeof patch === 'object' &&
        'kind' in patch &&
        patch.kind === 'requireApproval'
          ? { ...patch, approver: { kind: 'role', roleKey: 'keeper' } }
          : patch,
      ),
  );
  const old = {
    key: 'staff-business:keeper:20000000-0000-4000-b000-000000000002',
    grants: [read],
  };
  const current = { key, grants: [read, approve] };
  const owners = [
    { owner: true, role: null },
    { owner: true, role: old },
  ];
  const holders = [...owners, { owner: false, role: current }];
  const [lost, restored] = checkedPeople({
    design: Buffer.from(JSON.stringify(named)),
    companies: [
      { company: { name: 'East' }, before: holders, after: owners },
      {
        company: { name: 'West' },
        before: owners,
        after: [owners[0]!, { owner: true, role: current }],
      },
    ],
  });
  assert.ok(lost?.state === 'checked' && restored?.state === 'checked');
  assert.ok(
    lost.brings.some(({ says }) => says.includes('Send')),
    'an old named role borrowed the approval from the owner seat',
  );
  assert.deepEqual(restored.brings, []);
  assert.deepEqual(restored.stood, []);
});

test('a closed or unauthorized review makes no read, and a hidden finding names nothing', async () => {
  let calls = 0;
  const never: StaffReader = async () => {
    calls += 1;
    throw new Error('private-name');
  };
  const closed = staffPeopleCheck(identity());
  assert.deepEqual(await closed('session', review()), []);
  assert.deepEqual(
    await staffPeopleCheck(identity(false), never)('session', review()),
    [],
    'a non-owner reached the staff check',
  );
  assert.deepEqual(
    await staffPeopleCheck(identity(true, false), never)('session', leave),
    [],
  );
  assert.deepEqual(
    await staffPeopleCheck(identity(), never)('session', review('release')),
    [],
  );
  assert.equal(calls, 0, 'staff checked outside the owner review');
  const hidden = staffPeopleCheck(
    identity(),
    reader(() => [], { ...scope, hidden: () => true }),
    run,
  );
  assert.doesNotMatch(
    (await hidden('session', present)).join(' '),
    /Send|keeper|private-/u,
    'the hidden action appeared in a staff warning',
  );
  assert.deepEqual(
    await staffPeopleCheck(identity(), never)('session', present),
    [SETUP_WORDS.notChecked],
  );
  assert.deepEqual(
    await staffPeopleCheck(
      identity(),
      async () => new Promise(() => {}),
      run,
      10,
    )('session', present),
    [SETUP_WORDS.notInTime],
  );
});

test(
  'the set-up thread checks the anonymous seats in the company that loses them',
  { timeout: 120000 },
  async () => {
    const check = staffPeopleCheck(
      identity(),
      reader(() => [keeper('A')]),
      undefined,
      90000,
    );
    assert.match(
      (await check('session', review())).join(' '),
      /In East, this change.*Send/u,
    );
  },
);
