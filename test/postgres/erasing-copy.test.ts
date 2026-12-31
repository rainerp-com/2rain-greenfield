// postgres-suite: postgres-450 (estimate 14 s)
/**
 * OUTSIDE-1, E (migration `erasing_rules`): the sealed copy outside the database
 * and what a restore does. A "backup" here is the state of the rows written down
 * and put back, as a restore would leave them; the file outside is not touched.
 */
import assert from 'node:assert/strict';
import {
  appendFile,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';

import {
  erasingSettingsOf,
  takeOverErasing,
} from '../../apps/api/src/staff-erasing.js';
import {
  carryErasingLines,
  copyPath,
  readCopy,
} from '../../packages/postgres-provider/src/erasing-copy.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  daysFrom,
  erasingWorld,
  makeErasingTables,
  outcomeOf,
  type ErasingWorld,
} from '../helpers/erasing-world.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<EphemeralPostgres>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('erasing-copy', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
        await makeErasingTables(client);
      } finally {
        client.release();
      }
      resolve(opened);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const TABLES = [
  'erasing_counters',
  'erasing_outside',
  'erasing_holds',
  'erasing_rules',
  'erasing_nights',
  'erasing_list',
] as const;
const copyTest = (
  name: string,
  run: (
    w: ErasingWorld & {
      path: string;
      carry: () => ReturnType<typeof carryErasingLines>;
      backup: () => Promise<() => Promise<void>>;
    },
  ) => Promise<void>,
) =>
  test(name, async () => {
    const { pool, connection } = await database;
    const place = await mkdtemp(join(tmpdir(), 'erasing-copy-'));
    const w = await erasingWorld(pool, connection);
    const at = [w.scope.tenantId, w.scope.environmentId];
    try {
      await w.word(true);
      await w.settings(place);
      await w.goLive();
      await run({
        ...w,
        path: copyPath(place, w.scope.tenantId, w.scope.environmentId),
        // Every tenant of this database is carried; the others are not asked here.
        carry: async () => {
          const mine = (one: string) => one.startsWith(w.scope.environmentId);
          const { carried, differs, failed } = await carryErasingLines(
            w.workerPool,
          );
          return {
            carried,
            differs: differs.filter(mine),
            failed: failed.filter(mine),
          };
        },
        /** Writes the rows down; the answer puts them back. */
        backup: async () => {
          const kept = new Map<string, string>();
          for (const table of TABLES)
            kept.set(
              table,
              (
                await pool.query<{ rows: string }>(
                  `SELECT coalesce(json_agg(x), '[]')::text AS rows FROM platform.${table} x WHERE (tenant_id, environment_id) = ($1, $2)`,
                  at,
                )
              ).rows[0]!.rows,
            );
          return async () => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              for (const table of TABLES)
                await client.query(
                  `DELETE FROM platform.${table} WHERE (tenant_id, environment_id) = ($1, $2)`,
                  at,
                );
              for (const table of TABLES)
                await client.query(
                  `INSERT INTO platform.${table} SELECT * FROM json_populate_recordset(NULL::platform.${table}, $1)`,
                  [kept.get(table)],
                );
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
        },
      });
    } finally {
      await w.end();
      await rm(place, { recursive: true, force: true });
    }
  });
const AGO = (days: number) => daysFrom(new Date(), -days);

copyTest(
  'a hold counts at once and says that it is not yet kept outside; the copy holds no word anybody typed',
  async (w) => {
    const job = await w.doneJob(AGO(100));
    const rule = await w.holds();
    await w.hold(w.ana, job, 'Mister Smith went to court');
    const outside = async () =>
      (await w.ofRecord(w.ana, job))!.holds[0]!.keptOutside;
    assert.equal(await outside(), false);
    assert.deepEqual((await w.carry()).failed, []);
    assert.equal(await outside(), true);
    await w.stop(w.ben, rule);
    await w.carry();
    const lines = await readCopy(w.path);
    assert.deepEqual(
      lines.map(({ no, what }) => [no, what]),
      [
        [1, 'rule'],
        [2, 'hold'],
        [3, 'stop'],
      ],
    );
    const text = await readFile(w.path, 'utf8');
    assert.doesNotMatch(text, /Smith|court|Roof|555 0101/u);
    assert.ok(text.includes(job));
    // Nothing new: nothing is written twice.
    await w.carry();
    assert.equal(await readFile(w.path, 'utf8'), text);
  },
);

