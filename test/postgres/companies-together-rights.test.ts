// postgres-suite: postgres-730 (estimate 70 s)
/**
 * INTERCO-REPORT-1, who may read several companies together: exactly a person
 * who may open the statements of EVERY one of them. Names are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { createCompaniesTogetherGateway } from '../../packages/postgres-provider/src/companies-together.js';
import { companiesTogetherWorld } from '../helpers/companies-together-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ENGINE = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
] as const;
const REPORTS = [
  'northstar.app:permission.bookkeeping_report_read',
  'northstar.app:entity.legal_entity',
] as const;
const SEES = [
  'northstar.app:permission.legal_entity_read',
  'northstar.app:entity.legal_entity',
] as const;
/** Every read of the application passes this door; it opens nothing by itself. */
const ASKS = [
  'northstar.runtime:permission.semantic-query-boundary',
  'northstar.runtime:gateway.semantic-query',
] as const;
const STEPS = [
  'northstar.ledger:permission.intercompany_post',
  'northstar.ledger:capability.journal',
] as const;

test('INTERCO-REPORT-1: rights', { timeout: 900_000 }, async (t) => {
  const slug = 'companies-together-rights';
  await withEphemeralPostgres(
    slug,
    async ({ connection: c, pool }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await companiesTogetherWorld(pool, databaseUrl, slug);
      const { app } = w;
      try {
        const accounts = [
          ['1000', 'cash', 'Bank'],
          ['4000', 'revenue', 'Sales'],
        ] as const;
        const [north, south, east] = [
          await w.company('North Hire', accounts),
          await w.company('South Works', accounts),
          await w.company('Hidden East', accounts),
        ];
        for (const company of [north, south, east])
          await w.entry(company, '2026-02-01', [
            ['1000', 'D', 4321],
            ['4000', 'C', 4321],
          ]);
        const ids = [north.id, south.id, east.id];
        const offered = () =>
          w.as(
            (view) => app.runtime.companiesTogether.offered(view, ids),
            'buyer',
          );
        const kind = async (...companies: (typeof north)[]) =>
          (await w.read(companies, undefined, 'buyer')).kind;
        const inTwo = [
          [north.id, [ENGINE, REPORTS]],
          [south.id, [ENGINE, REPORTS]],
          [null, [SEES, ASKS]],
        ] as const;

        await t.test(
          'who reads the statements of two companies puts these two together',
          async () => {
            await w.holdsOnly(inTwo);
            assert.deepEqual(await offered(), [north.id, south.id]);
            const answer = await w.read([north, south], undefined, 'buyer');
            assert.ok(answer.kind === 'together', JSON.stringify(answer));
            assert.equal(answer.income.income.together, '86.42');
          },
        );
        await t.test(
          'a company they may not read is not offered, not named, and refuses the whole',
          async () => {
            assert.equal(await kind(north, south, east), 'unavailable');
            assert.equal(
              await w.asked(ids, 'buyer'),
              null,
              'the database gave figures of a company this person may not read',
            );
            // A company that is not there is refused in the same way.
            assert.equal(
              await w.asked([north.id, randomUUID()], 'buyer'),
              null,
            );
          },
        );
        for (const [name, grants] of [
          ['the engine right alone', [ENGINE]],
          ['steps between companies alone', [ENGINE, STEPS]],
          ['"Read posted books" without the engine right', [REPORTS]],
        ] as const)
          await t.test(
            `${name}, in one of the two, opens nothing`,
            async () => {
              await w.holdsOnly([
                [north.id, [ENGINE, REPORTS]],
                [south.id, grants],
                [null, [SEES, ASKS]],
              ]);
              assert.deepEqual(await offered(), [north.id]);
              assert.equal(await kind(north, south), 'unavailable');
              assert.equal(
                await w.asked([north.id, south.id], 'buyer'),
                null,
                'half of the right opened a company',
              );
            },
          );
        await t.test(
          'an archived company is one that is not there',
          async () => {
            await w.holdsOnly(inTwo);
            assert.equal(await kind(north, south), 'together');
            const done = await w.world.invoke('legal_entity_archive', {
              recordId: south.id,
              expectedRevision: 1,
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(await kind(north, south), 'unavailable');
          },
        );
        await t.test(
          'OUTSIDE-1: the archive of a company closes its pages with that commit',
          async () => {
            const [tenant, environment] = w.scope;
            const door = randomUUID();
            const other = randomUUID();
            const gone = await w.company('Gone Hire', accounts);
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              // Open doors as they stand; how they open is in `outside-door`.
              await client.query('SET LOCAL session_replication_role=replica');
              for (const [id, company] of [
                [door, gone.id],
                [other, north.id],
              ])
                await client.query(
                  `INSERT INTO platform.outside_doors(tenant_id,environment_id,company_id,door_id,audience,holder_principal_id,
                     release_id,fence,signed,needs,restore_generation,state,proof_id,opened_at)
                   VALUES ($1,$2,$3,$4,'everyone',gen_random_uuid(),gen_random_uuid(),1,'{}','[]',gen_random_uuid(),'live',gen_random_uuid(),now())`,
                  [tenant, environment, company, id],
                );
              await client.query('COMMIT');
            } finally {
              client.release();
            }
            const doors = async () =>
              (
                await pool.query<{ state: string; reason: string | null }>(
                  'SELECT state, stop_reason AS reason FROM platform.outside_doors ORDER BY company_id=$1 DESC',
                  [gone.id],
                )
              ).rows.map(({ state, reason }) => [state, reason]);
            const press = async (does: string, expectedRevision: number) => {
              const done = await w.world.invoke(`legal_entity_${does}`, {
                recordId: gone.id,
                expectedRevision,
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await press('archive', 1);
            assert.deepEqual(await doors(), [
              ['suspended', 'archived'],
              ['live', null],
            ]);
            await press('restore', 2);
            assert.deepEqual((await doors())[0], ['suspended', 'archived']);
          },
        );
        await t.test(
          'an older release or policy is refused by the database',
          async () => {
            await w.holdsOnly([[null, [ENGINE, REPORTS, SEES, ASKS]]]);
            assert.equal(
              (await w.asked([north.id, east.id], 'buyer'))?.kind,
              'together',
            );
            const old = await w.as(async (view) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN READ ONLY');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [...w.scope, view.principalId],
                );
                const ask = async (fence: string, epoch: string) =>
                  (
                    await client.query<{ a: unknown }>(
                      "SELECT platform.ledger_companies_together($1::uuid[],$2,$3,$4,'2026-01-01','2026-12-31') AS a",
                      [
                        [north.id, east.id],
                        view.release.releaseId,
                        fence,
                        epoch,
                      ],
                    )
                  ).rows[0]!.a;
                const fence = String(view.pointer.fence);
                return [
                  await ask(String(Number(fence) + 1), view.entryPolicyVersion),
                  await ask(fence, 'northstar.current-policy/0'),
                ];
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            }, 'buyer');
            assert.deepEqual(old, [null, null]);
          },
        );
        await t.test(
          'a right that ends while it is read shows nothing',
          async () => {
            const runtime = new pg.Pool({
              ...c,
              user: 'north_star_runtime',
              max: 2,
            });
            let turns = 0;
            // The first connection asks what is linked, the second reads the
            // figures; before the third one asks again, the right has ended.
            const watched = Object.create(runtime) as pg.Pool;
            watched.connect = (async () => {
              turns += 1;
              if (turns === 3)
                await pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                    WHERE permission_id = $1 AND revoked_at IS NULL`,
                  [REPORTS[0]],
                );
              return runtime.connect();
            }) as pg.Pool['connect'];
            try {
              const answer = await w.as(
                (view) =>
                  createCompaniesTogetherGateway({
                    pool: watched,
                    linkedOwed: () => Promise.resolve([]),
                    readBetween: () =>
                      Promise.resolve({
                        pairs: [],
                        unread: [],
                        gone: [],
                        noKind: false,
                        costed: [],
                      }),
                  }).read(view, {
                    companies: [north.id, east.id],
                    from: '2026-01-01',
                    through: '2026-12-31',
                  }),
                'buyer',
              );
              assert.equal(
                answer.kind,
                'unavailable',
                'figures were shown to who had lost the right meanwhile',
              );
              assert.equal(turns, 3);
            } finally {
              await runtime.end();
            }
          },
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
