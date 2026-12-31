// postgres-suite: postgres-958 (estimate 260 s)
/**
 * STANDING-YES-1, slice 1, on PostgreSQL: what moves stock and what an engine
 * books from it, prepared by a company's own workflow and done by a person. The
 * quantity and the money are the act's own, read in its own review; nothing in
 * what the program prepared can say another figure.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  ownEquipmentDesign,
  ownEquipmentWorld,
  UNIT,
} from '../helpers/own-equipment-world.js';
import {
  ARRIVAL,
  changed,
  JOB,
  ns,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { preparedPress } from '../helpers/prepared-press.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const STOCK = deriveLineStockIds(`${ns}entity.${JOB}_lines`);
const BECOME = 'northstar.steps:act.become_equipment';
const BACK = 'northstar.steps:act.back_to_stock';
const UNITS = `${ns}entity.${UNIT}`;
const withNudges = (design: Json) => changed(design, NUDGE);

test(
  'a slip, what it takes out of stock, goods that arrive and a unit’s two acts are prepared by code and done by a person, once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-prepared-stock',
      async ({ connection, pool }) => {
        const slug = 'prepared-stock';
        const { design } = ownEquipmentDesign(withNudges);
        const w = await ownEquipmentWorld(slug, connection, pool, withNudges);
        const { user, host, port, database } = connection;
        const desk = await deskOver(
          w.runtime,
          {
            compiledApplication: rentalApplication(
              design as never,
              customPermissionBindings(design),
            ),
            databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
            tenantSlug: slug,
          },
          connection,
          pool,
          ['nudge'],
          (before) => ({ authored: before.reduce<Json>(changed, design) }),
        );
        try {
          const today = (
            await pool.query<{ day: string }>(
              "SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS day",
            )
          ).rows[0]!.day;
          const equipment = (
            await pool.query<{ id: string }>(
              "SELECT account_id::text AS id FROM platform.ledger_accounts WHERE account_code='1500'",
            )
          ).rows[0]!.id;
          const made = nudgesFor({
            draft: { act: STOCK.takeOperationId },
            slip: { act: STOCK.issueOperationId },
            goods: { act: `${ns}operation.${ARRIVAL}_action_receive_stock` },
            become: {
              act: BECOME,
              of: UNITS,
              answers: {
                months: '45',
                ready: today,
                account: equipment,
                residual: '30',
              },
            },
            back: { act: BACK, of: UNITS },
          });
          await desk.automate(made);
          const { prepared, read, review, agree } = preparedPress(desk);
          const nothingApart = async () =>
            assert.deepEqual(await w.reconciled(), [
              { difference: '0', first: null },
            ]);
          const part = await w.item('PART');
          await w.shelf([[part, '9', '397']]);

          await t.test('goods that arrive: their value, once', async () => {
            const more = await w.item('MORE');
            const { recordId, lines } = await w.order('More', [
              { item: more, quantity: '2', rate: '10' },
            ]);
            const arrived = await w.arrival(
              'Came',
              recordId,
              [{ item: more, quantity: '2', origin: lines[0]!, cost: '10' }],
              w.now(0),
            );
            const before = await w.held(more);
            const at = await prepared(
              'goods',
              `${ns}entity.${ARRIVAL}`,
              arrived,
            );
            const seen = review(await read(at, null));
            assert.deepEqual(await w.held(more), before);
            await agree(at, {}, seen);
            const after = await w.held(more);
            assert.equal(Number(after[0]), Number(before[0]) + 2, J(after));
            await nothingApart();
          });

          await t.test('out of stock: its quantity, once', async () => {
            const job = await w.making('Job', part, '1', [[part, '1']]);
            const drafting = await prepared(
              'draft',
              `${ns}entity.${JOB}`,
              job.recordId,
            );
            const drafted = review(await read(drafting, null));
            // Its lines stand in what is read, by the names of its own page.
            assert.match(J(drafted.parts), /PART/u);
            const slips = async () =>
              (
                await w.world.list(
                  `${ns}query.${STOCK.slipEntityId.split('entity.')[1]!}_list`,
                )
              ).map(({ recordId }) => recordId);
            assert.deepEqual(await slips(), []);
            await agree(drafting, {}, drafted);
            const [slip, ...more] = await slips();
            assert.ok(slip && !more.length, 'not one slip');
            const at = await prepared('slip', STOCK.slipEntityId, slip);
            const before = await w.held(part);
            const seen = review(await read(at, null));
            assert.match(J(seen.parts), /PART/u);
            assert.deepEqual(await w.held(part), before);
            await agree(at, {}, seen);
            const after = await w.held(part);
            assert.equal(Number(after[0]), Number(before[0]) - 1, J(after));
            await nothingApart();
          });

          await t.test(
            'a made unit becomes our own, and goes back',
            async () => {
              const cart = await w.item('CART', {
                tracking: `${ns}option.item_tracking_unit`,
              });
              const out = await w.place('OUT');
              const job = await w.making('Cart', cart, '1', [[part, '1']]);
              await w.take(job.recordId);
              await w.outsideBill(job.recordId, '53');
              await w.putIn(
                await w.finished(job.recordId, cart, '1', { serial: 'SN-1' }),
              );
              const { recordId: unit } = await w.world.create(
                UNIT,
                { name: 'SN-1' },
                { stock_item: cart, available_at: w.main, out_at: out },
              );
              const at = await prepared('become', UNITS, unit);
              const form = await read(at, null);
              assert.ok(form?.kind === 'ask', J(form));
              const typed = form.starts;
              assert.equal(typed.months, '45', 'what the program stated');
              const told = [
                /Stated by the workflow: [^"]*","value":"1500 Equipment"/u,
                /Stated by the workflow: [^"]*","value":"30"/u,
              ];
              for (const one of told) assert.match(J(form.parts), one);
              const seen = review(await read(at, typed));
              assert.match(J(seen.parts), /450\.00/u);
              for (const one of told) assert.match(J(seen.parts), one);
              const other = review(await read(at, { ...typed, residual: '0' }));
              assert.doesNotMatch(J(other.parts), told[1]!);
              assert.equal(Number((await w.held(cart))[0]), 1);
              await agree(at, typed, seen);
              assert.equal((await w.register(unit)).length, 1);
              assert.equal(Number((await w.held(cart))[0]), 0);
              await nothingApart();

              const again = await prepared('back', UNITS, unit);
              const going = review(await read(again, {}));
              await agree(again, {}, going);
              assert.equal(Number((await w.held(cart))[0]), 1);
              await nothingApart();
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
