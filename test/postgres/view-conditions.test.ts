// postgres-suite: postgres-653 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: a repair shop's bills that are late, and the
 * machines a rental company waits for, by the company's own day. The page, the
 * count on the tab and the card hold the same rows, and a person who may not
 * see amounts is told nothing by them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { companyDays } from '../helpers/company-days.js';
import {
  hide,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { names, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { withoutPermission } from '../helpers/without-permission.js';
import { conditionSql } from '../../packages/postgres-provider/src/condition-sql.js';
import {
  conditionTruth,
  type Condition,
} from '../../packages/canonical-model/src/condition.js';
import {
  all,
  any,
  BILL,
  compare,
  CURRENCY,
  day,
  DEPOT,
  DUE,
  empty,
  filled,
  HIRE,
  LATE,
  lateBills,
  LEFT,
  listOf,
  number,
  RATE,
  today,
  types,
  value,
  viewChanges,
  viewId,
} from '../helpers/view-condition-fixture.js';

test('lists that know what is due', async (t) => {
  const compiledApplication = roleReadsRelease(
    ...types,
    ...viewChanges,
    hide(BILL, LEFT),
  );
  const w = await roleReadsWorldOf('view-conditions', compiledApplication);
  const itIs = await companyDays(w.admin);
  await itIs(COMPANY, '2026-06-30');
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  const get = async (
    parameters: Record<string, string>,
    actor: DemoActor = w.ana.actor,
  ) => {
    const response = await fetch(
      `${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
    );
    return { status: response.status, body: await response.text() };
  };
  const page = (
    type: string,
    view?: string,
    company: string = COMPANY,
    actor?: DemoActor,
    more = {},
  ) =>
    get(
      {
        surface: listOf(type),
        [`${NS}:parameter.${type}_list_legal_entity_scope`]: company,
        ...(view && { view: viewId(type, view) }),
        ...more,
      },
      actor,
    );
  const shown = (html: string, all: readonly string[]) =>
    all.filter((name) => html.includes(`>${name}<`));
  const tab = (html: string, type: string, view: string) =>
    new RegExp(
      `data-view-id="${viewId(type, view)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`,
      'u',
    ).exec(html)?.[1];
  const NAME = `${NS}:field.${BILL}_name`;
  const BILLS = ['Pump', 'Saw', 'Lamp', 'Mower', 'Drill'];
  try {
    await t.test(
      'late is before today with something left to pay',
      async () => {
        const bill = (
          name: string,
          due: string | null,
          left: string,
          hours = '1',
        ) => w.made(BILL, { name, ...(due && { due }), left, hours });
        await bill('Pump', '2026-06-29', '80');
        await bill('Saw', '2026-06-30', '50');
        await bill('Lamp', '2026-05-31', '0');
        await bill('Mower', '2026-05-30', '120');
        await bill('Drill', null, '15', '2.5');
        const late = await page(BILL, LATE);
        assert.equal(late.status, 200);
        assert.deepEqual(shown(late.body, BILLS), ['Pump', 'Mower'], 'late');
        assert.equal(tab(late.body, BILL, LATE), '2', 'the tab');
        assert.match(
          late.body,
          /This view keeps only records where Due is before today and Left is more than CAD 0\./u,
        );
        const plain = await page(BILL);
        assert.deepEqual(shown(plain.body, BILLS), BILLS);
        assert.equal(tab(plain.body, BILL, LATE), '2', 'from another tab');
        const today = await get({ surface: `${NS}:surface.inventory_today` });
        assert.match(
          today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '),
          /Late bills 2\b|\b2 Late bills\b/u,
        );
      },
    );

    await t.test('any of them: no date, long ago, or some hours', async () => {
      const { body } = await page(BILL, 'Look at these');
      assert.deepEqual(shown(body, BILLS), ['Lamp', 'Mower', 'Drill']);
      assert.equal(tab(body, BILL, 'Look at these'), '3');
    });

    await t.test('a page is cut after the rows are chosen', async () => {
      const ask = (cursor: string | null) =>
        w.list(w.ana, BILL, {
          pageSize: 1,
          cursor,
          conditions: {
            where: all(
              compare(value(DUE), 'lessThan', day('2026-06-30')),
              compare(value(LEFT), 'greaterThan', number('0', 'CAD')),
            ),
          },
          sort: [{ fieldId: DUE, direction: 'ascending' }],
        });
      const first = await ask(null);
      assert.deepEqual(names(first, BILL), ['Mower']);
      assert.equal(first.listCoverage!.totalCount, 2);
      const next = await ask(first.listCoverage!.nextCursor);
      assert.deepEqual(names(next, BILL), ['Pump']);
      assert.equal(next.listCoverage!.hasMore, false);
    });

    await t.test('each day test, by hand', async () => {
      const by = async (where: Condition) =>
        names(await w.list(w.ana, BILL, { conditions: { where } }), BILL);
      const due = value(DUE);
      // 30 June 2026 is a Tuesday: its week begins on Monday the 29th.
      assert.deepEqual(await by(compare(due, 'equal', today())), ['Saw']);
      for (const of of ['week', 'month'] as const)
        assert.deepEqual(
          await by(
            all(
              compare(due, 'greaterThanOrEqual', today(0, of)),
              compare(due, 'lessThan', today(1, of)),
            ),
          ),
          ['Pump', 'Saw'],
          of,
        );
      assert.deepEqual(await by(compare(due, 'greaterThan', today())), []);
      assert.deepEqual(
        await by(compare(due, 'greaterThanOrEqual', today(-30))),
        ['Lamp', 'Pump', 'Saw'],
      );
      assert.deepEqual(await by(compare(due, 'lessThan', today(-30))), [
        'Mower',
      ]);
      assert.deepEqual(await by(empty(due)), ['Drill']);
      assert.equal((await by(filled(due))).length, 4);
      // Neither before nor not before: no date is no answer.
      assert.deepEqual(
        await by({
          kind: 'not',
          schemaVersion: 'v6',
          term: compare(due, 'lessThan', today()),
        }),
        ['Saw'],
      );
    });

    await t.test(
      'the database and the server give one answer, on both sides of two midnights',
      async () => {
        const rows = [
          ['a', '2026-06-29', '80', 'CAD'],
          ['a', '2026-06-30', null, 'CAD'],
          ['b', '2026-06-29', '900', 'USD'],
          ['b', '2026-06-30', '0.5', 'CAD'],
          ['b', null, '-3', null],
        ] as const;
        const conditions: Condition[] = [
          compare(value(DUE), 'lessThan', today()),
          compare(value(DUE), 'lessThan', today(1, 'month')),
          lateBills,
          any(
            empty(value(DUE)),
            compare(value(LEFT), 'lessThan', number('1', 'CAD')),
          ),
          {
            kind: 'not',
            schemaVersion: 'v6',
            term: compare(value(LEFT), 'greaterThan', number('0', 'CAD')),
          },
        ];
        const zones = { a: 'America/Chicago', b: 'America/Los_Angeles' };
        const client = await w.admin.connect();
        try {
          for (const instant of [
            // The shop's midnight has just passed, the yard's is still to come.
            '2026-06-30T05:30:00.000Z',
            '2026-06-30T06:59:59.000Z',
            '2026-06-30T07:00:00.000Z',
          ]) {
            const { rows: days } = await client.query<{
              company: string;
              day: string;
              zone: string;
              boundary: string;
            }>(
              `SELECT company, zone, '00:00' AS boundary, to_char($1::timestamptz AT TIME ZONE zone, 'YYYY-MM-DD') AS day
                 FROM unnest($2::text[], $3::text[]) z(company, zone)`,
              [instant, Object.keys(zones), Object.values(zones)],
            );
            for (const where of conditions) {
              const values: unknown[] = [JSON.stringify(rows)];
              const sql = conditionSql(where, {
                bind: (one) => `$${String(values.push(one))}`,
                // The rows here name their company by a letter.
                days: days.map((one) => ({
                  ...one,
                  company: `00000000-0000-4000-8000-00000000000${one.company}`,
                })),
                company: `('00000000-0000-4000-8000-00000000000' || (r.v->>0))::uuid`,
                column: (operand) =>
                  operand.kind === 'field' && operand.fieldId === DUE
                    ? { sql: '(r.v->>1)::date', as: 'day' }
                    : {
                        sql: '(r.v->>2)::numeric',
                        as: 'number',
                        currency: '(r.v->>3)',
                      },
                refuse: (message) => {
                  throw new Error(message);
                },
              });
              const { rows: kept } = await client.query<{ kept: boolean }>(
                `SELECT ${sql} AS kept FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY r(v, at) ORDER BY at`,
                values,
              );
              assert.deepEqual(
                kept.map((one) => one.kept),
                rows.map(
                  ([company, due, left, currency]) =>
                    conditionTruth(
                      where,
                      (operand) =>
                        operand.kind === 'field' && operand.fieldId === DUE
                          ? due && { kind: 'date', value: due }
                          : left === null
                            ? null
                            : {
                                kind: 'decimal',
                                value: left,
                                precision: 38,
                                scale: 18,
                                currency,
                                unit: null,
                              },
                      days.find((one) => one.company === company)!.day,
                    ) === 'true',
                ),
                `${instant} ${JSON.stringify(where).slice(0, 200)}`,
              );
            }
          }
        } finally {
          client.release();
        }
      },
    );

    await t.test(
      'a rental company whose day is behind: not late yet at its midnight',
      async () => {
        const rental: string = randomUUID();
        const made = await w.world.invoke('legal_entity_create', {
          recordId: rental,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Hire yard',
            [`${NS}:field.legal_entity_code`]: 'YARD',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        });
        assert.equal(made.outcome, 'succeeded');
        const MACHINES = ['Loader', 'Roller'];
        for (const company of [COMPANY as string, rental]) {
          const depot = await w.made(
            DEPOT,
            { name: 'North', ramp: true },
            {},
            w.ana,
            company,
          );
          for (const [name, back, currency, rate, links] of [
            ['Loader', '2026-06-30', 'USD', '100', { depot }],
            ['Roller', '2026-06-29', 'CAD', '400', { depot }],
          ] as const)
            await w.made(
              HIRE,
              { name, back, currency, rate },
              links,
              w.ana,
              company,
            );
        }
        await itIs(COMPANY, '2026-07-01');
        await itIs(rental, '2026-06-30');
        const late = async (company: string) =>
          shown((await page(HIRE, 'Late back', company)).body, MACHINES);
        assert.deepEqual(await late(COMPANY), MACHINES);
        assert.deepEqual(await late(rental), ['Roller'], 'its own day');
        await itIs(rental, '2026-07-01');
        assert.deepEqual(await late(rental), MACHINES);
        // 400 in another currency is not more than 99.50 US dollars.
        const dear = await page(HIRE, 'Dear in dollars', rental);
        assert.deepEqual(shown(dear.body, MACHINES), ['Loader']);
        assert.match(dear.body, /1 is in another currency and not compared\./u);
        const ramp = await page(HIRE, 'From a depot with a ramp', rental);
        assert.deepEqual(shown(ramp.body, MACHINES), MACHINES);
        assert.match(
          ramp.body,
          /This view keeps only records where Depot: Ramp is yes\./u,
        );
        await itIs(COMPANY, '2026-06-30');
      },
    );

    await t.test(
      'who may not see what is left is offered no such view, and told no count',
      async () => {
        const ben = w.ben.actor;
        // Starting the application gives the demo roles their own keys back.
        await w.roleKey(w.ben, TECHNICIAN);
        const { body } = await page(BILL, undefined, COMPANY, ben);
        assert.deepEqual(shown(body, BILLS), BILLS);
        assert.ok(
          !body.includes(viewId(BILL, LATE)),
          'a view that goes by a hidden amount was offered',
        );
        assert.equal(tab(body, BILL, 'Look at these'), '3');
        const asked = await page(BILL, LATE, COMPANY, ben);
        assert.doesNotMatch(asked.body, /Left is more than/u);
        const today = await get(
          { surface: `${NS}:surface.inventory_today` },
          ben,
        );
        assert.doesNotMatch(
          today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '),
          /Late bills \d|\d Late bills/u,
          'a card counted by a hidden amount',
        );
        // Asked directly, the gateway itself refuses, for the rows and a count.
        for (const more of [
          { conditions: { where: lateBills } },
          { conditions: { where: filled(value(LEFT)) } },
          {
            viewCounts: [
              {
                viewId: viewId(BILL, LATE),
                filters: [],
                conditions: { where: lateBills },
              },
            ],
          },
        ])
          await assert.rejects(
            w.list(w.ben, BILL, more),
            /LIST_FIELD_NOT_AUTHORIZED|a field the list query selects/u,
            JSON.stringify(more),
          );
        // The currency beside an amount is a value of its own.
        await assert.rejects(
          w.list(w.ana, HIRE, {
            conditions: {
              where: compare(value(RATE), 'greaterThan', number('1', 'USD')),
              currencies: [{ of: RATE, by: `${CURRENCY}_of_nobody` }],
            },
          }),
          /a field the list query selects/u,
        );
        // Nor is anything told by a depot somebody may not see.
        await withoutPermission(w, w.ben, `${NS}:permission.${DEPOT}_read`);
        const cut = await page(HIRE, 'From a depot with a ramp', COMPANY, ben);
        assert.match(
          cut.body,
          /This view chooses its rows by Depot, which you may not see/u,
        );
      },
    );

    // SOURCES-MORE-1: Today had two tables of its own for this.
    await t.test(
      'what is due in the next days, past 25 late ones, and what is new',
      async () => {
        for (let one = 1; one <= 25; one += 1)
          await w.made(BILL, {
            name: `Late ${String(one)}`,
            due: `2026-05-${String((one % 20) + 1).padStart(2, '0')}`,
            left: '1',
          });
        for (const name of ['Next A', 'Next B', 'Next C'])
          await w.made(BILL, { name, due: '2026-07-01', left: '1' });
        const by = async (
          from: number,
          to: number,
          direction: 'ascending' | 'descending',
        ) => {
          const found = await w.list(w.ana, BILL, {
            pageSize: 6,
            conditions: {
              where: all(
                compare(value(DUE), 'greaterThanOrEqual', today(from)),
                compare(value(DUE), 'lessThanOrEqual', today(to)),
              ),
            },
            sort: [{ fieldId: DUE, direction }],
          });
          assert.equal(found.listCoverage!.totalCount, found.records.length);
          return found.records.map(({ values }) => String(values[NAME]));
        };
        const due = await by(0, 7, 'ascending');
        assert.equal(due[0], 'Saw', 'what is due today comes first');
        assert.deepEqual(due.slice(1).sort(), ['Next A', 'Next B', 'Next C']);
        assert.deepEqual(await by(-7, 0, 'descending'), ['Saw', 'Pump']);
      },
    );
  } finally {
    await app.close();
  }
});
