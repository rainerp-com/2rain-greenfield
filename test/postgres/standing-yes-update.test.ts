// postgres-suite: postgres-224 (estimate 120 s)
/**
 * STANDING-YES-1 on PostgreSQL: the day on which a store with yeses of before 0512
 * takes what came after it. The yes still acts and still counts on from what the day
 * holds, a wish in hand is done, its figure is told to who reads the field and to
 * nobody else; and a yes whose act the design has no more ends and stops no update.
 */
import assert from 'node:assert/strict';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  AGREE,
  FEE,
  LATE_FEES,
  REFUSE,
  standingYesWorld,
} from '../helpers/standing-yes-world.js';
import { entity } from '../helpers/workflow-flow-world.js';
import { J } from '../helpers/workflow-prepared-world.js';

const ALL = 'db/migrations';
const BENCH = [
  ['zarf', 'read'],
  ['zarf', 'action_agree'],
] as const;
const ROLES = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'bench',
      label: 'Bench',
      applicationPermissions: BENCH.map(
        ([type, act]) => `northstar.app:permission.custom_${type}_${act}`,
      ).sort(),
    },
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'bench',
    entity: entity('zarf'),
    hiddenFields: [FEE],
  },
];

test(
  'a yes that was signed under 0498 alone acts on after the update, and tells its figure to who may read it',
  { timeout: 600_000 },
  async () => {
    // The application of today needs every step but these three, which are what a yes
    // takes here. So the others come first in their own order, and these three after them,
    // with the two later ones that read who wrote an entry: 0519 is the first to keep that.
    const older = mkdtempSync(join(tmpdir(), 'standing-yes-'));
    const after = mkdtempSync(join(tmpdir(), 'standing-yes-after-'));
    const files = readdirSync(ALL).sort();
    const late = files.filter((name) =>
      /^\d{4}_(?:standing_(?:yes_stock|wishes|yes_books)|posting_rule_(?:source|then))\.sql$/u.test(
        name,
      ),
    );
    assert.equal(late.length, 5);
    const early = files.filter((name) => !late.includes(name));
    // Before every write the application of today asks which types a rule ever posted.
    // The last of the late ones brings that answer, so its text comes early as a step
    // of its own, and goes again before the update.
    const posted =
      /CREATE FUNCTION north_star_internal\.posting_rule_types\(\)[\s\S]*?TO north_star_module_runtime,north_star_program;\n/u.exec(
        readFileSync(join(ALL, late.at(-1)!), 'utf8'),
      )![0];
    const numbered = (at: number, rest: string) =>
      `${String(at + 1).padStart(4, '0')}${rest}`;
    for (const to of [older, after]) {
      early.forEach((file, at) =>
        cpSync(join(ALL, file), join(to, numbered(at, file.slice(4)))),
      );
      writeFileSync(
        join(to, numbered(early.length, '_types_posted.sql')),
        posted,
      );
    }
    late.forEach((file, at) =>
      cpSync(
        join(ALL, file),
        join(after, numbered(early.length + 1 + at, file.slice(4))),
      ),
    );
    try {
      await withEphemeralPostgres(
        'standing-yes-update',
        async ({ connection, pool }) => {
          const w = await standingYesWorld(
            connection,
            pool,
            'standing-update',
            ROLES,
            { migrationsDirectory: older },
          );
          try {
            const newest = async () =>
              (
                await pool.query<{ name: string }>(
                  'SELECT name FROM north_star_internal.schema_migrations ORDER BY ordinal DESC LIMIT 1',
                )
              ).rows[0]!.name;
            assert.doesNotMatch(await newest(), /standing_/u);
            // The application of today asks who answers with the operations beside it; that
            // one answer 0512 brings, and it drops whatever stood there before.
            const identity =
              /DROP FUNCTION platform\.standing_yes_identity\(uuid,uuid\);[\s\S]*?END \$\$;/u.exec(
                readFileSync(
                  join(
                    ALL,
                    readdirSync(ALL).find((name) => name.startsWith('0512'))!,
                  ),
                  'utf8',
                ),
              )![0];
            await pool.query(
              `${identity} GRANT EXECUTE ON FUNCTION platform.standing_yes_identity(uuid,uuid) TO north_star_workflow_worker;`,
            );
            const yes = await w.signed(AGREE, LATE_FEES);
            const gone = await w.signed(REFUSE, {
              ...LATE_FEES,
              fixed: {
                [`northstar.app:field.custom_zarf_reason`]: 'Too late.',
              },
            });
            // One is done, and one is in hand, when the update comes.
            const before = await w.zarf('85');
            const first = await w.nudge('agree', before);
            await w.pass();
            assert.equal(
              (await w.ask(first))?.state,
              'done',
              `${J(await w.ask(first))} ${w.faults.map(String).join()}`,
            );
            const second = await w.nudge('agree', await w.zarf('15'));
            const lease = (await w.lease())!;
            assert.equal(lease.proposalId, second);
            // The act of the other one left the design with an earlier release.
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query('SET LOCAL session_replication_role=replica');
              await client.query(
                "UPDATE platform.standing_authorities SET act='northstar.app:operation.custom_zarf_gone' WHERE authority_id=$1",
                [gone],
              );
              await client.query('COMMIT');
              await client.query(
                'DROP FUNCTION north_star_internal.posting_rule_types()',
              );
              await runMigrations(client, await loadMigrations(after));
            } finally {
              client.release();
            }
            assert.match(await newest(), /posting_rule_then/u);

            const { rows } = await pool.query<{
              id: string;
              state: string;
              type: string;
              field: string;
            }>(
              `SELECT a.authority_id::text AS id, a.state, y.counted_type AS type, y.counted_field AS field
                 FROM platform.standing_authorities a JOIN platform.standing_yes_terms y USING (authority_id) ORDER BY a.prepared_at`,
            );
            assert.deepEqual(rows, [
              { id: yes, state: 'live', type: entity('zarf'), field: FEE },
              { id: gone, state: 'ended', type: entity('zarf'), field: FEE },
            ]);
            const listed = await w.asOwner<{
              id: string;
              stands: string;
              changed: string | null;
            }>(
              'SELECT authority_id::text AS id, stands, changed FROM north_star_internal.standing_yes_list($1)',
              [COMPANY],
            );
            assert.deepEqual(
              listed.find(({ id }) => id === gone),
              {
                id: gone,
                stands: 'ended',
                changed: 'the act is not there any more',
              },
            );
            // What was in hand is done, and the day counts on.
            assert.equal((await w.answer(lease)).kind, 'done');
            const done = await w.ask(second);
            assert.deepEqual([done?.n, done?.sum], [2, '10000'], J(done));
            const above = await w.nudge('agree', await w.zarf('340'));
            await w.pass();
            assert.equal((await w.ask(above))?.state, 'waits');

            const history = (_: unknown, view: never) =>
              w.runtime
                .recordChanges(view, COMPANY, {
                  entityId: entity('zarf'),
                  recordId: before,
                })
                .then(J);
            const why = (answers: never, view: never) =>
              (
                answers as {
                  whyAsked: (view: never, id: string) => Promise<string | null>;
                }
              ).whyAsked(view, above);
            assert.match(
              String(await w.as('manager', history as never)),
              /This one: CAD 85\.00/u,
            );
            assert.match(
              String(await w.as('manager', why as never)),
              /340\.00 is above 200\.00/u,
            );
            const bench = await w.person('bench', BENCH, 'bench');
            const less = String(await bench(history as never));
            assert.match(less, /an amount that you may not read/u);
            assert.doesNotMatch(
              `${less}${String(await bench(why as never))}`,
              /85\.00|340|200\.00/u,
            );
          } finally {
            await w.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    } finally {
      for (const made of [older, after])
        rmSync(made, { recursive: true, force: true });
    }
  },
);
