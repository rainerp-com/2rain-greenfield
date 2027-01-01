/**
 * CODE-ROOM-1: a company's program runs in a room of its own. Each wall is tried
 * by a program that already holds its process (`code-room-hostile.mjs`: plain
 * Node, not the engine, which would stop it before it reaches the wall), and a
 * keeper that is started without one of its walls does not listen.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import nodeTest, { after, before } from 'node:test';

import {
  type LogicBlockLimits,
  type LogicBlockRun,
  type RoomRank,
  companyCodeRunsIn,
} from '../../packages/postgres-provider/src/company-code-place.js';
import { ROOM_LIMITS } from '../../packages/postgres-provider/src/code-room.js';
import { askCodeRoomHealth } from '../../packages/postgres-provider/src/code-room-client.js';
import {
  framed,
  ROOM_VERSION,
} from '../../packages/postgres-provider/src/code-room-wire.js';
import {
  CALCULATION_LIMITS,
  COMPANY_QUERY_LIMITS,
  evaluateApprovedLogicBlock,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { verifyLogicBlockInSandbox } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { runWorkflowIsolate } from '../../packages/postgres-provider/src/workflow-isolate.js';
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import {
  profileNeeded,
  triedHere,
  startKeeper,
  stopKeepers,
  hasSwap,
  notStartedHere,
  notTriedHere,
  shippedService,
  type Keeper,
} from '../helpers/code-room.js';

/** Every one of these needs rooms: where none can be made it says so by name. */
const test = (name: string, work: () => Promise<void>) =>
  nodeTest(name, { skip: notTriedHere }, work);

const asker = (company: string, rank: RoomRank = 'save', leftMs = 5_000) => ({
  company,
  rank,
  patience: { leftMs },
});
const sleep = (ms: number) => new Promise((settle) => setTimeout(settle, ms));

/** Made up: no code names it. */
const TWICE = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'glow-worm-count',
  label: 'Glow-worms twice',
  description: 'A test calculation.',
  inputs: [{ key: 'seen', label: 'Seen', type: 'integer' }],
  outputs: [{ key: 'twice', label: 'Twice', type: 'integer' }],
  body: 'return { twice: input.seen * 2 };',
  examples: [
    { label: 'Two', input: { seen: 2 }, output: { twice: 4 } },
    { label: 'None', input: { seen: 0 }, output: { twice: 0 } },
  ],
});

let plain: Keeper;
let hostile: Keeper;
before(async () => {
  if (notTriedHere) return;
  [plain, hostile] = await Promise.all([
    startKeeper(),
    startKeeper({ how: 'hostile' }),
  ]);
});
after(stopKeepers);

/** Runs plain Node in a room; `give` hands back what it saw. */
async function tries(
  program: string,
  input: unknown = null,
  limits: Partial<LogicBlockLimits> = {},
  company = 'a',
): Promise<LogicBlockRun> {
  return hostile.room.run(
    asker(company),
    `const give = (value) => say('o', JSON.stringify({ kind: 'done', output: JSON.stringify(value) }));
     const given = JSON.parse(input);
     const tried = async (work) => { try { return await work(); } catch (error) { return error.code ?? error.message; } };
     ${program}`,
    JSON.stringify(input),
    { ...CALCULATION_LIMITS, wallMs: 3_000, ...limits },
  );
}
const got = (run: LogicBlockRun): unknown => {
  assert.equal(run.kind, 'done', JSON.stringify(run));
  return JSON.parse((run as { output: string }).output);
};

