// postgres-suite: postgres-207 (estimate 421 s)
/**
 * CUSTOM-RESERVATION-SOURCE-1 on PostgreSQL: two unrelated record types an
 * owner built in Customize -- a repair order whose lines need parts, and a
 * customer order whose lines ship goods -- each declared a hold through the
 * same "Lines take stock" change, at the step its owner chose. Both hold on
 * the supplied reservation rows, so each sees the other's hold, and the
 * posting kernel's live-reservation check refuses a slip that would eat a
 * hold, and relieves a record's own hold only when its slip is posted.
 * Industry names are test cases only (rule 17).
 *
 * Claims with an expected-red control (test/evidence/CUSTOM-RESERVATION-
 * SOURCE-1.expected-red.json): more than is free is never held; a
 * cancellation releases the hold; a release frees only its own record's
 * hold, once; another company's stock is never held.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { stockCount } from '../helpers/change-count.js';
import { ent, fld, rel } from '../helpers/line-stock-fixture.js';
import { prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const op = (local: string) => `${NS}:operation.custom_${local}`;
const RESERVATION = `${NS}:entity.reservation`;
const BALANCE = `${NS}:entity.reservation_balance`;
const rf = (name: string) => `${NS}:field.reservation_${name}`;

const refusal = (result: unknown) => {
  const r = result as {
    outcome?: string;
    error?: { code?: string; message?: string };
    code?: string;
    message?: string;
  };
  return `${r.error?.code ?? r.code ?? r.outcome}: ${r.error?.message ?? r.message ?? ''}`;
};
const rejected = async (promise: Promise<unknown>) => {
  try {
    return refusal(await promise);
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

/** A customer order an owner builds: held at Confirm, never at Quote. */
const customerOrder = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Customer order',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: ent('customer_order'),
      label: 'Lines',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: ent('customer_order_lines'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    {
      kind: 'addLink',
      entity: ent('customer_order_lines'),
      label: 'Ship from',
      target: `${NS}:entity.location`,
    },
    {
      kind: 'declareLifecycle',
      entity: ent('customer_order'),
      initial: 'Quote',
      states: [
        { label: 'Quote' },
        { label: 'Confirmed', role: 'inProgress' },
        { label: 'Shipped', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      transitions: [
        { label: 'Confirm', from: 'Quote', to: 'Confirmed' },
        { label: 'Ship', from: 'Confirmed', to: 'Shipped' },
        { label: 'Back to quote', from: 'Confirmed', to: 'Quote' },
        { label: 'Cancel', from: 'Confirmed', to: 'Cancelled' },
      ],
    },
  ],
};
const customerOrderStock = {
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent('customer_order'),
  lines: rel('customer_order_lines_parent'),
  noun: 'goods',
  item: rel('customer_order_lines_item'),
  quantity: fld('customer_order_lines_qty'),
  location: { on: 'line', link: rel('customer_order_lines_ship_from') },
  take: { when: 'button' },
  costing: 'quantityOnly',
  hold: {
    on: [op('customer_order_action_confirm')],
    // APPROVAL-COMPOSES-1 review round 4 (rule A): Ship ends the order and
    // must release; the move back to the quote releases because it is named.
    releaseOn: [
      op('customer_order_action_cancel'),
      op('customer_order_action_ship'),
      op('customer_order_action_back_to_quote'),
    ],
  },
};

test(
  'CUSTOM-RESERVATION-SOURCE-1: two owner-built documents hold stock on the shared reservation rows at the step each owner chose',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-hold',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'line-stock-hold',
          {
            // APPROVAL-COMPOSES-1 review round 4 (rule A): every release
            // is declared, the move back to the start included.
            hold: {
              on: [op('repair_order_action_parts_used')],
              releaseOn: [
                op('repair_order_action_cancel'),
                op('repair_order_action_invoice'),
                op('repair_order_action_reopen'),
              ],
            },
          },
        );
        try {
          await w.ship(customerOrder);
          await w.ship(customerOrderStock);

          /** Every hold row of one record, from storage. */
          const holds = async (recordId: string) =>
            (
              await pool.query<{
                id: string;
                company: string;
                state: string;
                item: string;
                location: string;
                quantity: string;
                unit: string;
                line: string;
                order_line: string | null;
                revision: number;
                remaining: string | null;
              }>(
                `SELECT r.record_id::text AS id, r.legal_entity_id::text AS company,
                        r.${w.column(RESERVATION, rf('state'))} AS state,
                        r.${w.column(RESERVATION, rf('item_id'))} AS item,
                        r.${w.column(RESERVATION, rf('location_id'))} AS location,
                        trim_scale(r.${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        r.${w.column(RESERVATION, rf('unit_id'))} AS unit,
                        r.${w.column(RESERVATION, rf('held_for_line'))} AS line,
                        r.${w.relation(`${NS}:relation.reservation_order_line`)}::text AS order_line,
                        r.revision,
                        (SELECT trim_scale(b.${w.column(BALANCE, `${NS}:field.reservation_balance_remaining_quantity`)})::text
                           FROM ${w.table(BALANCE)} b
                          WHERE b.${w.relation(`${NS}:relation.reservation_balance_reservation`)} = r.record_id) AS remaining
                   FROM ${w.table(RESERVATION)} r
                  WHERE r.${w.column(RESERVATION, rf('held_for_record'))} = $1
                  ORDER BY r.${w.column(RESERVATION, rf('number'))}, r.revision`,
                [recordId],
              )
            ).rows;
          const option = (state: string) =>
            `${NS}:option.reservation_state_${state}`;
          const live = async (recordId: string) =>
            (await holds(recordId)).filter((h) => h.state === option('active'));

          const repairMove = (
            recordId: string,
            local: string,
            revision: number,
          ) =>
            w.world.invoke(`custom_repair_order_action_${local}`, {
              recordId,
              expectedRevision: revision,
            });
          const orderMove = (
            recordId: string,
            local: string,
            revision: number,
          ) =>
            w.world.invoke(`custom_customer_order_action_${local}`, {
              recordId,
              expectedRevision: revision,
            });
          const customer = async (
            name: string,
            qty: string,
            company: string = COMPANY,
            ids?: { recordId: string; lineId: string },
          ) => {
            const recordId = ids?.recordId ?? randomUUID();
            w.succeeded(
              await w.world.invoke('custom_customer_order_create', {
                recordId,
                legalEntityId: company,
                values: { [fld('customer_order_name')]: name },
                relations: {},
              }),
            );
            const lineId = ids?.lineId ?? randomUUID();
            w.succeeded(
              await w.world.invoke('custom_customer_order_lines_create', {
                recordId: lineId,
                legalEntityId: company,
                values: {
                  [fld('customer_order_lines_line_number')]: '1',
                  [fld('customer_order_lines_qty')]: qty,
                },
                relations: {
                  [rel('customer_order_lines_parent')]: recordId,
                  [rel('customer_order_lines_item')]: w.item,
                  [rel('customer_order_lines_ship_from')]: w.van,
                },
              }),
            );
            return { recordId, lineId };
          };

          // 10 on hand at the van (the world's opening balance).
          assert.equal(await w.onHand(), 10);
          const job = await w.order('JOB-1', [
            { description: 'Hose', qty: '6', item: w.item },
            { description: 'Labour', qty: '1.5', item: w.labour },
            { description: 'Shop supplies', qty: '1' },
          ]);
          // Both the record and its first line have namesakes with the
          // same item and place. Only the job goes through a holding move.
          await customer('CO-TWIN', '6', COMPANY, {
            recordId: job.recordId,
            lineId: job.lineIds[0]!,
          });
          const scope = {
            tenant: w.app.runtime.identity.tenantId,
            environment: w.app.runtime.identity.environmentId,
            company: COMPANY,
          };
          const reserved = (local: string) =>
            stockCount(
              pool,
              {
                ...scope,
                entity: ent(local),
                line: ent(local + '_lines'),
                take: op(local + '_lines_stock_draft_take'),
              },
              'reserved',
            );
          const jobs = await reserved('repair_order');
          const orders = await reserved('customer_order');
          const beforeMove = await jobs();

          await t.test(
            'the job holds its stocked line at the chosen step, never before, on the supplied reservation row',
            async () => {
              assert.deepEqual(await holds(job.recordId), []);
              w.succeeded(await repairMove(job.recordId, 'parts_used', 1));
              const [hold, ...more] = await holds(job.recordId);
              assert.deepEqual(more, []);
              assert.deepEqual(
                {
                  company: hold?.company,
                  state: hold?.state,
                  item: hold?.item,
                  location: hold?.location,
                  quantity: hold?.quantity,
                  unit: hold?.unit,
                  line: hold?.line,
                  orderLine: hold?.order_line,
                  remaining: hold?.remaining,
                },
                {
                  company: COMPANY,
                  state: option('active'),
                  item: w.item,
                  location: w.van,
                  quantity: '6',
                  unit: w.baseUnit,
                  line: job.lineIds[0],
                  orderLine: null,
                  remaining: '6',
                },
              );
              // The supplied reservation read shows the same row.
              const read = await w.world.read('reservation', hold!.id);
              assert.equal(Number(read.values[rf('quantity')]), 6);
            },
          );

          await t.test(
            'a live hold needs its own typed move, line and balance',
            async () => {
              assert.equal(
                beforeMove,
                0n,
                'an order with no hold already counted',
              );
              assert.equal(await jobs(), 1n, 'a live hold was missed');
              assert.equal(
                await orders(),
                0n,
                'a different record type inherited the hold',
              );
              const [placed] = await live(job.recordId);
              assert.ok(placed);
              const other = await w.order('JOB-2', [
                { description: 'Hose', qty: '6', item: w.item },
              ]);
              // The second record has the same parts, place and quantity.
              // Neither its line nor the pair may replace what held these.
              const after = async (sql: string, values: string[] = []) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  const changed = await client.query(sql, [
                    scope.tenant,
                    scope.environment,
                    scope.company,
                    placed.id,
                    ...values,
                  ]);
                  assert.equal(changed.rowCount, 1);
                  return await jobs({}, client);
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              const holder = w.column(RESERVATION, rf('held_for_record'));
              const line = w.column(RESERVATION, rf('held_for_line'));
              const key =
                '(tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)';
              assert.equal(
                await after(
                  `UPDATE ${w.table(RESERVATION)} SET ${holder}=$5,${line}=$6 WHERE ${key}`,
                  [other.recordId, other.lineIds[0]!],
                ),
                null,
                'a different holder replaced the original move',
              );
              assert.equal(
                await after(
                  `UPDATE ${w.table(RESERVATION)} SET ${line}=$5 WHERE ${key}`,
                  [other.lineIds[0]!],
                ),
                null,
                'a line from another record supplied a count',
              );
              const remaining = w.column(
                BALANCE,
                rf('balance_remaining_quantity'),
              );
              const reservation = w.relation(
                NS + ':relation.reservation_balance_reservation',
              );
              assert.equal(
                await after(
                  `UPDATE ${w.table(BALANCE)} SET ${remaining}=3
                   WHERE (tenant_id,environment_id,legal_entity_id,${reservation})=($1,$2,$3,$4)`,
                ),
                null,
                'a hold with a different remaining quantity supplied a count',
              );
              assert.equal(await jobs(), 1n);
            },
          );
          const big = await customer('CO-1', '5');
          await t.test(
            'a customer order is not held at Quote, and cannot hold more than is free after the job',
            async () => {
              assert.deepEqual(await holds(big.recordId), []);
              assert.match(
                await rejected(orderMove(big.recordId, 'confirm', 1)),
                /LINE_STOCK_HOLD_REFUSED: Only 4 of .+ is free at this location; line 1 needs 5\. Nothing was held\./u,
              );
              assert.deepEqual(await holds(big.recordId), []);
              const stored = await w.world.read(
                'custom_customer_order',
                big.recordId,
              );
              assert.equal(stored.revision, 1);
            },
          );

          const fits = await customer('CO-2', '4');
          await t.test(
            'the order that fits holds the rest; the kernel then refuses a slip that would eat a hold',
            async () => {
              w.succeeded(await orderMove(fits.recordId, 'confirm', 1));
              assert.deepEqual(
                (await live(fits.recordId)).map((h) => h.quantity),
                ['4'],
              );
              // A job taken by the button without a hold: its slip would
              // leave 9 on hand under 10 held.
              const loose = await w.order('JOB-LOOSE', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              w.succeeded(await w.take(loose.recordId));
              const [slip] = await w.slips(loose.recordId);
              assert.match(
                await rejected(
                  w.review(slip!.id).then((reviewed) => w.post(reviewed)),
                ),
                /FULFILLMENT_RESERVATION_SHORTAGE/u,
              );
              assert.equal(await w.onHand(), 10);
            },
          );

          await t.test(
            'cancelling the order releases its hold once, and only its own',
            async () => {
              const before = await holds(job.recordId);
              w.succeeded(await orderMove(fits.recordId, 'cancel', 2));
              const [released, ...more] = await holds(fits.recordId);
              assert.deepEqual(more, []);
              assert.equal(released?.state, option('released'));
              assert.equal(released?.remaining, '0');
              assert.equal(Number(released?.revision), 2);
              // The job's hold is untouched.
              assert.deepEqual(await holds(job.recordId), before);
              // Now 4 are free again: CO-1 still cannot take 5, a new 4 can.
              assert.match(
                await rejected(orderMove(big.recordId, 'confirm', 1)),
                /Only 4 of .+ is free/u,
              );
            },
          );

          await t.test(
            'lines cannot change while held; reopening releases, the step again holds the same quantity, not twice',
            async () => {
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_update', {
                    recordId: job.lineIds[0]!,
                    expectedRevision: 1,
                    patch: { [fld('repair_order_lines_qty')]: '7' },
                  }),
                ),
                /LINE_STOCK_HOLD_REFUSED: Parts are held for this record\. Release the hold before changing the lines\./u,
              );
              w.succeeded(await repairMove(job.recordId, 'reopen', 2));
              assert.deepEqual(await live(job.recordId), []);
              w.succeeded(await repairMove(job.recordId, 'parts_used', 3));
              assert.deepEqual(
                (await live(job.recordId)).map((h) => h.quantity),
                ['6'],
              );
            },
          );

          await t.test(
            'the slip takes what the hold kept, and the kernel confirms it',
            async () => {
              w.succeeded(await w.take(job.recordId));
              // Preparing relieves nothing: the waiting slip's stock stays held.
              assert.deepEqual(
                (await live(job.recordId)).map((h) => h.quantity),
                ['6'],
              );
              const slip = (await w.slips(job.recordId)).at(-1)!;
              w.succeeded(await w.post(await w.review(slip.id)));
              assert.deepEqual(await live(job.recordId), []);
              assert.equal(await w.onHand(), 4);
              assert.equal(
                await jobs(),
                0n,
                'a released hold still counted after the take',
              );
            },
          );

          await t.test(
            "another company's order cannot hold this company's stock at the same place",
            async () => {
              const other = randomUUID();
              w.succeeded(
                await w.world.invoke('legal_entity_create', {
                  recordId: other,
                  values: {
                    [`${NS}:field.legal_entity_code`]: 'HOLD-B',
                    [`${NS}:field.legal_entity_name`]: 'Second company',
                    [`${NS}:field.legal_entity_is_default`]: false,
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                  },
                }),
              );
              const inB = await customer('CO-B', '1', other);
              assert.match(
                await rejected(orderMove(inB.recordId, 'confirm', 1)),
                /LINE_STOCK_HOLD_REFUSED: Only 0 of .+ is free at this location; line 1 needs 1\./u,
              );
              assert.deepEqual(await holds(inB.recordId), []);
              // This company's 4 are still free for its own order.
              const mine = await customer('CO-3', '4');
              w.succeeded(await orderMove(mine.recordId, 'confirm', 1));
              assert.deepEqual(
                (await live(mine.recordId)).map((h) => [h.company, h.quantity]),
                [[COMPANY, '4']],
              );
              assert.equal(
                await orders({ company: other }),
                0n,
                'a different company inherited the hold',
              );
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
