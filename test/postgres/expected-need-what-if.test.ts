// postgres-suite: postgres-863 (estimate 240 s)
/**
 * DEMAND-1 on PostgreSQL, what if: 10 a week are expected in earnest and 40 in a
 * plan, "We win the fair". A week to arrive, so two weeks count: 20 now, 80 with
 * the plan, at 2.00 each 40.00 and 160.00. It changes nothing until a person
 * takes it over by one yes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { DREAMS, OUTLOOK, outlook, withDreams } from '../helpers/expected.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  companyDay,
  entity,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pageText } from '../helpers/visible-text.js';

test(
  'DEMAND-1: a plan beside the real one, and a plan that comes true',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-what-if',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withDreams(),
          undefined,
          'expected-need-what-if',
          connection,
          pool,
        );
        try {
          const plan = buyingPages(w, pool, 'plan');
          const order = buyingPages(w, pool);
          const dreams = buyingPages(w, pool, 'dreams');
          const week = (n: number) =>
            timeAfter(timeOf(companyDay(0), 'week'), 'week', n - 1);
          const vase = await w.item('VASE', {
            lead_time_days: '7',
            preferred_supplier_id: w.supplier,
          });
          // What it was last bought at.
          const old = await w.order('Last year', [
            { item: vase, quantity: '1', rate: '2' },
          ]);
          await w.move(ORDER, old.recordId, 'close');
          const expects = (maybe: string, dream?: string) =>
            w.world.create(
              OUTLOOK,
              {
                name: `${maybe} a week`,
                from: week(1),
                up_to: week(8),
                maybe,
                because: dream ? 'the fair' : 'as ever',
              },
              { what: vase, ...(dream && { dream }) },
            );
          await expects('10');
          const fair = await w.world.create(
            DREAMS,
            { name: 'We win the fair' },
            {},
          );
          await expects('40', fair.recordId);
          const list = async (
            surface: string,
            over: string = ORDER,
            company: string = COMPANY,
          ) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${surface}`);
            url.searchParams.set(
              `${ns}parameter.${over}_list_legal_entity_scope`,
              company,
            );
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            assert.equal(response.status, 200, pageText(html).slice(-700));
            return pageText(/<main[\s\S]*<\/main>/u.exec(html)![0]);
          };
          const missing = async () =>
            plan.row(await plan.open(), 'VASE').Missing;
          const numbers = w.table(entity(OUTLOOK));
          const kept = async () =>
            (
              await pool.query<{ likely: string; why: string }>(
                `SELECT trim_scale(${numbers.column(outlook('maybe'))})::text AS likely,
                        ${numbers.column(outlook('because'))} AS why
                   FROM ${numbers.name} WHERE archived_at IS NULL ORDER BY 1, 2`,
              )
            ).rows.map(({ likely, why }) => `${likely} ${why}`);

          await t.test('both side by side, and nothing changes', async () => {
            const text = await list('custom_what_if_list');
            assert.match(
              text,
              /We win the fair VASE · Sample VASE Buy 20 EA .{0,40}40\.00 CAD 80 EA .{0,40}160\.00 CAD 60 EA 120\.00 CAD/u,
              text.slice(-900),
            );
            // It orders nothing, not even by a button.
            assert.doesNotMatch(text, /Order ticked|Make the drafts/u);
            assert.equal(await missing(), '20 EA');
            assert.equal(
              order.row(await order.open(), 'VASE')['To order'],
              '20 EA',
            );
          });

          await t.test(
            'without one list, each in turn, no other figure',
            async () => {
              await oneListAway({
                admin: pool,
                gateway: w.runtime.queryGateway,
                run: (work) =>
                  w.runtime.entry.run(w.manager, (view) => work(view as never)),
                company: COMPANY,
              });
            },
          );

          await t.test('an archived plan counts nowhere', async () => {
            const table = w.table(entity(DREAMS)).name;
            const archived = (on: boolean) =>
              pool.query(
                `UPDATE ${table} SET archived_at = ${on ? 'now()' : 'NULL'} WHERE record_id = $1`,
                [fair.recordId],
              );
            await archived(true);
            assert.doesNotMatch(await list('custom_what_if_list'), /VASE/u);
            assert.equal(await missing(), '20 EA');
            await archived(false);
            assert.match(await list('custom_what_if_list'), /VASE/u);
          });

          await t.test('a second company sees no plan', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'SECOND',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            assert.doesNotMatch(
              await list('custom_what_if_list', ORDER, elsewhere),
              /VASE|fair/u,
            );
            assert.doesNotMatch(
              await list('custom_plans_to_try_list', DREAMS, elsewhere),
              /We win/u,
            );
          });

          await t.test('it comes true by one yes of one person', async () => {
            const read = async () => {
              const page = await dreams.open();
              assert.equal(page.status, 200, page.text.slice(-600));
              const asked = await dreams.ask(page, [fair.recordId]);
              assert.match(asked.text, /In place of/u);
              return asked;
            };
            const both = await Promise.all([read(), read()]);
            assert.match(
              both[0].text,
              /40 EA 10 \(a person’s number, up to \S+: as ever\), 8 times from/u,
              both[0].text,
            );
            const said = await Promise.all(
              both.map((one) => dreams.confirm(one)),
            );
            assert.equal(
              said.filter(({ text }) => /Done: 1 row/u.test(text)).length,
              1,
              `taken over by both: ${said.map(({ text }) => text.slice(0, 300)).join('\n')}`,
            );
            assert.deepEqual(await kept(), [
              '10 as ever',
              '40 the fair',
              '40 the fair',
            ]);
            assert.equal(await missing(), '80 EA');
            assert.doesNotMatch(await list('custom_what_if_list'), /VASE/u);
            assert.doesNotMatch(
              await list('custom_plans_to_try_list', DREAMS),
              /We win/u,
            );
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
