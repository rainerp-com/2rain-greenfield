// postgres-suite: postgres-727 (estimate 490 s)
/**
 * BATCH-277, the join review: two companies share a kind, and each has things
 * of its own that are its stock. What North asks for by kind is no word on
 * South's list of the day, and South's stock goes out as before; what South
 * asks for itself is said there, and stops a transfer. Beside it, machines of a
 * lot that is past its day: what the count calls free can be handed over.
 * Machines are a test case only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { PickSheetView } from '../../apps/web/src/daily-stock.js';
import { COMPANY, worldOver, type AgentWorld } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { LOST_AND_MOVED } from '../helpers/batch-277-kind-steps.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { BY_KIND, KIND_STEPS } from '../helpers/kind-count-steps.js';
import { FROM, kindYard, TO } from '../helpers/kind-count-world.js';
import { LOSS } from '../helpers/lost-of-several-steps.js';
import {
  entity,
  field,
  N,
  when,
  withProofWorld,
  type Json,
} from '../helpers/proof-world.js';
import {
  KIND,
  ORDER,
  PUMP,
  SLOT,
  UNIT,
  severalUnits,
} from '../helpers/several-units.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const verb = (name: string) => `${UNIT}_pump_kind_${name}`;
/** The same company, but every company uses the same kinds. */
const SHARED_KINDS = LOST_AND_MOVED.map((step) =>
  step.name === 'Kinds'
    ? {
        name: step.name,
        draft: () => ({
          kind: 'addRecordType',
          label: 'Kinds',
          companyOwnership: 'tenantShared',
          fields: [{ label: 'Name', type: 'text', required: true }],
        }),
      }
    : step,
);