copyTest(
  'a worker that died between the file and the database writes no line twice',
  async (w) => {
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    await w.carry();
    await w.admin.query(
      'UPDATE platform.erasing_counters SET kept_no=0 WHERE environment_id=$1',
      [w.scope.environmentId],
    );
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    assert.deepEqual((await w.carry()).differs, []);
    assert.deepEqual(
      (await readCopy(w.path)).map(({ no }) => no),
      [1, 2],
    );
  },
);

copyTest('a copy somebody changed or cut is used by nobody', async (w) => {
  await w.hold(w.ana, await w.doneJob(AGO(1)));
  await w.hold(w.ana, await w.doneJob(AGO(1)));
  await w.carry();
  const text = await readFile(w.path, 'utf8');
  for (const [wrong, words] of [
    [text.replace('"what":"hold"', '"what":"stop"'), /line 1 is not the one/u],
    [text.split('\n').slice(1).join('\n'), /line 1 is not the one/u],
    [text.slice(0, -5), /cut off/u],
  ] as const) {
    await writeFile(w.path, wrong);
    await assert.rejects(takeOverErasing(w.admin, w.scope), words);
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    assert.match((await w.carry()).failed.join(), words);
    assert.equal(await readFile(w.path, 'utf8'), wrong);
  }
});

copyTest(
  'after a backup is put back: holds and stops later than it are there, and every rule stands still',
  async (w) => {
    const [early, late, freed] = [
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
      await w.doneJob(AGO(100)),
    ];
    const rule = await w.holds();
    await w.hold(w.ana, early!);
    const off = await w.hold(w.ana, freed!);
    await w.nights(new Date(Date.now() + 1000), 1);
    await w.carry();
    const restore = await w.backup();
    // After the backup: a hold, one taken off, and the rule stopped.
    await w.hold(w.ben, late!);
    await w.holdOff(w.ana, off);
    await w.stop(w.ana, rule);
    await w.carry();
    await restore();
    assert.equal((await w.ruleRow(rule)).state, 'live');
    assert.equal((await w.ofRecord(w.ana, late!))!.holds.length, 0);

    // The worker sees by itself that the copy knows more: no night runs.
    assert.deepEqual((await w.carry()).differs, [w.scope.environmentId]);
    assert.deepEqual(
      [(await w.ruleRow(rule)).state, (await w.ruleRow(rule)).stop_reason],
      ['stopped', 'restored'],
      'a rule that was stopped after the backup',
    );
    assert.equal(await w.night(new Date(Date.now() + 2000)), 'nothing');
    // A hold somebody presses before the copy is taken over is kept as well.
    const between = await w.doneJob(AGO(100));
    await w.hold(w.ana, between);
    const taken = await takeOverErasing(w.admin, w.scope);
    const holds = async (job: string) =>
      (await w.ofRecord(w.ana, job))!.holds.map(({ reason }) => reason);
    assert.deepEqual(await holds(early!), ['A quarrel']);
    assert.match(
      (await holds(late!))[0] ?? 'the hold after the backup is gone',
      /Taken over from the copy/u,
    );
    assert.deepEqual([taken.held, taken.off, taken.stopped], [1, 1, 0]);
    assert.deepEqual(await holds(freed!), []);
    assert.deepEqual(await holds(between), ['A quarrel']);
    // Both go on together after the last line of the copy.
    assert.deepEqual((await w.carry()).differs, []);
    assert.deepEqual((await w.carry()).failed, []);
    assert.equal(
      (await w.ofRecord(w.ana, between))!.holds[0]!.keptOutside,
      true,
    );
    // To start again it is signed by both, and stands its days anew.
    const again = await w.holds();
    await w.nights(daysFrom(new Date(), 1), 1);
    assert.deepEqual((await w.row(again, early!))!.waits, 'Do not erase');
    assert.deepEqual((await w.row(again, freed!))!.nights, 1);
  },
);

