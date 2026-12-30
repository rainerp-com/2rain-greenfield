// postgres-suite: postgres-761 (estimate 120 s)
/**
 * TAX-BOXES-1 on PostgreSQL, the cases a return must not lose or count twice:
 * two tax offices, money paid by hand, papers older than the first return, two
 * companies, two people at once, and an entry that nobody else may turn back.
 * Every figure is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { taxBoxesWorld, WEAR_LIST } from '../helpers/tax-boxes-world.js';

const Q2 = ['2026-04-01', '2026-06-30'] as const;
const OWED = 'Owed; with a minus, to get back';

test('TAX-BOXES-1: what a return holds', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes-cases';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug);
      try {
        const asked = (
          company: string,
          days: readonly [string, string],
          more = {},
        ) => ({
          company,
          form: w.form,
          box: 'owed',
          office: 'place-1',
          from: days[0],
          through: days[1],
          account: '2300',
          day: '',
          ...more,
        });
        const file = async (
          company: string,
          days: readonly [string, string],
          more = {},
        ) => {
          const review = await w.filing().review(asked(company, days, more));
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await w.filing().yes(review);
          assert.match(
            done.text,
            /is filed and kept/u,
            done.text.slice(0, 500),
          );
          return review;
        };

        await t.test(
          'money paid by hand stays where it is, unless the box counts it',
          async () => {
            const shop = await w.company('By hand');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], at);
            // Last year's tax, paid by hand in these days: 3.00.
            await w.byHand(
              '2026-04-15',
              [
                [shop.at['2100']!, 'D', 300],
                [shop.at['1000']!, 'C', 300],
              ],
              'manual',
              shop.id,
            );
            const review = await file(shop.id, Q2);
            assert.match(review.text, /it stays on the tax account: 1/u);
            assert.match(review.text, /2026-04-15/u);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], '-1400');
            assert.equal(books['2100'], '300');
            // The next return neither meets it again nor calls it late.
            await w.issue('fee_note', '2026-07-10', [{ amount: '50' }], at);
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.doesNotMatch(next.text, /Paid by hand/u);
            assert.doesNotMatch(next.text, /Late, of days/u);
            assert.equal((await w.books(shop.id))['2300'], '-2100');
          },
        );
        await t.test(
          'a bill older than the first return is named and stands in none',
          async () => {
            const shop = await w.company('Older');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-03-28', [{ amount: '100' }], at);
            await w.issue('fee_note', '2026-04-02', [{ amount: '10' }], at);
            const review = await file(shop.id, Q2);
            assert.match(
              review.text,
              /Older than the first return kept here.*: 1/u,
            );
            assert.match(review.text, /2026-03-28/u);
            assert.equal((await w.books(shop.id))['2300'], '-140');
            // One that comes later is said at the next return as well.
            await w.issue('fee_note', '2026-03-29', [{ amount: '20' }], at);
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.match(
              next.text,
              /Older than the first return kept here.*: 2/u,
            );
          },
        );
        await t.test(
          'one paper with the taxes of two offices stands in a return of each',
          async () => {
            await pool.query(
              "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-2','Place 2')",
              [...w.scope],
            );
            const shop = await w.company('Two offices');
            await w.owedAccount(shop.id);
            await w.twoOffices(shop.id);
            const at = { company: shop.id };
            await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '100', code: 'TWO' }],
              at,
            );
            // Tax C of the second office is not on this one: 100.00 without it.
            await w.issue(
              'fee_note',
              '2026-04-11',
              [{ amount: '100', code: 'ONLY-A' }],
              at,
            );
            // The ready form shows every office; what is filed is of the one.
            const live = await w.boxes(shop.id, ...Q2);
            assert.equal(live['Sales with this tax'], '300.00');
            assert.equal(live['Sales without this tax'], '300.00');
            const one = await w.filing().review(asked(shop.id, Q2));
            const kept = Object.fromEntries(
              w.cellsOf(one.html).map(([name, amount]) => [name!, amount!]),
            );
            assert.equal(kept['Sales with this tax'], '200.00');
            assert.equal(kept['Sales without this tax'], '200.00', 'tax B');
            assert.equal(kept['Tax on sales'], '20.00');
            // A form of the other office shows nothing of this one: refused.
            const none = await w
              .filing()
              .review(asked(shop.id, Q2, { form: w.forms['Office two'] }));
            assert.match(none.text, /shows nothing of “Place 1”/u);
            const rows = async (office: string) =>
              (
                await pool.query<{ entry: string }>(
                  `SELECT m.entry_id AS entry FROM platform.tax_return_entries m WHERE m.company_id = $1 AND m.jurisdiction_id = $2 AND m.live`,
                  [shop.id, office],
                )
              ).rows.length;
            // With one box of that office alone it is filed, office by office.
            for (const [office, label] of [
              ['place-1', 'Office one'],
              ['place-2', 'Office two'],
            ] as const) {
              const form = w.forms[label]!;
              await file(shop.id, Q2, { office, form });
              assert.equal(await rows(office), 2);
            }
            assert.equal((await w.books(shop.id))['2300'], '-2300');
          },
        );
        await t.test(
          'another company sees and gets nothing of it',
          async () => {
            const mine = await w.company('Mine');
            const theirs = await w.company('Theirs');
            await w.owedAccount(mine.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: mine.id,
            });
            await file(mine.id, Q2);
            assert.deepEqual(await w.returns(theirs.id), []);
            const list = await w.get(w.base + w.listUrl(theirs.id));
            assert.doesNotMatch(list.text, /14\.00/u);
            assert.equal((await w.boxes(theirs.id, ...Q2))[OWED], '0');
            const held = await w
              .undoing(theirs.id, await w.lastReturn(mine.id))
              .review('2026-07-02');
            assert.doesNotMatch(held.text, /14\.00/u);
            assert.equal((await w.returns(mine.id)).length, 1);
          },
        );
        await t.test('two people at once: one return, one entry', async () => {
          const shop = await w.company('At once');
          await w.owedAccount(shop.id);
          await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
            company: shop.id,
          });
          const [one, two] = await Promise.all([
            w.filing().review(asked(shop.id, Q2)),
            w.filing().review(asked(shop.id, Q2)),
          ]);
          const answers = await Promise.all([
            w.filing().yes(one, randomUUID()),
            w.filing().yes(two, randomUUID()),
          ]);
          assert.equal(
            answers.filter(({ text }) => /is filed and kept/u.test(text))
              .length,
            1,
            answers.map(({ text }) => text.slice(0, 400)).join('\n'),
          );
          assert.equal((await w.returns(shop.id)).length, 1);
          assert.equal((await w.books(shop.id))['2300'], '-1400');
          // What was filed never changes, and no other door turns its entry back.
          await assert.rejects(
            pool.query(
              'UPDATE platform.tax_returns SET owed_minor = 1 WHERE company_id = $1',
              [shop.id],
            ),
            /tax\.appendOnly/u,
          );
          await assert.rejects(
            pool.query('DELETE FROM platform.tax_return_entries'),
            /tax\.appendOnly/u,
          );
        });
        await t.test(
          'under the lock the rows are worked out again: another answer files nothing',
          async () => {
            const shop = await w.company('Under the lock');
            await w.owedAccount(shop.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: shop.id,
            });
            // Past the page, which compares too: what a person read is not this.
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [...w.scope],
              );
              await assert.rejects(
                client.query(
                  `SELECT north_star_internal.tax_return_file($1,p.release_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$2)
                     FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($3,$4)`,
                  [
                    shop.id,
                    JSON.stringify({
                      act: 'file',
                      office: 'place-1',
                      hand: false,
                      since: Q2[0],
                      through: Q2[1],
                      account: '2300',
                      entryDay: Q2[1],
                      digest: 'what was read before',
                      formId: w.form,
                      formLabel: 'Tax form',
                      form: {},
                      boxes: [{ id: 'owed', label: OWED, amount: '14.00' }],
                      owedBox: 'owed',
                    }),
                    ...w.scope,
                  ],
                ),
                /taxReturn\.changed/u,
                'it files what nobody read',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'a return without any tax is filed with its zeros, and books nothing',
          async () => {
            const shop = await w.company('Quiet');
            await w.owedAccount(shop.id);
            await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '100', code: 'NONE' }],
              { company: shop.id },
            );
            await file(shop.id, Q2);
            assert.deepEqual(await w.returns(shop.id), [
              '2026-04-01 2026-06-30 0 filed 0',
            ]);
            assert.equal((await w.books(shop.id))['2300'], undefined);
          },
        );
        await t.test(
          'without one list, each in turn, no other return and no other value',
          async () => {
            const away = await w.company('One list away');
            await w.owedAccount(away.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: away.id,
            });
            await file(away.id, Q2);
            const { runtime } = w.app;
            const { asked: read } = await oneListAway({
              admin: pool,
              gateway: runtime.queryGateway,
              run: (work) =>
                runtime.entry.run({ headers: w.headers('manager') }, (view) =>
                  work(view as never),
                ),
              company: away.id,
            });
            assert.deepEqual([...read].sort(), [
              'northstar.taxbooks:source.returns',
              'northstar.taxbooks:source.wear_table',
            ]);
          },
        );
        await t.test(
          'the wear table is a page a person opens, with the proposal marked as one',
          async () => {
            const page = await w.get(w.base + w.listUrl(COMPANY, WEAR_LIST));
            assert.equal(page.status, 200, page.text.slice(0, 600));
            // Class 8 at 20 %: 20 % of the cost by the version in use, 30 % by the proposal.
            assert.match(page.text, /2, a proposal/u);
            assert.match(page.text, /confirm with your accountant/u);
          },
        );
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
