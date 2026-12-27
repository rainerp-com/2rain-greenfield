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
        const page = async (path: string) => {
          const answer = await fetch(app.baseUrl + path, {
            headers: { cookie: 'northstar-demo-actor=buyer' },
          });
          return { status: answer.status, html: await answer.text() };
        };
        const address = (...companies: string[]) =>
          `/?companiesTogether=&${companies.map((id) => `company=${id}`).join('&')}&from=2026-01-01&through=2026-12-31`;
        const alert = (html: string) =>
          /<p role="alert"[^>]*>[^<]*<\/p>/u.exec(html)?.[0];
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
            assert.equal(await kind(north, south), 'together');
            const { status, html } = await page(address(north.id, south.id));
            assert.equal(status, 200);
            assert.match(html, /86\.42/u);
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
            const shown = await page(address(north.id, east.id));
            const none = await page(address(north.id, randomUUID()));
            const odd = await page(address(north.id, 'x'));
            assert.deepEqual(
              [shown.status, none.status, odd.status],
              [404, 404, 404],
            );
            assert.ok(alert(shown.html));
            assert.equal(alert(shown.html), alert(none.html));
            assert.equal(alert(shown.html), alert(odd.html));
            const form = await page('/?companiesTogether=');
            for (const { html } of [shown, none, form])
              assert.doesNotMatch(
                html,
                /Hidden East/u,
                'the page names a company this person may not read',
              );
            assert.match(form.html, /North Hire/u);
          },
        );
        await t.test(
          'a list that cannot be read is not told as a right that is missing',
          async () => {
            await w.holdsOnly(inTwo);
            const gateway = app.runtime.companiesTogether;
            const real = gateway.offered;
            gateway.offered = () => Promise.reject(new Error('invented fault'));
            try {
              const shown = await page(address(north.id, south.id));
              assert.equal(shown.status, 503);
              assert.match(alert(shown.html) ?? '', /Try again/u);
              assert.doesNotMatch(shown.html, /not available to you/u);
            } finally {
              gateway.offered = real;
            }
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
              const form = await page('/?companiesTogether=');
              assert.equal(form.status, 404);
              assert.doesNotMatch(form.html, /South Works/u);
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
            // The first connection reads the figures; before the second one
            // asks again, the right has ended.
            const watched = Object.create(runtime) as pg.Pool;
            watched.connect = (async () => {
              turns += 1;
              if (turns === 2)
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
                  createCompaniesTogetherGateway({ pool: watched }).read(view, {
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
              assert.equal(turns, 2);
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
