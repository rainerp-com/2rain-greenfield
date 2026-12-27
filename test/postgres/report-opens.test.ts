// postgres-suite: postgres-791 (estimate 300 s)
/**
 * REPORT-OPENS-1 on PostgreSQL, from Customize to the page: what an invoice
 * was raised from groups it and its lines, a figure opens the records it adds
 * up and they add up to it, and void papers are left out.
 *
 * L-1 is out three days in two orders (2 x 270.00), L-2 fourteen days in the
 * first of them (1,230.00) on the same invoice; a third order is billed for
 * L-1 and its invoice voided.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { entity, N } from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  DAY_OF,
  LINES,
  reportPages,
  reportStep,
  STATE,
} from '../helpers/report-opens-world.js';
import {
  INVOICE,
  ORDER,
  price,
  PUMP,
  RULE,
  severalUnits,
  SLOT,
  UNIT,
  UNIT_STEPS,
} from '../helpers/several-units.js';
import { role, type Step } from '../helpers/three-in-one-setup.js';

const REPORTS = {
  machine: 'Income by machine',
  order: 'Invoices by order',
  mixed: 'Invoices by machine',
  state: 'Invoices, by state',
  before: 'Invoices with void ones',
} as const;
const MACHINE = 'Raised from Units list › Pumps (booked) (linked record)';
const STEPS: readonly Step[] = [
  ...UNIT_STEPS,
  price,
  reportStep({
    name: REPORTS.machine,
    on: LINES,
    groups: [MACHINE],
    sums: ['Sum Amount', 'Count lines'],
  }),
  reportStep({
    name: REPORTS.order,
    on: INVOICE,
    groups: ['Raised from Orders (linked record)'],
    sums: ['Sum Total'],
    filters: [
      { kind: 'membership', fieldId: STATE },
      { kind: 'dateRange', fieldId: DAY_OF },
    ],
  }),
  reportStep({
    name: REPORTS.mixed,
    on: INVOICE,
    groups: [MACHINE],
    sums: ['Sum Total'],
  }),
  reportStep({
    name: REPORTS.state,
    on: INVOICE,
    groups: ['Raised from Orders (linked record)'],
    sums: ['Sum Total'],
    more: {
      columns: { kind: 'direct', fieldId: STATE },
      voidPapers: 'counted',
    },
  }),
  reportStep({
    name: REPORTS.before,
    on: INVOICE,
    groups: ['Currency'],
    sums: ['Sum Total'],
    more: { voidPapers: 'counted' },
  }),
];

/** BATCH-281: a role that may not see the State of an invoice. */
const HIDDEN: readonly Step[] = [
  role({
    name: 'Reader',
    permissions: [
      `${N}permission.legal_entity_read`,
      `${N}permission.${INVOICE}_read`,
    ],
  }),
  {
    name: 'The reader does not see the State of an invoice',
    draft: () => ({
      kind: 'declareRoleReads',
      roleKey: 'reader',
      entity: entity(INVOICE),
      hiddenFields: [STATE],
    }),
  },
];

/** Linked records stand in no order of their names. */
const byName = (rows: readonly (readonly string[])[]) =>
  [...rows].sort(([a], [b]) => (a! < b! ? -1 : 1));