test(
  'BATCH-277: a kind two companies share, on the list of one of them',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('batch-277-kind-company', SHARED_KINDS, async (w) => {
      await w.clock('2027-06-10T07:00');
      const s = await severalUnits(w, '3');
      const northId = await w.create('legal_entity', {
        name: 'North',
        code: 'NORTH',
        is_default: false,
        status: `${N}option.legal_entity_status_active`,
      });
      const south = w.world;
      const north = worldOver(
        w.app.runtime,
        south.databaseName,
        '',
        undefined,
        northId,
      );
      const kind = randomUUID();
      await w.press(`${KIND}_create`, {
        recordId: kind,
        values: { [field(`${KIND}_name`)]: 'Small' },
      });
      const yard = await w.create('location', {
        code: 'NYARD',
        name: 'North yard',
        type: `${N}option.warehouse`,
      });
      // FIXTURE: a release sets the rules of posting stock for its own first
      // company; the second takes the same ones.
      const rules = await w.pool.connect();
      try {
        await rules.query('SET session_replication_role=replica');
        const { rowCount } = await rules.query(
          `INSERT INTO platform.inventory_posting_configurations
           SELECT (jsonb_populate_record(c, jsonb_build_object('legal_entity_id',$1::text))).*
             FROM platform.inventory_posting_configurations c WHERE c.legal_entity_id=$2`,
          [northId, COMPANY],
        );
        assert.equal(rowCount, 1);
      } finally {
        await rules.query('RESET session_replication_role');
        rules.release();
      }
      await openingStock(north, s.item, yard, '1');
      const fourth = (
        await north.create(
          PUMP,
          { name: 'P-4' },
          { stock_item: s.item, kept_at: yard, out_at: s.out },
        )
      ).recordId;
      for (const pump of [...s.pumps, fourth])
        await w.press(verb('add'), {
          recordId: kind,
          expectedRevision: 1,
          arguments: { resourceId: pump, reason: 'Our count', asNow: true },
        });
      /** An agreed line of this company, and what it asks for by kind. */
      const lineOf = async (of: AgentWorld, customer: string) => {
        const order = (
          await of.create(
            ORDER,
            { name: customer, currency: 'CAD' },
            { customer: await w.party(customer) },
          )
        ).recordId;
        const line = (
          await of.create(
            UNIT,
            {
              line_number: '1',
              what: 'Unit 1',
              starts_at: when(FROM),
              ends_at: when(TO),
            },
            { parent: order },
          )
        ).recordId;
        const press = async (operation: string, args?: Json) =>
          outcome(
            of.invoke(operation, {
              recordId: line,
              expectedRevision: (await of.read(UNIT, line)).revision,
              ...(args && { arguments: args }),
            } as never),
          );
        assert.equal(await press(`${UNIT}_action_agree`), 'succeeded');
        const booked = async () => {
          const { rows } = await w.pool.query<{ id: string; revision: number }>(
            `SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (owner_key)
              WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state IN ('hold','confirmed')`,
            [line, BY_KIND],
          );
          return {
            bookingId: rows[0]!.id,
            bookingRevision: Number(rows[0]!.revision),
          };
        };
        return {
          hold: (quantity: string) =>
            press(verb('hold'), {
              resourceId: kind,
              quantity,
              interval: { kind: 'time', start: FROM, end: TO },
            }),
          confirm: async () => press(verb('confirm'), await booked()),
          cancel: async () =>
            press(verb('cancel'), { ...(await booked()), reason: null }),
        };
      };

      const { runtime } = w.app;
      const { tenantId, environmentId } = runtime.identity;
      const scope = { tenantId, environmentId };
      await openDailyStock(w.pool, scope, ['pickList']);
      await managerIsOwner({ app: w.app } as never, w.pool, scope);
      const { dailyStock } = runtime;
      const as = <T>(work: (view: never) => Promise<T>) =>
        runtime.entry.run(manager, (view) => work(view as never));
      for (const said of [
        await as((view) =>
          dailyStock.setPart(view, {
            company: COMPANY,
            part: 'pickList',
            itemId: null,
            on: true,
          }),
        ),
        await as((view) =>
          dailyStock.sheet.setSource(
            view,
            COMPANY,
            {
              entityId: entity(ORDER),
              stages: [`${N}state.${ORDER}_agreed`],
              dayField: null,
              unitPlaces: {},
            },
            true,
          ),
        ),
      ])
        assert.equal(said, null);
      const sale = await s.order(await w.party('Sale'));
      await w.create(
        LOSS,
        {
          line_number: '1',
          what: 'One pump',
          quantity: '1',
          unit: 'EA',
          charge: '10',
        },
        { parent: sale.id, product: s.item, location: s.depot },
      );
      await sale.move('agree');
      const goods = async () => {
        const read = await as((view) =>
          dailyStock.sheet.sheet(view, COMPANY, {
            from: FROM.slice(0, 10),
            to: FROM.slice(0, 10),
            undated: true,
            place: null,
          }),
        );
        assert.ok(!('withheld' in read), JSON.stringify(read));
        return (read as PickSheetView).groups.flatMap((group) =>
          group.items.map((item) => [item.what, item.needed, item.there]),
        );
      };
      /** One piece of South's stock leaves its depot. */
      let refusedFor: string | undefined;
      const goes = () =>
        outcome(
          (async () => {
            const recordId = randomUUID();
            const stamp = new Date().toISOString();
            await south.create(
              'inventory_transaction',
              {
                actor_id: 'batch-277',
                recorded_at: stamp,
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${N}option.inventory_transaction_state_draft`,
                effective_at: stamp,
                reason_code: 'MOVE',
                reason_narrative: 'Lent out',
                type: `${N}option.inventory_transaction_type_transfer`,
              },
              {},
              recordId,
            );
            await south.create(
              'inventory_transaction_line',
              {
                from_location_id: s.depot,
                to_location_id: s.out,
                item_id: s.item,
                line_number: '1',
                quantity: '1',
                unit_id: 'EA',
              },
              { transaction: recordId },
            );
            return south
              .invoke('inventory_transaction_post', {
                recordId,
                expectedRevision: await w.revision(
                  'inventory_transaction',
                  recordId,
                ),
              } as never)
              .catch((error: { details?: { asked?: string } }) => {
                refusedFor = error.details?.asked;
                throw error;
              });
          })(),
        );
      const [plain] = (await goods()) as [string[]];

      await t.test(
        'North asks: South reads nothing, and its goods go',
        async () => {
          const birk = await lineOf(north, 'Birk');
          assert.equal(await birk.hold('1'), 'succeeded');
          assert.equal(await birk.confirm(), 'succeeded');
          assert.deepEqual(await goods(), [plain]);
          assert.doesNotMatch(plain[0]!, /asked for by kind/u);
          assert.equal(await goes(), 'succeeded');
          assert.equal(await s.pieces(), '2/1');
        },
      );

      await t.test(
        'South asks itself: it is said, and the goods stay',
        async () => {
          const alder = await lineOf(south, 'Alder');
          assert.equal(await alder.hold('2'), 'succeeded');
          assert.equal(await alder.confirm(), 'succeeded');
          assert.deepEqual(await goods(), [
            [
              `${plain[0]!}, some are asked for by kind, so Take may be refused`,
              '1',
              '2',
            ],
          ]);
          assert.match(
            await goes(),
            /asks for things of this kind without saying which ones/u,
          );
          // Two of its own, and not the one that North asks for as well.
          assert.equal(refusedFor, '2');
          assert.equal(await s.pieces(), '2/1');
          assert.equal(await alder.cancel(), 'succeeded');
          assert.equal((await goods())[0]![0], plain[0]);
        },
      );
    }),
);

test(
  'BATCH-277: machines of a lot that is past its day',
  { timeout: 900_000 },
  () =>
    withProofWorld('batch-277-kind-lot', KIND_STEPS('stop'), async (w) => {
      await w.clock('2027-06-01T09:00');
      const y = await kindYard(w, '', { numbered: 'lot', stocked: '3' });
      const { tenantId, environmentId } = w.app.runtime.identity;
      const scope = { tenantId, environmentId };
      await openDailyStock(w.pool, scope, ['lotExpiry']);
      const owner = await managerIsOwner(
        { app: w.app } as never,
        w.pool,
        scope,
      );
      // As the owner's own pages write it: followed, ended, never let out.
      const row = [tenantId, environmentId, COMPANY, y.item, owner];
      await w.pool.query(
        `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
         VALUES ($1,$2,$3,'lotExpiry',$4,true,$5)`,
        row,
      );
      await w.pool.query(
        `INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
         VALUES ($1,$2,$3,$4,$5,'L-7','2020-01-31')`,
        row,
      );
      await w.pool.query(
        `INSERT INTO platform.stock_lot_rules(tenant_id,environment_id,company_id,refuse_expired,soon_days,principal_id)
         VALUES ($1,$2,$3,true,30,$4)`,
        [tenantId, environmentId, COMPANY, owner],
      );
      // The day is about goods that are used up. A machine goes out and comes
      // home, so all three are free, and all three can be handed over.
      assert.equal(await y.free(), 3);
      const alder = await y.lineOf('Alder');
      const birk = await y.lineOf('Birk');
      const cedar = await y.lineOf('Cedar');
      assert.equal(await alder.asks.hold('1'), 'succeeded');
      assert.equal(await alder.asks.confirm(), 'succeeded');
      assert.equal(await alder.asks.choose(y.pumps[0]!), 'succeeded');
      for (const [one, pump] of [
        [birk, y.pumps[1]!],
        [cedar, y.pumps[2]!],
      ] as const) {
        await one.unit.hold(pump);
        await one.unit.confirm();
      }
      assert.equal(await y.free(), 0);
      await w.clock(FROM);
      for (const one of [alder, birk, cedar]) {
        await y.handOver(one.unit.line, 'start');
        assert.equal((await y.live(one.unit.line, SLOT))?.state, 'inUse');
      }
      assert.equal(await y.pieces(), '0/3');
    }),
);
