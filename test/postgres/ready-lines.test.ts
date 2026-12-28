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
import {
  READY_LIST,
  readReadyRows,
  readyToBillList,
} from '../helpers/ready-list.js';
import { oneListAway } from '../helpers/one-list-away.js';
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
      readyToBillList,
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
      const read = (
        actor: 'manager' | 'buyer' = 'manager',
        company: string = w.company,
      ) =>
        w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          (view) =>
            readReadyRows(w.app.runtime.queryGateway, view as never, company),
        );
      /** The rows of one type, each with its amount, as the list writes them. */
      const ready = async (type: string) =>
        (await read()).rows
          .filter(({ entityId }) => entityId?.endsWith(`.${type}`))
          .map(({ name, customer, amount }) => {
            assert.equal(customer, 'Birch Dairy (C-1)');
            return `${name!} ${amount!}`;
          });
      /** The list itself, as a person opens it. */
      const page = (company: string = w.company, actor = 'manager') =>
        fetch(
          `${w.app.baseUrl}/?${new URLSearchParams({
            surface: READY_LIST,
            [`${N}parameter.${ORDER}_list_legal_entity_scope`]: company,
          }).toString()}`,
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
        ).then(async (answer) => ({
          status: answer.status,
          text: (await answer.text())
            .replace(/<script[\s\S]*?<\/script>/gu, ' ')
            .replace(/<[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' '),
        }));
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
          // The list of the type has no page of its own for it any more.
          assert.doesNotMatch(await list(ORDER), /ready=1/u);
          const a = await job(ORDER, 'Job Alpha', '400', '250.5');
          const b = await job(ORDER, 'Job Bravo', '99.99');
          assert.deepEqual(await ready(ORDER), []);
          // Bravo is done first, though Alpha was written first.
          await w.move(ORDER, b.id, 'finish');
          await w.move(ORDER, a.id, 'finish');
          assert.deepEqual(await ready(ORDER), [
            'Job Bravo 99.99 CAD',
            'Job Alpha 650.50 CAD',
          ]);
          const { text } = await page();
          assert.match(text, /Ready to bill/u);
          assert.match(
            text,
            /Job Bravo Birch Dairy \(C-1\) 99\.99 CAD .*Job Alpha Birch Dairy \(C-1\) 650\.50 CAD/u,
          );
          assert.match(text, /Still to bill, before tax in all 750\.49 CAD/u);
          // Billed in part: what was billed stays off, what was added is on.
          await bill(ORDER, a.id);
          assert.deepEqual(await ready(ORDER), ['Job Bravo 99.99 CAD']);
          await w.create(
            `${ORDER}_lines`,
            { line_number: '3', what: 'Extra', agreed: '49.5' },
            { parent: a.id },
          );
          assert.deepEqual(await ready(ORDER), [
            'Job Bravo 99.99 CAD',
            'Job Alpha 49.50 CAD',
          ]);
          // Reopened it leaves the page; done again it comes last. A stage the
          // owner named as well keeps the day it was done.
          await w.move(ORDER, b.id, 'work_again');
          assert.deepEqual(await ready(ORDER), ['Job Alpha 49.50 CAD']);
          await w.move(ORDER, b.id, 'finish');
          await w.move(ORDER, a.id, 'close');
          assert.deepEqual(await ready(ORDER), [
            'Job Alpha 49.50 CAD',
            'Job Bravo 99.99 CAD',
          ]);
        },
      );

      await t.test('a fabricator: shares, up to the last cent', async () => {
        const { id, lines } = await job(SECTION, 'Job North', '100.01');
        const upTo = (percent: string) =>
          bill(SECTION, id, { shares: [{ lineId: lines[0], upTo: percent }] });
        await w.move(SECTION, id, 'finish');
        assert.deepEqual(await ready(SECTION), ['Job North 100.01 CAD']);
        await upTo('33');
        assert.deepEqual(
          await ready(SECTION),
          ['Job North 67.01 CAD'],
          'what is left of a share is not listed',
        );
        await upTo('100');
        assert.deepEqual(await ready(SECTION), []);
      });

      // The price a button bills cannot be hidden from a role, and a role
      // cannot be kept to its own records of such a type: Customize refuses
      // both. What is left is the right to read the lines and the bills.
      await t.test('who may not see prices is told none', async () => {
        const seen = async () => (await read('buyer')).rows;
        assert.deepEqual(
          (await seen()).map(({ name, amount }) => [name, amount]),
          [
            ['Job Alpha', '49.50 CAD'],
            ['Job Bravo', '99.99 CAD'],
          ],
        );
        for (const right of [`${ORDER}_lines_read`, `${BILL}_read`]) {
          const set = (value: string) =>
            w.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
              [`${N}permission.${right}`],
            );
          assert.ok((await set('now()')).rowCount, right);
          try {
            // Without the invoices nothing is told at all; without the lines of
            // orders the sections still are, and that a part is left out.
            const shown = await page(w.company, 'buyer');
            assert.doesNotMatch(
              shown.text,
              /Job \w+|49\.50|99\.99/u,
              `${right} ${String(shown.status)}`,
            );
            if (right === `${BILL}_read`) await assert.rejects(seen(), right);
            else assert.deepEqual(await seen(), [], right);
          } finally {
            await set('NULL');
          }
        }
      });

      await t.test(
        'who may not read customers reads that they are not shown, never a dash',
        async () => {
          const set = (value: string) =>
            w.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
              [`${N}permission.party_read`],
            );
          const before = await page(w.company, 'buyer');
          assert.match(before.text, /Birch Dairy/u);
          assert.doesNotMatch(before.text, /not shown to you/u);
          assert.ok((await set('now()')).rowCount);
          try {
            const shown = await page(w.company, 'buyer');
            assert.equal(shown.status, 200);
            assert.match(shown.text, /Job Alpha .*49\.50 CAD/u);
            assert.match(shown.text, /Customer: not shown to you\./u);
            assert.doesNotMatch(shown.text, /Birch Dairy/u);
          } finally {
            await set('NULL');
          }
        },
      );

      await t.test('another company reads nothing of it', async () => {
        const other = await w.secondCompany('Southfield', 'SF');
        assert.match((await page()).text, /Job Alpha/u);
        const shown = await page(other);
        assert.equal(shown.status, 200);
        assert.doesNotMatch(shown.text, /Job \w+|CAD/u);
        assert.deepEqual((await read('manager', other)).rows, []);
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
        assert.deepEqual(await ready(SECTION), ['Job Late 10.00 CAD']);

        // Every open one is told and added up, however many are billed.
        const bills = await done(...from(27));
        const all = await read();
        assert.deepEqual(
          (await ready(SECTION)).map((row) => row.replace(' 10.00 CAD', '')),
          ['Job Late', ...Array.from({ length: 26 }, (_, at) => nr(at + 27))],
        );
        assert.deepEqual(all.totals, [
          {
            fieldId: 'northstar.ready:column.amount',
            // 27 sections of 10.00, and the two orders above.
            sums: [{ in: 'CAD', value: '419.49' }],
          },
        ]);
        await bills[0]!();
        await bills.at(-1)!();
        assert.deepEqual(
          (await ready(SECTION)).map((row) => row.replace(' 10.00 CAD', '')),
          ['Job Late', ...Array.from({ length: 24 }, (_, at) => nr(at + 28))],
        );
      });

      await t.test(
        'without one list, each in turn, no other figure',
        async () => {
          const { asked } = await oneListAway({
            admin: w.pool,
            gateway: w.app.runtime.queryGateway,
            run: (work) =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => work(view as never),
              ),
            company: w.company,
          });
          assert.deepEqual(asked, ['northstar.ready:source.to_bill']);
        },
      );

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