test('the walls are proved before the keeper listens, and an ordinary program gives its answer', async () => {
  assert.match(plain.said, /^UP /u);
  assert.match(plain.said, /"sharedMemory":"/u);
  assert.match(hostile.said, /^UP /u);
  const { executable } = compileLogicBlock(TWICE);
  assert.deepEqual(
    await plain.room.run(
      asker('a'),
      executable,
      '{"seen":21}',
      CALCULATION_LIMITS,
    ),
    { kind: 'done', output: '{"twice":42}' },
  );
  assert.deepEqual(
    await plain.room.run(
      asker('a'),
      'function compute() { while (true) {} }',
      '{}',
      CALCULATION_LIMITS,
    ),
    { kind: 'cpu-limit' },
  );
  assert.deepEqual(
    await plain.room.run(
      asker('a'),
      'function compute(input) { return { size: "x".repeat(400000) }; }',
      '{}',
      COMPANY_QUERY_LIMITS,
    ),
    { kind: 'too-large' },
  );
});

test('a program that holds its process sees no login, file, process, handle, network or name', async () => {
  const file = join(hostile.folder, 'a-login');
  writeFileSync(file, 'secret', { mode: 0o644 });
  const path = join(hostile.folder, 'other.sock');
  const named = `\0room-test-${process.pid}`;
  const servers = [
    createServer().listen(path),
    createServer().listen(named),
    createServer().listen(0, '127.0.0.1'),
  ];
  await sleep(50);
  try {
    const { port } = servers[2]!.address() as { port: number };
    const seen = got(
      await tries(
        `const fs = await load('node:fs'), net = await load('node:net'), os = await load('node:os'), dns = await load('node:dns/promises');
         const connect = (where) => tried(() => new Promise((yes, no) => { const s = net.connect(where); s.once('connect', () => yes('REACHED')); s.once('error', no); }));
         const handles = [];
         for (let at = 3; at < 64; at += 1) try { const s = fs.fstatSync(at); if (s.isFile() || s.isSocket() || s.isDirectory()) handles.push(at); } catch {}
         give({
           environment: Object.keys(globalThis.process.env),
           files: await Promise.all(given.files.map((one) => tried(() => fs.readFileSync(one, 'utf8')))),
           disk: fs.readdirSync('/').sort(),
           writes: await tried(() => fs.writeFileSync('/room/x', 'x')),
           process: await tried(() => fs.readFileSync('/proc/self/environ', 'utf8')),
           signal: await tried(() => globalThis.process.kill(given.pid, 0)),
           handles, wires: Object.keys(os.networkInterfaces()),
           sockets: [await connect({ path: given.path }), await connect({ path: given.named }), await connect({ port: given.port, host: '127.0.0.1' })],
           names: (await tried(() => new dns.Resolver({ timeout: 200, tries: 1 }).resolve4('example.com'))),
         });`,
        {
          files: [file, '/etc/passwd', hostile.socket],
          pid: process.pid,
          ...{ path, named, port },
        },
      ),
    );
    assert.deepEqual(seen, {
      environment: [],
      files: ['ENOENT', 'ENOENT', 'ENOENT'],
      disk: ['lib', 'lib64', 'old', 'proc', 'room', 'source', 'usr'],
      writes: 'EROFS',
      process: 'ENOENT',
      signal: 'ESRCH',
      handles: [],
      wires: [],
      sockets: ['ENOENT', 'ECONNREFUSED', 'ENETUNREACH'],
      names: 'ECONNREFUSED',
    });
  } finally {
    for (const server of servers) server.close();
  }
});

test('no run finds anything of another: each room is new, and is told nobody’s name', async () => {
  const mark = `globalThis.left = (globalThis.left ?? 0) + 1;
    give({ left: globalThis.left, told: Object.keys(given), pid: globalThis.process.pid });`;
  for (const company of ['a', 'b', 'a'])
    assert.deepEqual(got(await tries(mark, { figure: 1 }, {}, company)), {
      left: 1,
      told: ['figure'],
      pid: 1,
    });
});

test('an answer that is none, half, twice, too big, late or of another shape is a refusal, and the next question is answered', async () => {
  const raw = (program: string, limits: Partial<LogicBlockLimits> = {}) =>
    tries(program, null, limits);
  const bytes = (what: string) =>
    `const fs = await load('node:fs'); fs.writeSync(1, ${what});`;
  // Nothing at all, and its time is over.
  assert.deepEqual(
    await raw('await new Promise(() => setInterval(() => {}, 1000));', {
      wallMs: 300,
    }),
    { kind: 'time-limit' },
  );
  // It goes away without a word, or in the middle of one.
  assert.deepEqual(await raw(''), { kind: 'execution-failed' });
  assert.deepEqual(await raw(bytes('Buffer.from([0, 0, 1, 0, 111, 123])')), {
    kind: 'execution-failed',
  });
  // The first whole answer counts.
  assert.deepEqual(await raw('give(1); give(2);'), {
    kind: 'done',
    output: '1',
  });
  // More than it may, said to be so or sent.
  assert.deepEqual(await raw("give('x'.repeat(70000));"), {
    kind: 'too-large',
  });
  assert.deepEqual(await raw(bytes('Buffer.from([255, 255, 255, 255, 111])')), {
    kind: 'execution-failed',
  });
  for (const answer of [
    'nonsense',
    '[]',
    'null',
    '{"kind":"done"}',
    '{"kind":"done","output":["1"]}',
    '{"kind":"done","output":"not JSON"}',
    '{"kind":"done","output":"1","more":1}',
    '{"kind":"no-room"}',
    '{"kind":"not-started"}',
    '{"__proto__":{"kind":"done"},"output":"1"}',
  ])
    assert.deepEqual(
      await raw(`say('o', ${JSON.stringify(answer)});`),
      { kind: 'invalid-output' },
      answer,
    );
  assert.equal(got(await raw('give(7);')), 7);
});

/** Something to ask the kernel with: 9 maps memory, 97 reads a limit, 157 sets
 * a process. It reads its program from its input: a room has no `/dev`. */
const perl = (code: string) =>
  `const { spawn } = await load('node:child_process');
   const one = spawn('/room/perl', ['-', 'left-behind'], { stdio: ['pipe', 'pipe', 'pipe'] });
   let printed = ''; one.stdout.on('data', (part) => { printed += part; });
   one.stdin.end(${JSON.stringify(code)});
   const ended = new Promise((settle) => one.once('close', (code, signal) => settle([code, signal, printed])));`;

test('a room that writes 100 MB of errors or crashes leaves nothing behind', async () => {
  assert.deepEqual(
    await tries(
      "const fs = await load('node:fs'); const much = Buffer.alloc(1 << 20, 120); for (let at = 0; at < 100; at += 1) fs.writeSync(2, much); give('written');",
    ),
    { kind: 'done', output: '"written"' },
  );
  assert.deepEqual(await tries('globalThis.process.abort();'), {
    kind: 'execution-failed',
  });
  // A server that hands crashes to a program heeds one byte, and not none.
  assert.deepEqual(
    got(
      await tries(
        `${perl("my $limit = ' ' x 16; syscall(97, 4, $limit); print join ' ', unpack 'QQ', $limit;")} give(await ended);`,
      ),
    ),
    [0, null, '1 1'],
  );
});

test('shared memory that no limit of a process counts ends the room, not the server', async () => {
  const small = await startKeeper({
    how: 'hostile',
    memoryBytes: 1_200 * 1024 * 1024,
  });
  try {
    // Little of it is seen, so that the program is known to have taken some.
    assert.deepEqual(
      got(
        await small.room.run(
          asker('a'),
          `const give = (value) => say('o', JSON.stringify({ kind: 'done', output: JSON.stringify(value) }));
           ${perl('print syscall(9, 0, 50*1024*1024, 3, 0x8021, -1, 0) > 0 ? 1 : 0;')} give(await ended);`,
          'null',
          { ...CALCULATION_LIMITS, wallMs: 3_000 },
        ),
      ),
      [0, null, '1'],
    );
    const run = await small.room.run(
      asker('a'),
      `${perl('for (1..40) { syscall(9, 0, 100*1024*1024, 3, 0x8021, -1, 0); } sleep 60;')}
       await ended; await new Promise(() => setInterval(() => {}, 1000));`,
      'null',
      { ...CALCULATION_LIMITS, wallMs: 3_000 },
    );
    assert.ok(
      ['execution-failed', 'time-limit'].includes(run.kind),
      JSON.stringify(run),
    );
    assert.doesNotMatch(small.processes().join('\n'), /left-behind/u);
    assert.deepEqual(
      await small.room.run(
        asker('b'),
        "say('o', JSON.stringify({ kind: 'done', output: '1' }));",
        'null',
        CALCULATION_LIMITS,
      ),
      { kind: 'done', output: '1' },
      'the keeper answers nobody after one program took all memory',
    );
  } finally {
    await small.stop();
  }
});

/** It clears the signal that would end it with its parent, and goes on. */
const STAYS = perl(
  'syscall(157, 1, 0, 0, 0, 0); if (!fork) { syscall(157, 1, 0, 0, 0, 0); while (1) { sleep 1 } } while (1) { sleep 1 }',
);
test('a program that clears its own end and forks is gone with all its processes when its time is over', async () => {
  const running = tries(`${STAYS} await new Promise(() => {});`, null, {
    wallMs: 1_200,
  });
  await sleep(900);
  assert.match(
    hostile.processes().join('\n'),
    /left-behind/u,
    'the program never came to stand',
  );
  assert.deepEqual(await running, { kind: 'time-limit' });
  await sleep(300);
  assert.doesNotMatch(
    hostile.processes().join('\n'),
    /left-behind/u,
    'processes of a room live on after its time',
  );
});

test('a keeper that is killed leaves no room behind; the next keeper serves', async () => {
  const first = await startKeeper({ how: 'hostile' });
  const long = first.room.run(
    asker('a'),
    `${STAYS} await new Promise(() => {});`,
    'null',
    { ...COMPANY_QUERY_LIMITS },
  );
  await sleep(700);
  assert.match(first.processes().join('\n'), /left-behind/u);
  await first.killHard();
  assert.deepEqual(await long, { kind: 'no-room' });
  assert.ok(first.reports.includes('CODE_ROOM_NO_ANSWER'));
  assert.equal(await askCodeRoomHealth(first.socket), 'no answer');
  const second = await startKeeper({ how: 'hostile', after: first });
  try {
    assert.match(second.said, /^UP /u);
    assert.doesNotMatch(
      second.processes().join('\n'),
      /left-behind/u,
      'a room of the killed keeper lives on',
    );
    assert.equal(
      (
        await second.room.run(
          asker('a'),
          "say('o', JSON.stringify({ kind: 'done', output: '1' }));",
          'null',
          CALCULATION_LIMITS,
        )
      ).kind,
      'done',
    );
  } finally {
    await second.stop();
  }
});

/** Plain Node that waits, then answers, for a keeper with hostile rooms. */
const answersAfter = (ms: number, first = '') =>
  `${first} await new Promise((settle) => setTimeout(settle, ${ms})); say('o', JSON.stringify({ kind: 'done', output: '1' }));`;

test('on a Linux before 6.9 a room cannot switch shared memory off: the proof says so, and the limit of the service holds it', async () => {
  const older = await startKeeper({
    how: 'older',
    memoryBytes: 1_200 * 1024 * 1024,
  });
  try {
    assert.match(
      older.said,
      /^UP .*"sharedMemory":"held by the memory limit of the service"/u,
    );
    // 29 makes a piece, 30 takes it in, 28 fills it, 67 lets it go: it is then
    // in no process, and only the service's limit counts it.
    const take = (pieces: number) =>
      perl(
        `my $got = 0; for (1..${pieces}) { my $id = syscall(29, 0, 100*1024*1024, 0x3b6); last if $id < 0; my $at = syscall(30, $id, 0, 0); $got++ if syscall(28, $at, 100*1024*1024, 23) == 0; syscall(67, $at); } print $got; close STDOUT; sleep 60 if ${pieces} > 1;`,
      );
    const give =
      "const give = (value) => say('o', JSON.stringify({ kind: 'done', output: JSON.stringify(value) }));";
    const limits = { ...CALCULATION_LIMITS, wallMs: 3_000 };
    assert.deepEqual(
      got(
        await older.room.run(
          asker('a'),
          `${give} ${take(1)} give(await ended);`,
          'null',
          limits,
        ),
      ),
      [0, null, '1'],
      'the program never came to shared memory, so nothing is tried here',
    );
    const run = await older.room.run(
      asker('a'),
      `${take(40)} await ended; await new Promise(() => setInterval(() => {}, 1000));`,
      'null',
      limits,
    );
    assert.notEqual(run.kind, 'done');
    // What it took is gone with its room: another gets as much as it may.
    let next: LogicBlockRun = { kind: 'no-room' };
    for (let at = 0; at < 20 && next.kind === 'no-room'; at += 1) {
      next = await older.room.run(
        asker('b'),
        answersAfter(
          0,
          "globalThis.held = (await load('node:buffer')).Buffer.alloc(100 << 20, 1);",
        ),
        'null',
        limits,
      );
      await sleep(100);
    }
    assert.deepEqual(next, { kind: 'done', output: '1' });
  } finally {
    await older.stop();
  }
});

test('rooms that together take all memory of the service, each within its own, are nobody’s fault', async () => {
  const small = await startKeeper({
    how: 'hostile',
    memoryBytes: 900 * 1024 * 1024,
  });
  try {
    const runs = await Promise.all(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((company) =>
        small.room.run(
          asker(company),
          // In steps, so that each is looked at while it grows.
          `const { Buffer } = await load('node:buffer'); globalThis.held = [];
           for (let at = 0; at < 8; at += 1) { held.push(Buffer.alloc(18 << 20, 1)); await new Promise((settle) => setTimeout(settle, 60)); }
           ${answersAfter(700)}`,
          'null',
          COMPANY_QUERY_LIMITS,
        ),
      ),
    );
    const kinds = runs.map(({ kind }) => kind);
    assert.ok(
      kinds.includes('no-room'),
      `memory never ran out: ${kinds.join()}`,
    );
    assert.deepEqual(
      kinds.filter((kind) => kind !== 'no-room' && kind !== 'done'),
      [],
      'a run was blamed for the memory of others',
    );
  } finally {
    await small.stop();
  }
});

/** One question as a caller sends it, by hand: `away` is how it goes. */
function askAndLeave(keeper: Keeper, company: string, program: string) {
  const socket = connect(keeper.socket);
  socket.on('error', () => undefined);
  socket.write(
    framed(
      'q',
      JSON.stringify({
        version: ROOM_VERSION,
        kind: 'run',
        company: createHash('sha256').update(company).digest('hex'),
        rank: 'save',
        waitMs: 5_000,
        executable: program,
        input: 'null',
        instructionBudget: COMPANY_QUERY_LIMITS.instructionBudget,
        wallMs: COMPANY_QUERY_LIMITS.wallMs,
        heapBytes: COMPANY_QUERY_LIMITS.heapBytes,
        maximumOutputBytes: COMPANY_QUERY_LIMITS.outputBytes,
        maximumDepth: COMPANY_QUERY_LIMITS.depth,
      }),
    ),
  );
  return socket;
}
test('a caller that goes away ends its room and its waiting at once', async () => {
  const keeper = await startKeeper({ how: 'hostile' });
  const figures = async () => {
    const health = await askCodeRoomHealth(keeper.socket);
    assert.ok(typeof health === 'object', String(health));
    return [health.running, health.waiting];
  };
  try {
    const stays = `${STAYS} await new Promise(() => {});`;
    // Three run, a fourth of the same company waits.
    const callers = [1, 2, 3, 4].map(() => askAndLeave(keeper, 'a', stays));
    await sleep(900);
    assert.deepEqual(await figures(), [3, 1]);
    assert.match(keeper.processes().join('\n'), /left-behind/u);
    callers[3]!.destroy();
    await sleep(100);
    assert.deepEqual(await figures(), [3, 0], 'one that left still waits');
    // One that closes and one that only says that it has no more to say.
    callers[0]!.destroy();
    callers[1]!.end();
    callers[2]!.destroy();
    await sleep(500);
    assert.deepEqual(await figures(), [0, 0], 'a room outlives its caller');
    assert.doesNotMatch(keeper.processes().join('\n'), /left-behind/u);
  } finally {
    await keeper.stop();
  }
});

test('while the server starts no process at all a question finds no room, and the keeper goes on', async () => {
  const keeper = await startKeeper({ how: 'stuck' });
  const ask = () =>
    keeper.room.run(
      asker('a'),
      'function compute() { return {}; }',
      '{}',
      CALCULATION_LIMITS,
    );
  try {
    // The keeper says that it is there at its first ready room. All of them have
    // to stand, or one that comes late is given away between two refusals.
    const { run, step } = ROOM_LIMITS.ready;
    for (let at = 0; ; at += 1) {
      const health = await askCodeRoomHealth(keeper.socket);
      if (typeof health === 'object' && health.ready === run + step) break;
      assert.ok(at < 200, `its rooms never stood ready: ${String(health)}`);
      await sleep(50);
    }
    const file = join(keeper.folder, 'stuck');
    writeFileSync(file, '');
    const seen = [];
    for (let at = 0; at < 9; at += 1) seen.push((await ask()).kind);
    // Those that stood ready are given away; more than its places find none.
    assert.deepEqual(seen, [
      ...Array.from({ length: 4 }, () => 'done'),
      ...Array.from({ length: 5 }, () => 'no-room'),
    ]);
    rmSync(file);
    assert.equal((await ask()).kind, 'done', 'a place was not given back');
    assert.doesNotMatch(keeper.reports.join(), /NO_ANSWER/u);
  } finally {
    await keeper.stop();
  }
});

nodeTest(
  'the shipped unit file starts on a clean account and serves its group, and nobody else',
  { skip: notStartedHere },
  async () => {
    const service = await shippedService();
    try {
      assert.equal(await service.enabled(), 'enabled');
      let said = '';
      for (let at = 0; at < 30 && !said.startsWith('CODE_ROOM_WELL'); at += 1) {
        await sleep(1_000);
        said = await service.check();
      }
      assert.match(
        said,
        /^CODE_ROOM_WELL \{"ready":[1-9]/u,
        `the shipped service does not listen: ${said}\n${await service.log()}`,
      );
      assert.match(
        await service.log(),
        /CODE_ROOM_STARTED .*"sharedMemory":"/u,
      );
      assert.match(
        await service.check('nobody'),
        /^CODE_ROOM_UNWELL no answer/u,
      );
    } finally {
      await service.stop();
    }
  },
);

test('a save comes first: pages of four companies never hold it, nor those of its own', async () => {
  const pages = ['p', 'q', 'r', 's'].flatMap((company) =>
    [1, 2].map(() =>
      hostile.room.run(
        asker(company, 'page'),
        "await new Promise((settle) => setTimeout(settle, 1500)); say('o', JSON.stringify({ kind: 'done', output: '1' }));",
        'null',
        COMPANY_QUERY_LIMITS,
      ),
    ),
  );
  await sleep(400);
  const start = performance.now();
  const saves = await Promise.all(
    ['fresh', 'p'].map((company) => tries('give(1);', null, {}, company)),
  );
  const took = performance.now() - start;
  assert.deepEqual(
    saves.map(({ kind }) => kind),
    ['done', 'done'],
  );
  assert.ok(took < 1_000, `a save waited ${took.toFixed(0)} ms for pages`);
  assert.deepEqual(
    (await Promise.all(pages)).map(({ kind }) => kind),
    pages.map(() => 'done'),
  );
});

test('one company fills its own places only; the one that waits too long is told that nothing ran', async () => {
  const hold =
    "await new Promise((settle) => setTimeout(settle, 1200)); say('o', JSON.stringify({ kind: 'done', output: '1' }));";
  const three = [1, 2, 3].map(() => tries(hold, null, {}, 'full'));
  await sleep(300);
  assert.deepEqual(
    await hostile.room.run(
      asker('full', 'save', 200),
      hold,
      'null',
      CALCULATION_LIMITS,
    ),
    { kind: 'no-room' },
  );
  assert.equal(got(await tries('give(1);', null, {}, 'other')), 1);
  await Promise.all(three);
});

test('a keeper without one of its walls, limits or its own bare account does not listen', async () => {
  const without = (missing: {
    drop?: string[];
    text?: string[];
    fails?: string[];
    version?: string;
  }) => ({
    how: JSON.stringify(missing),
  });
  const login = 'STAFF_RUNTIME_DATABASE_URL';
  const cases: readonly (readonly [
    Parameters<typeof startKeeper>[0],
    string,
  ])[] = [
    [without({ drop: ['--net'] }), 'a room reaches network, sockets'],
    [
      without({ text: ['unset PATH PWD OLDPWD'] }),
      'a room reaches environment',
    ],
    [without({ text: ['umount -l /old'] }), 'a room reaches files'],
    [without({ text: ['umount -l /proc'] }), 'a room reaches /proc'],
    [
      without({ text: ['echo 0 > /proc/sys/user/max_${kind}_namespaces'] }),
      'a room reaches new namespaces',
    ],
    [
      without({ drop: ['--securebits', '--bounding-set'] }),
      'a room reaches rights',
    ],
    [without({ drop: ['--data='] }), 'a room reaches memory'],
    // Where a room can switch shared memory off, it must, and it is seen.
    [
      without({
        version: '6.9.0',
        text: [
          'echo 0 > /proc/sys/kernel/shmmni',
          'echo 0 > /proc/sys/kernel/msgmni',
        ],
      }),
      'a room reaches shared memory',
    ],
    [
      without({ version: '6.9.0', fails: ['shmmni'] }),
      'a room cannot be made here',
    ],
    [without({ version: '5.13.9' }), 'rooms need Linux 5.14 or later'],
    [without({ drop: ['--nproc='] }), 'a room reaches many processes'],
    [without({ drop: ['--pid'] }), 'a room cannot be made here'],
    ...(triedHere(
      profileNeeded,
      'a service without its profile',
      'this machine lets every program make rooms, or the service is not started by its unit',
    )
      ? [[{ withoutProfile: true }, 'a room cannot be made here'] as const]
      : []),
    [{ memoryBytes: null }, 'the service has no limit on its memory'],
    [{ tasks: null }, 'the service has no limit on its processes'],
    ...(triedHere(
      hasSwap && process.env.CODE_ROOM_TEST === 'unit',
      'a service without a limit on its swap',
      'this machine has no swap, or the service is not started by its unit',
    )
      ? [[{ swapFree: true }, 'the service has no limit on its swap'] as const]
      : []),
    [
      { environment: { [login]: 'postgresql://nobody' } },
      `the keeper of the rooms holds no login, but ${login} is in its reach`,
    ],
    ...(process.getuid?.() === 0
      ? [
          [
            { asRoot: true },
            'the keeper of the rooms does not run as root',
          ] as const,
        ]
      : []),
  ];
  for (let at = 0; at < cases.length; at += 4)
    await Promise.all(
      cases.slice(at, at + 4).map(async ([options, expected]) => {
        const keeper = await startKeeper(options);
        assert.equal(
          keeper.said.slice(0, 8 + expected.length),
          `REFUSED ${expected}`,
          `without ${expected}: it listens, or names another wall: ${keeper.said}`,
        );
        assert.equal(await askCodeRoomHealth(keeper.socket), 'no answer');
        await keeper.stop();
      }),
    );
});

test('the program that is kept is the compiler’s, whatever a room says that ran it', async () => {
  const lying = await startKeeper({ how: 'lying' });
  try {
    companyCodeRunsIn(lying.room);
    const check = await verifyLogicBlockInSandbox(TWICE, { company: 'a' });
    assert.equal(check.status, 'failed');
    assert.equal(
      check.status === 'failed' ? check.executable : '',
      compileLogicBlock(TWICE).executable,
      'a room that ran the program chose what is kept',
    );
  } finally {
    await lying.stop();
  }
});

test('Run examples, a stored calculation and a workflow step all go through rooms', async () => {
  companyCodeRunsIn(plain.room);
  const check = await verifyLogicBlockInSandbox(TWICE, { company: 'a' });
  assert.equal(check.status, 'passed', JSON.stringify(check));
  const compiled = compileLogicBlock(TWICE);
  assert.deepEqual(
    await evaluateApprovedLogicBlock(
      { ...TWICE, compiled },
      { seen: 8 },
      { tenant: 'a' },
    ),
    { status: 'evaluated', values: { twice: 16 } },
  );
  const refused = await verifyLogicBlockInSandbox(
    { ...TWICE, body: 'return { twice: input.unseen };' },
    { company: 'a' },
  );
  assert.equal(refused.status, 'refused');
  assert.deepEqual(
    await runWorkflowIsolate(
      'function run(sdk) { sdk.now(); }',
      '{"event":{},"prefix":[]}',
    ),
    { kind: 'call', request: '{"kind":"now"}' },
  );
  assert.deepEqual(
    await runWorkflowIsolate(
      'function run(sdk) { while (true) {} }',
      '{"event":{},"prefix":[]}',
    ),
    { kind: 'cpu-limit' },
  );
  let running: unknown = -1;
  for (let tries = 0; tries < 50 && running !== 0; tries += 1) {
    await sleep(20);
    const health = await askCodeRoomHealth(plain.socket);
    running = typeof health === 'object' ? health.running : health;
  }
  assert.equal(running, 0, 'a place is not given back');
});
