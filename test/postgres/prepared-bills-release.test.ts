// postgres-suite: postgres-314 (estimate 357 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, over releases: prices published and a period issued
 * BEFORE the change is added stay as they are, the next period is prepared after
 * it, and nothing is after it was taken off or rolled back. A quantity changed
 * after two invoiced months counts from the third.
 *
 * Units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool } from 'pg';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { preparedCount } from '../helpers/change-count.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { generateOf, preparing } from '../helpers/prepared-bills.js';
import { controls, HOUR, UNITS, withHires } from '../helpers/rate-hires.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'month',
  rule: 'Time rates',
  units: ['month'],
  prices: ['250'],
} as const;
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;
/** 1 January to the end of June; the clocks move in between. */
const HALF_YEAR = 181 - 1 / 24;
const month = (k: number, cents: string) => [
  `2026-0${String(k)}-01`,
  `2026-0${String(k + 1)}-01`,
  cents,
];

/** CHANGE-COUNT-4. Copy one real charge inside a rolled-back fixture.
 * Keep the immutable charge, supply and line separate so we can also
 * check a disagreement in company or the paper carrying the line. */
async function withOneMoreCharge(
  pool: Pool,
  scope: Parameters<typeof preparedCount>[1],
  count: Awaited<ReturnType<typeof preparedCount>>,
  charge: string,
  physical: string,
  company: string,
) {
  const table =
    'north_star_module.' + physicalNameFor('table', scope.invoice + '_lines');
  const line = randomUUID();
  const keys = [scope.tenant, scope.environment];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Let the invoice line calculate its generated fields from the copy.
    const {
      rows: [columns],
    } = await client.query<{ names: string }>(
      `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names
         FROM pg_catalog.pg_attribute WHERE attrelid=$1::regclass AND attnum>0
          AND NOT attisdropped AND attgenerated='' AND attidentity='' AND attname<>'record_id'`,
      [table],
    );
    assert.ok(columns?.names);
    const copied = await client.query(
      `INSERT INTO ${table} (record_id,${columns.names})
       SELECT $5::uuid,${columns.names}
         FROM ${table} WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)`,
      [...keys, scope.company, physical, line],
    );
    assert.equal(copied.rowCount, 1);
    const supplied = await client.query(
      `INSERT INTO platform.open_item_supplied_lines
       SELECT (jsonb_populate_record(NULL::platform.open_item_supplied_lines,to_jsonb(s)||
          jsonb_build_object('line_id',$4::uuid,'supply_key',$4::uuid::text,'legal_entity_id',$5::uuid))).*
         FROM platform.open_item_supplied_lines s WHERE (tenant_id,environment_id,line_id)=($1,$2,$3)`,
      [...keys, charge, line, company],
    );
    assert.equal(supplied.rowCount, 1);
    const charged = await client.query(
      `INSERT INTO platform.billing_charge_lines
       SELECT (jsonb_populate_record(NULL::platform.billing_charge_lines,to_jsonb(l)||jsonb_build_object('line_id',$4::uuid))).*
         FROM platform.billing_charge_lines l WHERE (tenant_id,environment_id,line_id)=($1,$2,$3)`,
      [...keys, charge, line],
    );
    assert.equal(charged.rowCount, 1);
    return await count({}, client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

test(
  'REPEAT-BILL-1: added to a live price rule, taken off and rolled back',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills-release',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review, change, rollback }) => {
        const books = await hireInvoices({ app, pool, world });
        const priced = await hire(UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        assert.equal(
          (await priced.post(controls(shown.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const prepare = (how: 'whenDue' | 'no') =>
          change([
            {
              kind: 'declarePreparedBills',
              entity: `northstar.app:entity.${UNITS.local}`,
              prepare: how,
            } as CustomizationPatch,
          ]);
        const p = await preparing({ app, pool });
        try {
          // Two units at 250.00 a month.
          const on = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
          await on.elapsed(since('2026-02-01'));
          await on.generate();
          const [january] = await p.standing(on.recordId);
          assert.equal(january!.cents, '50000');
          await books.issue(january!, '2026-02-01', '500');
          const ann = await p.owner();

          await t.test(
            'before it is added nothing can be set up, and the page is not there',
            async () => {
              await assert.rejects(
                p.setUp(ann, UNITS.local),
                /no longer prepared by themselves/u,
              );
              const generates = await p.view(async (view) =>
                app.runtime.preparedBills.generatesFor(
                  view,
                  'northstar.app:entity.custom_hire_invoice',
                ),
              );
              assert.deepEqual(generates, []);
            },
          );

          const scope = {
            tenant: p.scope.tenantId,
            environment: p.scope.environmentId,
            company: p.company,
            entity: `northstar.app:entity.${UNITS.local}`,
            generate: generateOf(UNITS.local),
            invoice: `northstar.app:entity.${HIRE_INVOICE}`,
          };
          const before = await (await preparedCount(pool, scope))();
          await prepare('whenDue');
          const count = await preparedCount(pool, scope);
          const empty = await count();
          let waiting: bigint | null | undefined;
          let issued: bigint | null | undefined;
          let disabled: bigint | null | undefined;
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const cents = async () =>
            (await p.standing(on.recordId)).map((l) => [l.from, l.to, l.cents]);
          await t.test(
            'the price published before it stands, and February is prepared at it',
            async () => {
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              waiting = await count();
              assert.deepEqual(
                await cents(),
                [month(1, '50000'), month(2, '50000')],
                'the price published before is lost: ' +
                  JSON.stringify(await p.itemsOf(scheduleId)),
              );
            },
          );

          await t.test(
            'the quantity changes after January and February were invoiced: they stand, and March is for three',
            async () => {
              const [, february] = await p.standing(on.recordId);
              assert.ok(february, 'February has no draft to issue');
              await books.issue(february, '2026-03-01', '500');
              issued = await count();
              const done = await world.invoke(`${UNITS.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(UNITS.local, on.recordId))
                  .revision,
                patch: {
                  [`northstar.app:field.${UNITS.local}_units`]: '3',
                },
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              assert.deepEqual(
                await cents(),
                [month(1, '50000'), month(2, '50000'), month(3, '75000')],
                'invoiced months are billed again at the new quantity',
              );
            },
          );

          const next = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
          await t.test(
            'taken off: the run refuses in words and drafts nothing; what stands stays',
            async () => {
              await prepare('no');
              disabled = await (await preparedCount(pool, scope))();
              await next.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              assert.deepEqual(await p.standing(next.recordId), []);
              assert.equal((await cents()).length, 3, 'what stood is gone');
              const { rows } = await pool.query<{ outcome: unknown }>(
                'SELECT outcome FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key DESC LIMIT 1',
                [scheduleId],
              );
              assert.match(
                JSON.stringify(rows[0]!.outcome),
                /no longer prepared by themselves/u,
              );
            },
          );

          await t.test(
            'rolled back to the release before: it is prepared again, at the same price',
            async () => {
              await rollback();
              await p.run(scheduleId);
              assert.deepEqual(
                (await p.standing(next.recordId)).map((l) => l.cents),
                ['50000'],
                'the price is lost after a rollback: ' +
                  JSON.stringify(await p.itemsOf(scheduleId, next.recordId)),
              );
              assert.equal(
                before,
                null,
                'a rule without preparation supplied a count',
              );
              assert.equal(
                empty,
                0n,
                'a newly enabled rule already had prepared drafts',
              );
              assert.ok(waiting && waiting > 0n, 'a prepared draft was missed');
              assert.equal(
                issued,
                waiting - 1n,
                'an issued invoice stayed in prepared drafts',
              );
              assert.equal(
                disabled,
                null,
                'removing preparation proved there were no drafts',
              );
              assert.equal(
                await count(),
                null,
                'a stale release counted drafts after rollback',
              );
              const restored = await preparedCount(pool, scope);
              for (const wrong of [
                { tenant: randomUUID() },
                { environment: randomUUID() },
                { company: randomUUID() },
                { release: randomUUID() },
                { fence: '-1' },
                { entity: scope.invoice },
                { generate: generateOf(HIRES.local) },
                { invoice: scope.entity },
                { what: 'issued' },
              ])
                assert.equal(
                  await restored(wrong),
                  null,
                  'an uncertain scope supplied a draft count',
                );
              const drafts = await restored();
              assert.ok(
                drafts && drafts >= 2n,
                'one of the two standing drafts was missed',
              );
              const [feb] = await p.standing(next.recordId);
              const [, , march] = await p.standing(on.recordId);
              assert.ok(feb && march && feb.invoice !== march.invoice);
              const extra = (physical: string, company: string) =>
                withOneMoreCharge(
                  pool,
                  scope,
                  restored,
                  feb.line,
                  physical,
                  company,
                );
              assert.equal(
                await extra(feb.line, p.company),
                drafts,
                'one invoice counted twice for two charges',
              );
              assert.equal(
                await extra(feb.line, randomUUID()),
                null,
                'a supply in another company proved a count',
              );
              assert.equal(
                await extra(march.line, p.company),
                null,
                'a line on another invoice proved a count',
              );
              const ordinary = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
              await ordinary.elapsed(since('2026-02-01'));
              await ordinary.generate();
              assert.ok((await p.standing(ordinary.recordId)).length);
              assert.equal(
                await restored(),
                drafts,
                'an ordinary draft counted as prepared',
              );
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
      },
    );
  },
);