copyTest(
  'a new restore number alone stops every rule, live or half signed',
  async (w) => {
    await w.doneJob(AGO(100));
    const rule = await w.holds();
    const half = await w.prepare(w.ana, undefined, [w.east]);
    await w.sign(w.ana, half);
    await w.admin.query(
      'UPDATE platform.contact_realms SET restore_generation=gen_random_uuid() WHERE environment_id=$1',
      [w.scope.environmentId],
    );
    assert.notEqual(await outcomeOf(w.sign(w.ben, half)), 'ok');
    assert.equal(
      await w.night(new Date(Date.now() + 1000)),
      'nothing',
      'a night after a restore',
    );
    for (const id of [rule, half])
      assert.equal(
        (await w.ruleRow(id)).stop_reason,
        'restored',
        'a rule after a restore',
      );
  },
);

copyTest(
  'a copy that lacks what the database knows is not taken over',
  async (w) => {
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    await w.carry();
    const older = await readFile(w.path, 'utf8');
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    await w.carry();
    await writeFile(w.path, older);
    await assert.rejects(
      takeOverErasing(w.admin, w.scope),
      /lacks lines this database knows/u,
    );
    await writeFile(w.path, '');
    await assert.rejects(takeOverErasing(w.admin, w.scope), /lacks lines/u);
    await appendFile(w.path, older);
  },
);

copyTest(
  'a line that was cut off while it was written is written once more, and blocks nothing',
  async (w) => {
    const rule = await w.holds();
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    await w.carry();
    const whole = await readFile(w.path, 'utf8');
    // The machine stopped in the middle of the next line; the database knows it.
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    await appendFile(w.path, '{"no":3,"what":"hold","line":{"ho');
    const restore = await w.backup();
    assert.deepEqual(await w.carry(), {
      carried: 1,
      differs: [],
      failed: [],
    });
    const lines = await readCopy(w.path);
    assert.equal(lines.length, 3);
    assert.ok((await readFile(w.path, 'utf8')).startsWith(whole));
    assert.equal((await w.ruleRow(rule)).state, 'live');
    // Stopped so and a backup put back: what is whole is taken over, and said.
    await writeFile(w.path, `${whole}{"no":3,`);
    await restore();
    const taken = await takeOverErasing(w.admin, w.scope);
    assert.deepEqual([taken.cut, taken.upTo], [true, 2]);
    assert.deepEqual((await w.carry()).failed, []);
    assert.equal((await readCopy(w.path)).length, 3);
  },
);

copyTest(
  'another folder is taken only with the copy that stands in the old one',
  async (w) => {
    const rule = await w.holds();
    await w.carry();
    const next = await mkdtemp(join(tmpdir(), 'erasing-copy-next-'));
    try {
      await assert.rejects(w.settings(next), /move that file to/u);
      assert.deepEqual((await w.carry()).differs, []);
      const moved = copyPath(next, w.scope.tenantId, w.scope.environmentId);
      await rename(w.path, moved);
      await w.settings(next);
      await w.hold(w.ana, await w.doneJob(AGO(1)));
      assert.deepEqual((await w.carry()).differs, []);
      assert.equal((await readCopy(moved)).length, 2);
      assert.equal((await w.ruleRow(rule)).state, 'live');
    } finally {
      await rm(next, { recursive: true, force: true });
    }
  },
);

copyTest('two workers at once stop no rule', async (w) => {
  const rule = await w.holds();
  for (let n = 0; n < 5; n += 1) {
    await w.hold(w.ana, await w.doneJob(AGO(1)));
    for (const { differs, failed } of await Promise.all([w.carry(), w.carry()]))
      assert.deepEqual([differs, failed], [[], []]);
  }
  await w.carry();
  assert.equal((await readCopy(w.path)).length, 6);
  assert.equal((await w.ruleRow(rule)).state, 'live');
});

test('the settings are two, and said in full', () => {
  assert.deepEqual(
    erasingSettingsOf(['--backup-days', '35', '--copy', '/mnt/copy']),
    { backupDays: 35, place: '/mnt/copy' },
  );
  for (const wrong of [
    [],
    ['--backup-days', '35'],
    ['--backup-days', 'many', '--copy', '/mnt'],
    ['--backup-days', '35', '--copy', 'here'],
    ['--backup-days', '35', '--copy', '/mnt', '--copy', '/x'],
  ])
    assert.throws(() => erasingSettingsOf(wrong), /Nothing was changed/u);
});
