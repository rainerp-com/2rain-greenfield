// postgres-suite: postgres-279 (estimate 130 s)
/**
 * RETURN-CREDIT-1: a line billed in cases whose goods come back one by one, and
 * serial numbers named on the credit. The design enters quantities in any unit.
 *
 * 2 cases of 12 are 24 each, billed at 100.00. 3 each back:
 *   100.00 * 3 / 24 = 12.50; 1 more: 100.00 * 4 / 24 = 16.67, less 12.50 = 4.17.
 * 5 serials billed at 100.00: S-2 back is 20.00, then S-4 is 20.00.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { COMPANY } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  returnCreditInitial,
  returnCreditMoves,
  STOCK,
} from '../helpers/return-credit-world.js';
import { CREDIT } from '../helpers/staff-held-money.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const ns = 'northstar.app:';
const SLUG = 'return-credit-numbers';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('cases come back one by one, and a serial number is named', async (t) => {
  const { compiled: compiledApplication } = returnCreditInitial(
    { stock: true, enteredUnits: true },
    true,
  );
  await withEphemeralPostgres(SLUG, async ({ pool, connection }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
    } finally {
      client.release();
    }
    // A design with entered units reads its conversions while it is verified,
    // so its grants come first (ENTERED-UNITS-ACTIVATION-1).
    const scope = await ensureScope(pool, SLUG, 'production');
    await provisionLocalDemoAuthorization(
      pool,
      scope.runtime,
      releasePolicyBindings(
        parseCompiledApplication(compiledApplication).application
          .normalizedDefinitionBytes,
        true,
      ),
    );
    const runtime = await startRuntime(
      `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
      SLUG,
      {
        compiledApplication,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      },
    );
    try {
      const { day } = (
        await pool.query<{ day: string }>(
          "SELECT (current_timestamp AT TIME ZONE 'America/Edmonton')::date::text AS day",
        )
      ).rows[0]!;
      const over = (customer: string, locationId: string) => {
        const moves = returnCreditMoves({
          operationGateway: runtime.operationGateway,
          operationMediation: runtime.operationMediation,
          run: (press) => runtime.entry.run(MANAGER, press),
          pool,
          company: COMPANY,
          locationId,
          customer,
          day,
          create: (type, values, relations) => create(type, values, relations),
          issue: (type, id) =>
            moves.post(`${ns}operation.${type}_action_issue`, id),
          opens: false,
        });
        return moves;
      };
      const setup = over('', '');
      const create = async (
        local: string,
        values: Record<string, string>,
        relations: Record<string, string> = {},
        company = true,
      ) => {
        const recordId = randomUUID();
        const own = (kind: string, of: Record<string, string>) =>
          Object.fromEntries(
            Object.entries(of).map(([key, value]) => [
              `${ns}${kind}.${local}_${key}`,
              value,
            ]),
          );
        await setup.done(
          setup.press(`${ns}operation.${local}_create`, {
            recordId,
            ...(company && { legalEntityId: COMPANY }),
            values: own('field', values),
            relations: own('relation', relations),
          }),
        );
        return recordId;
      };
      const w = over(
        await create(
          'party',
          { number: 'C-01', name: 'Customer A' },
          {},
          false,
        ),
        await create(
          'location',
          {
            code: 'NORTH',
            name: 'North depot',
            type: `${ns}option.warehouse`,
          },
          {},
          false,
        ),
      );
      const unit = (code: string) =>
        create('custom_unit', { code, name: code, places: '0' }, {}, false);
      const [each, cased] = [await unit('EA'), await unit('CS')];
      const drafted = async (invoice: string) =>
        (await w.credits()).find(
          (c) => c.state === 'draft' && c.invoice === invoice,
        )!;

      await t.test('billed in cases, back in each', async () => {
        const kit = await w.item('CASED', '100');
        await create(
          'custom_unit_conversion',
          { name: 'Case of 12', stock_units: '12', entered_units: '1' },
          { from_unit: cased, to_unit: each, item: kit },
        );
        const order = await w.order('Cases', [kit, '2', '100', 'CS']);
        const [line] = order.lines as [string];
        const slip = await w.ship(order.id);
        const invoice = await w.billed(order.id);
        for (const [back, amount] of [
          ['3', '12.5'],
          ['1', '4.17'],
        ] as const) {
          await w.back(order.id, slip, [[line, back]]);
          await w.done(w.draftCredit(order.id));
          const draft = await drafted(invoice.id);
          assert.deepEqual(draft.lines, [
            {
              line: invoice.lines[0],
              amount,
              quantity: back,
              words: `${back} EA of Item CASED came back`,
            },
          ]);
          await w.post(`${ns}operation.${CREDIT}_action_issue`, draft.id);
        }
      });

      await t.test(
        'the serial that came back is named, not the others',
        async () => {
          await switchStockTracking(
            pool,
            scope.runtime,
            await seatStaffAccount(pool, scope.runtime, 'staff-owner'),
            COMPANY,
          );
          const serials = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5'];
          const drill = await w.item('DRILL', '5', serials);
          const order = await w.order('Serials', [drill, '5', '100', 'EA']);
          const [line] = order.lines as [string];
          const slip = await w.ship(order.id, {
            quantities: serials.map((trackingNumber) => ({
              lineId: line,
              quantity: '1',
              trackingNumber,
            })),
          });
          const invoice = await w.billed(order.id);
          const number = `${ns}field.${STOCK.slipLineEntityId.split('entity.')[1]!}_lot_or_serial`;
          const out = await w.rows<{ id: string; number: string }>(
            `SELECT record_id::text AS id, "${w.column(number.slice((ns + 'field.').length))}" AS number
             FROM ${w.table(STOCK.slipLineEntityId)} WHERE ${w.link(`custom_${STOCK.stem}_slip_lines_parent`)}=$1`,
            [slip],
          );
          for (const serial of ['S-2', 'S-4']) {
            await w.backLines(order.id, slip, [
              [out.find((one) => one.number === serial)!.id, '1'],
            ]);
            await w.done(w.draftCredit(order.id));
            const draft = await drafted(invoice.id);
            assert.deepEqual(
              draft.lines.map((l) => [l.quantity, l.amount, l.words]),
              [['1', '20', `1 EA of Item DRILL came back (number ${serial})`]],
            );
            await w.post(`${ns}operation.${CREDIT}_action_issue`, draft.id);
          }
        },
      );
    } finally {
      await runtime.close();
    }
  });
});
