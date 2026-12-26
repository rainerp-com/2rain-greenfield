// postgres-suite: postgres-609 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (MAKE 29): "Ready to bill" for what a button
 * bills by its lines. Done and not billed, or billed in part, is on the page
 * with the amount still to bill, the first one done on top; work reopened, or
 * billed in full, is not. An installer bills whole lines, a fabricator shares.
 * And a job whose hours run ahead of its tasks says so on the list, by the
 * share its company set.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  aheadBy,
  BILL,
  HOURS,
  ORDER,
  readyWhen,
  SECTION,
  TASK,
  TRADES,
} from '../helpers/ready-lines-fixture.js';
import { N } from '../helpers/proof-names.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';

test('what is done and still to bill', { timeout: 900_000 }, (t) =>
  withRepairWorld(
    'ready-lines',
    [
      ...TRADES,
      readyWhen(ORDER, 'Done', 'Closed'),
      readyWhen(SECTION, 'Done'),
      ...HOURS,
      aheadBy('20'),
    ],
    async (w) => {
      const customer = await w.party('Birch Dairy');
      const list = (
        type: string,
        more: Record<string, string> = {},
        actor: 'manager' | 'buyer' = 'manager',
      ) =>
        w.page(
          `${type}_list`,
          {
            [`${N}parameter.${type}_list_legal_entity_scope`]: w.company,
            ...more,
          },
          actor,
        );
      /** The rows of the page, each up to its amount. */
      const ready = async (type: string) =>
        [
          ...(await list(type, { ready: '1' })).matchAll(
            /(Job \w+) Birch Dairy \(C-1\) (CAD [\d,.]+)/gu,
          ),
        ].map(([, name, amount]) => `${name!} ${amount!}`);
      const job = async (type: string, name: string, ...agreed: string[]) => {
        const id = await w.create(
          type,
          { name, currency: 'CAD' },
          { customer },
        );
        const lines = [];
        for (const [at, amount] of agreed.entries())
          lines.push(
            await w.create(
              `${type}_lines`,
              {
                line_number: String(at + 1),
                what: `${name} ${String(at)}`,
                agreed: amount,
              },
              { parent: id },
            ),
          );
        await w.move(type, id, 'start');
        return { id, lines };
      };
      const bill = async (type: string, id: string, more: object = {}) =>
        (
          await w.press(
            (
              w.authored.documentGenerations as {
                sourceEntityId: string;
                operationId: string;
              }[]
            )
              .find((one) => one.sourceEntityId.endsWith(`.${type}`))!
              .operationId.split(':operation.')[1]!,
            { ...(await w.onRecord(type, id)), ...more },
          )
        ).capabilityResult as { documentId: string };

      await t.test(
        'an installer: whole lines, the first one done on top',
        async () => {
          assert.match(await list(ORDER), /Ready to bill/u);
          const a = await job(ORDER, 'Job Alpha', '400', '250.5');
          const b = await job(ORDER, 'Job Bravo', '99.99');
          assert.deepEqual(await ready(ORDER), []);
          // Bravo is done first, though Alpha was written first.
          await w.move(ORDER, b.id, 'finish');
          await w.move(ORDER, a.id, 'finish');
          assert.deepEqual(await ready(ORDER), [
            'Job Bravo CAD 99.99',
            'Job Alpha CAD 650.50',
          ]);
          // Billed in part: what was billed stays off, what was added is on.
          await bill(ORDER, a.id);
          assert.deepEqual(await ready(ORDER), ['Job Bravo CAD 99.99']);
          await w.create(
            `${ORDER}_lines`,
            { line_number: '3', what: 'Extra', agreed: '49.5' },
            { parent: a.id },
          );
          assert.deepEqual(await ready(ORDER), [
            'Job Bravo CAD 99.99',
            'Job Alpha CAD 49.50',
          ]);
          // Reopened it leaves the page; done again it comes last. A stage the
          // owner named as well keeps the day it was done.
          await w.move(ORDER, b.id, 'work_again');
          assert.deepEqual(await ready(ORDER), ['Job Alpha CAD 49.50']);
          await w.move(ORDER, b.id, 'finish');
          await w.move(ORDER, a.id, 'close');
          assert.deepEqual(await ready(ORDER), [
            'Job Alpha CAD 49.50',
            'Job Bravo CAD 99.99',
          ]);
        },
      );

      await t.test('a fabricator: shares, up to the last cent', async () => {
        const { id, lines } = await job(SECTION, 'Job North', '100.01');
        const upTo = (percent: string) =>
          bill(SECTION, id, { shares: [{ lineId: lines[0], upTo: percent }] });
        await w.move(SECTION, id, 'finish');
        assert.deepEqual(await ready(SECTION), ['Job North CAD 100.01']);
        await upTo('33');
        assert.deepEqual(await ready(SECTION), ['Job North CAD 67.01']);
        await upTo('100');
        assert.deepEqual(await ready(SECTION), []);
      });

      // The price a button bills cannot be hidden from a role, and a role
      // cannot be kept to its own records of such a type: Customize refuses
      // both. What is left is the right to read the lines and the bills.
      await t.test('who may not see prices is told none', async () => {
        const seen = () => list(ORDER, { ready: '1' }, 'buyer');
        assert.match(await seen(), /Job Alpha .*CAD 49\.50/u);
        for (const right of [`${ORDER}_lines_read`, `${BILL}_read`]) {
          const set = (value: string) =>
            w.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
              [`${N}permission.${right}`],
            );
          assert.ok((await set('now()')).rowCount, right);
          try {
            const page = await seen();
            assert.match(page, /you may not see both/u, right);
            assert.doesNotMatch(page, /Job \w+|CAD|49\.50|99\.99/u, right);
          } finally {
            await set('NULL');
          }
        }
      });

      await t.test('another company reads nothing of it', async () => {
        const other = await w.secondCompany('Southfield', 'SF');
        assert.match(await list(ORDER, { ready: '1' }), /Job Alpha/u);
        const page = await list(ORDER, {
          ready: '1',
          [`${N}parameter.${ORDER}_list_legal_entity_scope`]: other,
        });
        assert.match(page, /Nothing that is done is left to bill\./u);
        assert.doesNotMatch(page, /Job \w+|CAD/u);
      });

      await t.test('new work behind old work that is billed', async () => {
        /** Made side by side, done one after the other. */
        const done = async (...names: string[]) => {
          const made: Awaited<ReturnType<typeof job>>[] = [];
          for (let at = 0; at < names.length; at += 4)
            made.push(
              ...(await Promise.all(
                names.slice(at, at + 4).map((name) => job(SECTION, name, '10')),
              )),
            );
          for (const { id } of made) await w.move(SECTION, id, 'finish');
          return made.map(
            ({ id, lines }) =>
              () =>
                bill(SECTION, id, {
                  shares: [{ lineId: lines[0], upTo: '100' }],
                }),
          );
        };
        const nr = (n: number) => `Job N${String(n).padStart(2, '0')}`;
        const from = (first: number) =>
          Array.from({ length: 26 }, (_, at) => nr(first + at));
        for (const billed of await done(...from(1))) await billed();
        await done('Job Late');
        assert.deepEqual(await ready(SECTION), ['Job Late CAD 10.00']);

        // More than one page of open ones: the next page starts after the last.
        const bills = await done(...from(27));
        const page = async (href: string) => {
          const html = await (
            await fetch(new URL(href, w.app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();
          const link = (words: string) =>
            new RegExp(`href="([^"]+)"[^>]*>${words}<`, 'u')
              .exec(html)?.[1]
              ?.replaceAll('&amp;', '&');
          return {
            html,
            jobs: [...html.matchAll(/>(Job \w+)<\/a>/gu)].map(([, one]) => one),
            next: link('Look at the next ones'),
            first: link('Look from the first one again'),
          };
        };
        const start = `/?${new URLSearchParams({
          surface: `${N}surface.${SECTION}_list`,
          [`${N}parameter.${SECTION}_list_legal_entity_scope`]: w.company,
          ready: '1',
        }).toString()}`;
        const one = await page(start);
        assert.deepEqual(one.jobs, [
          'Job Late',
          ...Array.from({ length: 24 }, (_, at) => nr(at + 27)),
        ]);
        assert.equal(one.first, undefined);
        // Billing what the first page showed moves nothing off the second.
        await bills[0]!();
        const two = await page(one.next!);
        assert.deepEqual(two.jobs, [nr(51), nr(52)]);
        assert.equal(two.next, undefined);
        assert.deepEqual((await page(two.first!)).jobs.slice(0, 2), [
          'Job Late',
          nr(28),
        ]);
        await bills.at(-1)!();
        await bills.at(-2)!();
        const empty = await page(one.next!);
        assert.deepEqual(empty.jobs, []);
        assert.match(
          empty.html,
          /Nothing further on is left to bill\. There may be some on earlier pages\./u,
        );
      });

      await t.test('hours that run ahead of the work', async () => {
        const { id } = await job(ORDER, 'Job Hours', '1');
        for (const at of [1, 2, 3, 4, 5])
          await w.create(
            TASK,
            {
              line_number: String(at),
              task: `Task ${String(at)}`,
              planned: '2',
              finished: at === 1,
            },
            { parent: id },
          );
        await w.seat('manager', 'Ana');
        const at = (instant: string) =>
          w.pool.query(
            `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${instant}'::timestamptz $$`,
          );
        const clocked = async (day: string, from: string, to: string) => {
          await at(`${day}T${from}:00Z`);
          const { entryId, revision } = (
            await w.press(`${ORDER}_clock_in`, { recordId: id })
          ).capabilityResult as { entryId: string; revision: number };
          await at(`${day}T${to}:00Z`);
          await w.press(`${ORDER}_clock_out`, {
            recordId: id,
            arguments: { entryId, entryRevision: revision },
          });
        };
        const warned = async () =>
          /Hours run ahead of the work/u.test(await list(ORDER));
        // 4 of 10 hours, 1 of 5 tasks: 40 % against 20 % is 20 points, not more.
        await clocked('2026-12-01', '08:00', '12:00');
        assert.equal(await w.value(ORDER, id, 'hours_ahead'), '20');
        assert.equal(await warned(), false);
        // 5 of 10: 50 % against 20 %.
        await clocked('2026-12-02', '08:00', '09:00');
        assert.equal(await w.value(ORDER, id, 'hours_ahead'), '30');
        assert.equal(await warned(), true);
        // One that is still open: the list promises no order.
        const open = (await w.linesOf(TASK, id)).find(
          ({ values }) => values[`${N}field.${TASK}_finished`] !== true,
        )!;
        await w.edit(TASK, open.recordId, { finished: true });
        assert.equal(await warned(), false);
      });
    },
  ),
);
