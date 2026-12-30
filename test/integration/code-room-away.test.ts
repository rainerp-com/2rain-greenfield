/**
 * CODE-ROOM-1: while there is no room nothing of a company runs, everybody is
 * told so in words, and it is never told as the program's own fault. This file
 * never says where company code runs, so it begins with a process that said
 * nothing.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import ts from 'typescript';

import { describeRefusal } from '../../apps/api/src/staff-decisions.js';
import {
  assertSeparateWorkerAccount,
  SHARED_ACCOUNT_ACCEPTANCE,
  staffServices,
} from '../../apps/api/src/staff-services.js';
import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { loginsInReach } from '../../packages/postgres-provider/src/code-room.js';
import { saidOfRun } from '../../packages/postgres-provider/src/code-room-client.js';
import { RoomPlaces } from '../../packages/postgres-provider/src/code-room-places.js';
import {
  COMPANY_CODE_NO_ROOM,
  CompanyCodeNoRoom,
  companyCodeRunsHere,
  companyCodeRunsIn,
} from '../../packages/postgres-provider/src/company-code-place.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  evaluateApprovedLogicBlock,
  releaseLogicBlockIssues,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { verifyLogicBlockInSandbox } from '../../packages/postgres-provider/src/logic-block-verification.js';
import {
  InMemoryWorkflowRun,
  retryWorkflowStep,
} from '../../packages/postgres-provider/src/workflow-run.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';

const block = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'glow-worm-count',
  label: 'Glow-worms twice',
  description: 'A test calculation.',
  inputs: [{ key: 'seen', label: 'Seen', type: 'integer' }],
  outputs: [{ key: 'twice', label: 'Twice', type: 'integer' }],
  body: 'return { twice: input.seen * 2 };',
  examples: [{ label: 'Two', input: { seen: 2 }, output: { twice: 4 } }],
});
const approved: LogicBlockDefinition = {
  ...block,
  compiled: compileLogicBlock(block),
};
const run = () =>
  new InMemoryWorkflowRun(
    {
      executable: 'function run(sdk) { sdk.now(); }',
      sdk: {
        version: 'northstar.workflow-sdk/v4',
        declarations: '',
        release: {},
        admitCall: (call: unknown) => call,
      },
    } as never,
    { type: 'recordCreated', eventId: 'made-up' } as never,
  );

async function nothingRuns() {
  assert.deepEqual(await evaluateApprovedLogicBlock(approved, { seen: 2 }), {
    status: 'refused',
    code: 'LOGIC_BLOCK_NO_ROOM',
    message: COMPANY_CODE_NO_ROOM,
  });
  await assert.rejects(verifyLogicBlockInSandbox(block), CompanyCodeNoRoom);
  await assert.rejects(
    releaseLogicBlockIssues({ logicBlocks: [approved] }),
    CompanyCodeNoRoom,
    'a release was judged by examples that never ran',
  );
  // Neither the step's fault nor a second try of it.
  const tries: string[] = [];
  await assert.rejects(
    retryWorkflowStep(
      () => run().step(),
      (reason) => tries.push(reason),
    ),
    (error) => error instanceof CompanyCodeNoRoom,
  );
  assert.deepEqual(tries, []);
}

test(
  'a process that has not said where company code runs, runs none',
  nothingRuns,
);

test('a process that may hold a login never runs it itself, and without a room it refuses in words', async () => {
  companyCodeRunsIn('nowhere');
  assert.throws(() => companyCodeRunsHere(), /never runs beside a login/u);
  await nothingRuns();
});

test('the room goes away and comes back: nothing was blamed, and all goes on', async () => {
  const { room, state } = roomThatComesAndGoes();
  companyCodeRunsIn(room);
  state.away = true;
  await nothingRuns();
  state.away = false;
  assert.deepEqual(
    await releaseLogicBlockIssues({ logicBlocks: [approved] }),
    [],
  );
  assert.deepEqual(await evaluateApprovedLogicBlock(approved, { seen: 2 }), {
    status: 'evaluated',
    values: { twice: 4 },
  });
  assert.equal((await verifyLogicBlockInSandbox(block)).status, 'passed');
  const step = await run().step();
  assert.equal(step.kind, 'call');
  // The staff worker waits for it: no attempt is counted.
  const told = describeRefusal(new CompanyCodeNoRoom());
  assert.equal(told.status, 'WAITING');
  assert.match(told.owner, /^Programs of a company cannot run right now/u);
});

test('what a room says is held against the closed list, whatever it says', () => {
  for (const said of [
    'nonsense',
    '[]',
    'null',
    '{"kind":"done"}',
    '{"kind":"done","output":["1"]}',
    '{"kind":"done","output":"not JSON"}',
    '{"kind":"done","output":"1","executable":"another program"}',
    '{"kind":"no-room"}',
  ])
    assert.deepEqual(
      saidOfRun(said, { outputBytes: 10 }),
      { kind: 'invalid-output' },
      `a room was believed: ${said}`,
    );
  assert.deepEqual(
    saidOfRun('{"kind":"done","output":"\\"0123456789\\""}', {
      outputBytes: 10,
    }),
    { kind: 'too-large' },
  );
});

test('a save goes before pages and what nobody waits for, and turns go round', async () => {
  const places = new RoomPlaces({
    places: 4,
    ofCompany: 3,
    kept: 1,
    keptOfCompany: 1,
    waiting: 2,
  });
  const order: string[] = [];
  const ask = (company: string, rank: 'save' | 'page' | 'background') =>
    places.take(company, rank, 1_000).then((give) => {
      order.push(`${company} ${give ? rank : 'none'}`);
      return give;
    });
  const first = await ask('a', 'page');
  const second = await ask('a', 'background');
  // The last of its company, and later the last of all, are kept for a save.
  const third = ask('a', 'page');
  const other = await ask('b', 'page');
  const fourth = ask('c', 'background');
  const save = await ask('a', 'save');
  assert.ok(first && second && other && save);
  assert.equal(places.running, 4);
  const late = ask('d', 'save');
  first();
  assert.ok(await late, 'a page went before a save');
  for (const give of [second, other, save]) give();
  assert.ok((await third) && (await fourth));
  assert.deepEqual(order.slice(0, 5), [
    'a page',
    'a background',
    'b page',
    'a save',
    'd save',
  ]);
  assert.equal(await places.take('e', 'page', 0), null);
});

/** Names of what an account may hold; none has a value that means anything. */
const LOGINS = {
  STAFF_RUNTIME_DATABASE_URL: 'x',
  PGPASSWORD: 'x',
  ANTHROPIC_API_KEY: 'x',
  STAFF_RATE_KEY_FILE: 'x',
  CONTACT_CHANNEL_KEY_FILE: 'x',
  STAFF_TLS_KEY_FILE: 'x',
};
test('the keeper names what is in its reach, and shares its account with nobody', () => {
  assert.deepEqual(
    loginsInReach({ ...LOGINS, HOME: '/none' }, '/none', () => false),
    Object.keys(LOGINS).sort(),
  );
  assert.deepEqual(
    loginsInReach({ PATH: '/bin' }, '/home/room', (path) =>
      path.endsWith('.pgpass'),
    ),
    ['/home/room/.pgpass'],
  );
  assert.deepEqual(
    loginsInReach(
      { PATH: '/bin', CODE_ROOM_SOCKET: '/run/x' },
      '/none',
      () => false,
    ),
    [],
  );
  for (const beside of ['room,erp', 'worker,room', 'room,scanner'])
    assert.throws(
      () => assertSeparateWorkerAccount(staffServices(beside), {}),
      /will not start the room beside another service/u,
    );
  assertSeparateWorkerAccount(staffServices('room'), {});
  // What accepts a shared account for the others never accepts it for the room.
  assert.throws(
    () =>
      assertSeparateWorkerAccount(staffServices('room,erp'), {
        STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE,
      }),
    /will not start the room beside another service/u,
  );
});

test('every staff mode says where company code runs before it reads a login', () => {
  const file = 'apps/api/src/staff-main.ts';
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.ES2022,
    true,
  );
  const main = source.statements.find(
    (one): one is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(one) && one.name?.text === 'main',
  );
  const body = main!.body!.statements;
  const said = body.findIndex((one) =>
    one.getText(source).startsWith('companyCodeRunsIn('),
  );
  assert.ok(said > 0, 'no staff mode says where company code runs');
  // Before it stand only what starts other processes and the room itself.
  const before = body
    .slice(0, said)
    .filter(ts.isIfStatement)
    .map((one) => one.expression.getText(source));
  assert.deepEqual(before, [
    "mode === 'services'",
    "mode === 'room'",
    "mode === 'room-check'",
  ]);
  for (const one of body.slice(0, said))
    assert.doesNotMatch(
      one.getText(source),
      /databaseSetting\(|new pg\.Pool/u,
      'a login is read before it is said where company code runs',
    );
});
