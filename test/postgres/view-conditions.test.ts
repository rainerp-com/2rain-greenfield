// postgres-suite: postgres-626 (estimate 200 s)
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
import {
  BILL,
  CURRENCY,
  DEPOT,
  DUE,
  HIRE,
  LATE,
  lateBills,
  LEFT,
  listOf,
  RATE,
  types,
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
      // Two rows a page: the second page holds what is left, not less.
      const ask = (cursor: string | null) =>
        w.list(w.ana, BILL, {
          pageSize: 1,
          cursor,
          conditions: lateBills,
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
      const by = async (more: Record<string, unknown>) =>
        names(
          await w.list(w.ana, BILL, {
            conditions: { match: 'all', tests: [{ of: DUE, ...more }] },
          }),
          BILL,
        );
      // 30 June 2026 is a Tuesday: its week begins on Monday the 29th.
      assert.deepEqual(await by({ is: 'today' }), ['Saw']);
      assert.deepEqual(await by({ is: 'thisWeek' }), ['Pump', 'Saw']);
      assert.deepEqual(await by({ is: 'thisMonth' }), ['Pump', 'Saw']);
      assert.deepEqual(await by({ is: 'afterToday' }), []);
      assert.deepEqual(await by({ is: 'lastDays', days: 30 }), [
        'Lamp',
        'Pump',
        'Saw',
      ]);
      assert.deepEqual(await by({ is: 'olderThanDays', days: 30 }), ['Mower']);
      assert.deepEqual(await by({ is: 'nextDays', days: 0 }), ['Saw']);
      assert.deepEqual(
        await by({ is: 'betweenDays', from: '2026-05-30', to: '2026-05-31' }),
        ['Lamp', 'Mower'],
      );
      assert.deepEqual(await by({ is: 'empty' }), ['Drill']);
      assert.equal((await by({ is: 'filled' })).length, 4);
    });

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
            { name: 'North' },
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
          { conditions: lateBills },
          {
            conditions: {
              match: 'any',
              tests: [{ of: LEFT, is: 'filled' }],
            },
          },
          {
            viewCounts: [
              {
                viewId: viewId(BILL, LATE),
                filters: [],
                conditions: lateBills,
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
              match: 'all',
              tests: [
                {
                  of: RATE,
                  is: 'moreThan',
                  value: '1',
                  currency: 'USD',
                  currencyField: `${CURRENCY}_of_nobody`,
                },
              ],
            },
          }),
        );
      },
    );
  } finally {
    await app.close();
  }
});