test('reports of papers', { timeout: 1_500_000 }, async (t) => {
  await withProofWorld('report-opens', [...STEPS, ...HIDDEN], async (w) => {
    const s = await severalUnits(w, '3');
    const l1 = await s.pump('L-1');
    const l2 = await s.pump('L-2');
    const alder = await w.party('Alder');
    const billed: string[] = [];
    const bill = async (order: string, line: string, day: string) => {
      assert.equal(await w.generate(ORDER, order), 'succeeded');
      const [charge] = await w.charges(line, INVOICE);
      assert.ok(charge);
      billed.push(charge.invoice);
      assert.equal(await w.issue(INVOICE, charge.invoice, day), 'succeeded');
      return charge.invoice;
    };
    const hired = async (
      name: string,
      from: string,
      until: string,
      ...things: readonly (readonly [string, string])[]
    ) => {
      const order = await s.order(alder, name);
      const units = [];
      for (const [thing, end] of things)
        units.push({
          end,
          thing,
          unit: await order.unit(from, end),
        });
      if (name === 'First')
        await w.publish(UNIT, units[0]!.unit.line, RULE, {
          day: '90',
          week: '615',
          fourWeek: '2460',
        });
      await order.move('agree');
      for (const { unit, thing } of units) {
        await unit.move('agree');
        await unit.hold(thing);
        await unit.confirm();
      }
      await w.clock(from);
      for (const { unit } of units) await unit.out();
      for (const { unit, end } of units) {
        await w.clock(end);
        await unit.back();
      }
      return { id: order.id, line: units[0]!.unit.line, until };
    };
    await w.clock('2027-05-31T09:00');
    const first = await hired(
      'First',
      '2027-06-01T09:00',
      '2027-06-15T09:00',
      [l1, '2027-06-04T09:00'],
      [l2, '2027-06-15T09:00'],
    );
    const both = await bill(first.id, first.line, '2027-06-15');
    const second = await hired(
      'Second',
      '2027-06-16T09:00',
      '2027-06-19T09:00',
      [l1, '2027-06-19T09:00'],
    );
    await bill(second.id, second.line, '2027-06-19');
    const third = await hired('Third', '2027-06-20T09:00', '2027-06-21T09:00', [
      l1,
      '2027-06-21T09:00',
    ]);
    const gone = await bill(third.id, third.line, '2027-06-21');
    assert.equal(await w.voided(INVOICE, gone), 'succeeded');
    const pages = reportPages(w);

    await t.test(
      'income by machine, by the lines of the invoices',
      async () => {
        const page = await pages.report(REPORTS.machine);
        assert.deepEqual(byName(page.cells), [
          ['All groups', 'CAD', '1770.00', '3'],
          ['L-1', 'CAD', '540.00', '2'],
          ['L-2', 'CAD', '1230.00', '1'],
        ]);
        assert.match(page.note, /^Void papers are left out\. Count them too$/u);
      },
    );
    await t.test('540.00 opens its two invoices of 270.00', async () => {
      const page = await pages.report(REPORTS.machine);
      const opened = await pages.open(page, 'L-1');
      assert.equal(opened.status, 200, opened.text.slice(0, 600));
      assert.deepEqual(
        opened.cells.map((row) => row.at(-1)),
        ['270.00', '270.00', '540.00'],
      );
      assert.equal(opened.cells.at(-1)![0], '2 lines');
      assert.match(opened.text, /Pumps \(booked\) › Name: L-1 · CAD/u);
      assert.match(opened.cells[0]![0]!, /^OI-\d+$/u);
      const invoice = await pages.read(opened.rows[0]![0]!.href!);
      assert.equal(invoice.status, 200);
      assert.match(invoice.text, /Raised from/u);
      // The second page keeps the whole figure below.
      const later = new URL(
        page.rows.find(([cell]) => cell!.text === 'L-1')!.at(-1)!.href!,
        w.app.baseUrl,
      );
      later.searchParams.set('openFrom', '1');
      assert.deepEqual(
        (await pages.read(later)).cells.map((row) => row.at(-1)),
        ['270.00', '540.00'],
      );
      for (const [group, count] of [
        ['L-2', '1 line'],
        ['All groups', '3 lines'],
      ] as const) {
        const other = await pages.open(page, group);
        assert.equal(other.cells.at(-1)![0], count);
        assert.equal(
          other.cells.at(-1)!.at(-1),
          page.cells.find(([name]) => name === group)![2],
        );
      }
    });
    await t.test('void papers, asked for on the page', async () => {
      const page = await pages.report(REPORTS.machine, {
        voidPapers: 'counted',
      });
      assert.deepEqual(byName(page.cells)[1], ['L-1', 'CAD', '630.00', '3']);
      assert.match(page.note, /counted, because you asked .* Leave them out/u);
      const opened = await pages.open(page, 'L-1');
      assert.deepEqual(opened.cells.map((row) => row.at(-1)).sort(), [
        '270.00',
        '270.00',
        '630.00',
        '90.00',
      ]);
    });
    await t.test('the invoices by order, and by State', async () => {
      const page = await pages.report(REPORTS.order);
      assert.deepEqual(byName(page.cells), [
        ['All groups', 'CAD', '1770.00'],
        ['First', 'CAD', '1500.00'],
        ['Second', 'CAD', '270.00'],
      ]);
      const voids = await pages.report(REPORTS.order, {
        [STATE]:
          STATE.replace(':derived_state_field.machine.', ':state.') + '_void',
      });
      assert.deepEqual(voids.cells, [
        ['Third', 'CAD', '90.00'],
        ['All groups', 'CAD', '90.00'],
      ]);
      const opened = await pages.open(voids, 'Third');
      assert.deepEqual(opened.cells.at(-1), ['1 record', '90.00']);
      // A figure of a period opens the invoices of that period only.
      const week = await pages.report(REPORTS.order, {
        [`${DAY_OF}.from`]: '2027-06-16',
        [`${DAY_OF}.until`]: '2027-06-20',
      });
      const all = await pages.open(week, 'All groups');
      assert.deepEqual(all.cells.at(-1), ['1 record', '270.00']);
    });
    await t.test(
      'one invoice of two machines is of neither alone',
      async () => {
        const page = await pages.report(REPORTS.mixed);
        assert.deepEqual(byName(page.cells), [
          ['All groups', 'CAD', '1770.00'],
          ['L-1', 'CAD', '270.00'],
          ['Several records', 'CAD', '1500.00'],
        ]);
        const opened = await pages.open(page, 'Several records');
        assert.deepEqual(opened.cells.at(-1), ['1 record', '1500.00']);
        assert.ok(opened.rows[0]![0]!.href!.includes(both));
      },
    );
    await t.test('each cell of a pivot opens its own', async () => {
      const page = await pages.report(REPORTS.state);
      let opened = 0;
      for (const row of page.rows)
        for (const { text, href } of row) {
          if (!href) continue;
          const behind = await pages.read(href);
          assert.equal(behind.status, 200);
          assert.equal(behind.cells.at(-1)!.at(-1), text);
          const cents = (amount: string) => Math.round(Number(amount) * 100);
          assert.equal(
            behind.cells
              .slice(0, -1)
              .reduce((sum, cells) => sum + cents(cells.at(-1)!), 0),
            cents(text),
          );
          opened += 1;
        }
      assert.ok(opened >= 12, `only ${String(opened)} figures open`);
    });
    const without = async (permission: string, run: () => Promise<void>) => {
      const id = `${N}permission.${permission}`;
      const { rows } = await w.pool.query<{ id: string }>(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id::text AS id',
        [id],
      );
      assert.ok(rows.length, `nobody held ${id}`);
      try {
        await run();
      } finally {
        await w.pool.query(
          'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])',
          [id, rows.map((row) => row.id)],
        );
      }
    };
    await t.test(
      'a right that is missing shows no figure and no name',
      async () => {
        const whole = await pages.report(REPORTS.machine);
        const figure = whole.rows
          .find(([cell]) => cell!.text === 'L-1')!
          .at(-1)!.href!;
        // The bookings, the machines, the units, the invoices, and the amount.
        for (const permission of [
          `${UNIT}_bookings`,
          `${PUMP}_read`,
          `${UNIT}_read`,
          `${INVOICE}_read`,
          `${LINES}_read`,
          `custom_report_field_${LINES}_amount`,
        ])
          await without(permission, async () => {
            for (const page of [
              await pages.report(REPORTS.machine),
              await pages.read(figure),
            ]) {
              assert.equal(page.status, 404, permission);
              assert.doesNotMatch(page.text, /L-1|540|270|OI-/u, permission);
            }
          });
        await without(`${ORDER}_read`, async () => {
          const page = await pages.report(REPORTS.order);
          assert.deepEqual(page.cells, [
            ['Restricted', 'CAD', '1770.00'],
            ['All groups', 'CAD', '1770.00'],
          ]);
          const opened = await pages.open(page, 'Restricted');
          assert.doesNotMatch(opened.text, /First|Second/u);
          assert.deepEqual(opened.cells.at(-1), ['2 records', '1770.00']);
        });
      },
    );
    await t.test(
      'BATCH-281: who may not see State reads no figure that leaves void papers out, and opens none',
      async () => {
        const order = await pages.report(REPORTS.order);
        const figure = order.rows[0]!.at(-1)!.href!;
        const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
        const people = async (who: typeof buyer) =>
          w.app.runtime.entry.run(who, (view) =>
            Promise.resolve([
              view.tenantId,
              view.environmentId,
              view.principalId,
            ]),
          );
        const [tenant, environment, ben] = await people(buyer);
        const [, , ana] = await people({
          headers: { cookie: 'northstar-demo-actor=manager' },
        });
        /** Ben alone holds a role of this key, with all that the manager may. */
        const holds = async (key: string) => {
          await w.pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
            [tenant, environment, ben],
          );
          const id = randomUUID();
          await w.pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`,
            [tenant, environment, id, key],
          );
          await w.pool.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
               FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
              WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
                AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [tenant, environment, id, ana],
          );
          await w.pool.query(
            'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id) VALUES ($1, $2, gen_random_uuid(), $3, $4)',
            [tenant, environment, ben, id],
          );
        };
        const his = reportPages(w, buyer);
        await holds('other');
        assert.deepEqual(
          (await his.report(REPORTS.order)).cells.at(-1),
          order.cells.at(-1),
          'the same role that sees State reads the report',
        );
        await holds('reader');
        for (const page of [
          await his.report(REPORTS.order),
          await his.read(figure),
        ])
          assert.doesNotMatch(
            page.text,
            /1770|1500\.00|270\.00|OI-/u,
            'a figure told who may not see State which invoices are void',
          );
      },
    );
    await t.test(
      'another company, and another tenant, read nothing',
      async () => {
        const [tenant, environment] = [
          w.app.runtime.identity.tenantId,
          w.app.runtime.identity.environmentId,
        ];
        const asked = async (company: string, asTenant: string) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [asTenant, environment],
            );
            const { rows } = await client.query<{
              raised: number;
              booked: number;
            }>(
              `SELECT (SELECT count(*) FROM north_star_internal.report_raised_from($1,$2,false,$3::uuid[]))::int AS raised,
                    (SELECT count(*) FROM north_star_internal.report_booked_by($1,$4,$5,$6::uuid[]))::int AS booked`,
              [
                company,
                entity(ORDER),
                billed,
                SLOT,
                entity(PUMP),
                [first.line, second.line],
              ],
            );
            return rows[0]!;
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        assert.deepEqual(await asked(COMPANY, tenant), {
          raised: 3,
          booked: 2,
        });
        assert.deepEqual(await asked(randomUUID(), tenant), {
          raised: 0,
          booked: 0,
        });
        assert.deepEqual(await asked(COMPANY, randomUUID()), {
          raised: 0,
          booked: 0,
        });
      },
    );
    await t.test('a CSV says what it does with void papers', async () => {
      const page = await pages.report(REPORTS.machine);
      const href = /<a download href="([^"]+)"/u.exec(page.html)?.[1];
      assert.ok(href);
      const file = await pages.read(href.replaceAll('&amp;', '&'));
      assert.match(file.html, /"Void papers"/u);
      assert.match(file.html, /"Left out","L-1","CAD","540\.00"/u);
    });
    await t.test('a report that counts void papers says so', async () => {
      const page = await pages.report(REPORTS.before);
      assert.deepEqual(page.cells.at(-1), ['All groups', 'CAD', '1860.00']);
      assert.match(page.note, /^Void papers are counted in these figures\./u);
      // A report of before opens its figures too.
      for (const [first] of page.cells) {
        const opened = await pages.open(page, first!);
        assert.deepEqual(opened.cells.at(-1), ['3 records', '1860.00']);
      }
    });
  });
});
