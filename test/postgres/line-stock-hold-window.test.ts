// postgres-suite: postgres-271 (estimate 381 s)
/**
 * CUSTOM-RESERVATION-SOURCE-1 review fixes on PostgreSQL, each scenario on a
 * stocked item of its own:
 *
 *  - a hold is relieved only when the stock is actually taken (posted), in
 *    the slip's own posting transaction, never when a slip is prepared:
 *    while a slip waits, no second record can hold that stock (review
 *    scenario A), and a discarded or stale slip leaves the hold in place,
 *    with a visible message (scenario B); a partial slip keeps the rest held;
 *  - two records holding the last units at once: exactly one holds, and a
 *    hold racing a first-party reservation serializes the same way;
 *  - a second release move releases nothing and writes nothing;
 *  - a release never touches another company's hold of a same-ID record;
 *  - every release is a transition row; the first-party Reserve and Release
 *    routes refuse a hold row; a record's place cannot change under a hold.
 *
 * A kit order (lines with a per-slip batch) is a test case only (rule 17).
 * Claims with an expected-red control: test/evidence/CUSTOM-RESERVATION-
 * SOURCE-1.expected-red.json.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { COMPANY } from '../agent/agent-world.js';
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
const POSTED = `${NS}:entity.posted_stock_balance`;
const rf = (name: string) => `${NS}:field.reservation_${name}`;
const option = (state: string) => `${NS}:option.reservation_state_${state}`;
const KIT_SLIP = ent('kit_order_lines_stock_slip');
const KIT_ISSUE = op('kit_order_lines_stock_slip_take');
const KIT_TAKE = 'custom_kit_order_lines_stock_draft_take';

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

/** A kit order: held at Confirm; each slip takes at most the line's batch. */
const kitOrder = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Kit order',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: ent('kit_order'),
      label: 'Lines',
      fields: [
        { label: 'Description', type: 'text' },
        { label: 'Qty', type: 'decimal', scale: 2 },
        { label: 'Batch', type: 'decimal', scale: 2, required: true },
      ],
    },
    {
      kind: 'addLink',
      entity: ent('kit_order_lines'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    {
      kind: 'addLink',
      entity: ent('kit_order_lines'),
      label: 'Ship from',
      target: `${NS}:entity.location`,
    },
    {
      kind: 'declareLifecycle',
      entity: ent('kit_order'),
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Confirmed', role: 'inProgress' },
        { label: 'Closed', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      transitions: [
        { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
        { label: 'Close', from: 'Confirmed', to: 'Closed' },
        { label: 'Back to draft', from: 'Confirmed', to: 'Draft' },
        { label: 'Cancel', from: 'Draft', to: 'Cancelled' },
        // APPROVAL-COMPOSES-1: out of a released step back into a holding
        // step; it holds again because the owner declares it (rule A).
        { label: 'Reopen', from: 'Cancelled', to: 'Confirmed' },
      ],
    },
  ],
};
const kitOrderStock = {
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent('kit_order'),
  lines: rel('kit_order_lines_parent'),
  noun: 'kits',
  item: rel('kit_order_lines_item'),
  quantity: fld('kit_order_lines_qty'),
  limitPerSlip: fld('kit_order_lines_batch'),
  location: { on: 'line', link: rel('kit_order_lines_ship_from') },
  take: { when: 'button' },
  costing: 'quantityOnly',
  // APPROVAL-COMPOSES-1 review round 4 (rule A): every move that holds and
  // releases is declared; Close ends the record and must release.
  hold: {
    on: [op('kit_order_action_confirm'), op('kit_order_action_reopen')],
    releaseOn: [
      op('kit_order_action_close'),
      op('kit_order_action_back_to_draft'),
      op('kit_order_action_cancel'),
    ],
  },
};

test(
  'CUSTOM-RESERVATION-SOURCE-1 review fixes: holds last until stock is taken, serialize, release once, in their company',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-hold-window',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'line-stock-hold-window',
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
          await w.ship(kitOrder);
          await w.ship(kitOrderStock);
          await w.reloadPlan();

          /** Every hold row of one record (any company), from storage. */
          const holds = async (recordId: string) =>
            (
              await pool.query<{
                id: string;
                company: string;
                state: string;
                quantity: string;
                reason: string | null;
                revision: number;
                remaining: string | null;
              }>(
                `SELECT r.record_id::text AS id, r.legal_entity_id::text AS company,
                        r.${w.column(RESERVATION, rf('state'))} AS state,
                        trim_scale(r.${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        r.${w.column(RESERVATION, rf('reason'))} AS reason,
                        r.revision,
                        (SELECT trim_scale(b.${w.column(BALANCE, `${NS}:field.reservation_balance_remaining_quantity`)})::text
                           FROM ${w.table(BALANCE)} b
                          WHERE b.${w.relation(`${NS}:relation.reservation_balance_reservation`)} = r.record_id) AS remaining
                   FROM ${w.table(RESERVATION)} r
                  WHERE r.${w.column(RESERVATION, rf('held_for_record'))} = $1
                  ORDER BY r.${w.column(RESERVATION, rf('number'))}`,
                [recordId],
              )
            ).rows;
          const live = async (recordId: string) =>
            (await holds(recordId))
              .filter((h) => h.state === option('active'))
              .map((h) => h.quantity);
          /** The transition rows written for one reservation. */
          const transitions = async (reservationId: string) =>
            (
              await pool.query<{ from_state: string; to_state: string }>(
                `SELECT from_state, to_state FROM platform.record_creation_occurrences
                  WHERE record_id = $1 AND kind = 'transitioned'
                  ORDER BY occurrence_id`,
                [reservationId],
              )
            ).rows.map((r) => [r.from_state, r.to_state]);

          const kit = async (
            name: string,
            item: string,
            qty: string,
            batch = qty,
            company = COMPANY,
          ) => {
            const recordId = randomUUID();
            w.succeeded(
              await w.world.invoke('custom_kit_order_create', {
                recordId,
                legalEntityId: company,
                values: { [fld('kit_order_name')]: name },
                relations: {},
              }),
            );
            const lineId = randomUUID();
            w.succeeded(
              await w.world.invoke('custom_kit_order_lines_create', {
                recordId: lineId,
                legalEntityId: company,
                values: {
                  [fld('kit_order_lines_line_number')]: '1',
                  [fld('kit_order_lines_qty')]: qty,
                  [fld('kit_order_lines_batch')]: batch,
                },
                relations: {
                  [rel('kit_order_lines_parent')]: recordId,
                  [rel('kit_order_lines_item')]: item,
                  [rel('kit_order_lines_ship_from')]: w.van,
                },
              }),
            );
            return { recordId, lineId };
          };
          const kitMove = (recordId: string, local: string, revision: number) =>
            w.world.invoke(`custom_kit_order_action_${local}`, {
              recordId,
              expectedRevision: revision,
            });
          const repairMove = (
            recordId: string,
            local: string,
            revision: number,
          ) =>
            w.world.invoke(`custom_repair_order_action_${local}`, {
              recordId,
              expectedRevision: revision,
            });
          const kitSlips = async (recordId: string) =>
            (
              await pool.query<{ id: string; name: string }>(
                `SELECT record_id::text AS id,
                        ${w.column(KIT_SLIP, fld('kit_order_lines_stock_slip_name'))} AS name
                   FROM ${w.table(KIT_SLIP)}
                  WHERE ${w.relation(rel('kit_order_lines_stock_slip_kit_order'))} = $1
                  ORDER BY 2`,
                [recordId],
              )
            ).rows;

          /**
           * Hold every stock read behind one open transaction until `n`
           * sessions wait on a lock, then let them go together.
           */
          const together = async <T>(n: number, run: () => Promise<T>) => {
            const blocker = await pool.connect();
            try {
              await blocker.query('BEGIN');
              await blocker.query(
                `LOCK TABLE ${w.table(POSTED)} IN ACCESS EXCLUSIVE MODE`,
              );
              const running = run();
              for (let i = 0; ; i += 1) {
                const waiting = await pool.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock'`,
                );
                if (waiting.rows[0]!.n >= n) break;
                if (i > 400) throw new Error('the sessions never queued');
                await sleep(25);
              }
              await blocker.query('COMMIT');
              return await running;
            } catch (error) {
              await blocker.query('ROLLBACK').catch(() => undefined);
              throw error;
            } finally {
              blocker.release();
            }
          };

          await t.test(
            'a prepared slip keeps the hold: a second record cannot hold the same stock until the slip is posted',
            async () => {
              const item = await w.stockItem('HOLD-A', '10');
              const job = await w.order('JOB-A', [
                { description: 'Hose', qty: '10', item },
              ]);
              w.succeeded(await repairMove(job.recordId, 'parts_used', 1));
              w.succeeded(await w.take(job.recordId));
              // The slip waits: no second record can hold the same 10.
              const other = await kit('KIT-A', item, '10');
              assert.match(
                await rejected(kitMove(other.recordId, 'confirm', 1)),
                /LINE_STOCK_HOLD_REFUSED: Only 0 of HOLD-A is free at this location; line 1 needs 10\. Nothing was held\./u,
              );
              assert.deepEqual(await live(other.recordId), []);
              // The stock is still held for the job.
              assert.deepEqual(await live(job.recordId), ['10']);
              // The job's own slip posts: the kernel relieves its hold.
              const [slip] = await w.slips(job.recordId);
              w.succeeded(await w.post(await w.review(slip!.id)));
              assert.equal(await w.onHand(item), 0);
              const [taken, ...more] = await holds(job.recordId);
              assert.deepEqual(more, []);
              assert.deepEqual(
                [taken?.state, taken?.remaining, taken?.reason],
                [option('released'), '0', `Taken on ${slip!.name}`],
              );
              assert.deepEqual(await transitions(taken!.id), [
                [option('active'), option('released')],
              ]);
            },
          );

          await t.test(
            'a discarded or stale slip leaves the hold in place, and says so',
            async () => {
              const item = await w.stockItem('HOLD-B', '10');
              const job = await w.order('JOB-B', [
                { description: 'Hose', qty: '10', item },
              ]);
              w.succeeded(await repairMove(job.recordId, 'parts_used', 1));
              w.succeeded(await w.take(job.recordId));
              const [first] = await w.slips(job.recordId);
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: first!.id, expectedRevision: 2 },
                ),
              );
              assert.deepEqual(await live(job.recordId), ['10']);
              // A slip prepared on an earlier day is discarded by the next
              // Take, which says the stock stays held.
              w.succeeded(await w.take(job.recordId));
              const second = (await w.slips(job.recordId)).at(-1)!;
              await w.ageSlip(second.id, 2);
              const taken = (await w.take(job.recordId)) as {
                capabilityResult?: { holdNotice?: string };
              };
              assert.equal(
                taken.capabilityResult?.holdNotice,
                `${second.name} was discarded; the parts stay held for this record.`,
              );
              assert.deepEqual(await live(job.recordId), ['10']);
              const other = await kit('KIT-B', item, '1');
              assert.match(
                await rejected(kitMove(other.recordId, 'confirm', 1)),
                /Only 0 of HOLD-B is free/u,
              );
            },
          );

          await t.test(
            'a partial slip relieves only what it posts; the rest stays held on a new row',
            async () => {
              const item = await w.stockItem('HOLD-P', '10');
              const order = await kit('KIT-P', item, '5', '2');
              w.succeeded(await kitMove(order.recordId, 'confirm', 1));
              assert.deepEqual(await live(order.recordId), ['5']);
              w.succeeded(
                await w.world.invoke(KIT_TAKE, { recordId: order.recordId }),
              );
              const [slip] = await kitSlips(order.recordId);
              w.succeeded(
                await w.post(await w.review(slip!.id, KIT_ISSUE), KIT_ISSUE),
              );
              assert.equal(await w.onHand(item), 8);
              assert.deepEqual(await live(order.recordId), ['3']);
              const rows = await holds(order.recordId);
              assert.deepEqual(
                rows.map((h) => [h.state, h.quantity, h.remaining]),
                [
                  [option('released'), '5', '0'],
                  [option('active'), '3', '3'],
                ],
              );
              // 8 on hand, 3 held: 5 are free, not 6.
              const next = await kit('KIT-P2', item, '6');
              assert.match(
                await rejected(kitMove(next.recordId, 'confirm', 1)),
                /Only 5 of HOLD-P is free/u,
              );
            },
          );

          await t.test(
            'a release move racing a partial slip posting leaves no hold behind',
            async () => {
              const item = await w.stockItem('HOLD-R', '10');
              const order = await kit('KIT-R', item, '5', '2');
              w.succeeded(await kitMove(order.recordId, 'confirm', 1));
              w.succeeded(
                await w.world.invoke(KIT_TAKE, { recordId: order.recordId }),
              );
              const [slip] = await kitSlips(order.recordId);
              const reviewed = await w.review(slip!.id, KIT_ISSUE);
              // The posting reads freely but waits to write its movements,
              // after it planned the relief (holds and record locked); the
              // Close (it ends the record, so it releases) starts while it
              // waits. Then the posting commits first.
              const blocker = await pool.connect();
              let posting: Promise<unknown> | undefined;
              let closing: Promise<string> | undefined;
              let closed = false;
              /** Until `n` sessions wait on a lock, or `done()` says so. */
              const waiting = async (n: number, done = () => false) => {
                for (let i = 0; ; i += 1) {
                  const found = await pool.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'`,
                  );
                  if (found.rows[0]!.n >= n || done()) return;
                  if (i > 400) throw new Error('the sessions never queued');
                  await sleep(25);
                }
              };
              try {
                await blocker.query('BEGIN');
                await blocker.query(
                  `LOCK TABLE ${w.table(POSTED)} IN SHARE MODE`,
                );
                posting = w.post(reviewed, KIT_ISSUE);
                await waiting(1);
                closing = rejected(kitMove(order.recordId, 'close', 2));
                void closing.finally(() => {
                  closed = true;
                });
                // The Close queues behind the posting's record lock (or, if
                // nothing makes it wait, finishes first; the rows below say
                // which happened).
                await waiting(2, () => closed);
                await blocker.query('COMMIT');
              } catch (error) {
                await blocker.query('ROLLBACK').catch(() => undefined);
                throw error;
              } finally {
                blocker.release();
                // Nothing of this case outlives it.
                await Promise.allSettled([posting, closing]);
              }
              w.succeeded((await posting) as never);
              assert.match(await closing, /^succeeded/u);
              assert.equal(await w.onHand(item), 8);
              // The Close saw the 3 the posting held again, and released it.
              assert.deepEqual(await live(order.recordId), []);
              const rows = await holds(order.recordId);
              assert.deepEqual(
                rows.map((h) => [h.state, h.quantity, h.remaining]),
                [
                  [option('released'), '5', '0'],
                  [option('released'), '3', '0'],
                ],
              );
            },
          );

          await t.test(
            'ruling (a): a Reopen out of Cancelled holds again, and says plainly when the stock is short',
            async () => {
              const item = await w.stockItem('HOLD-O', '4');
              const order = await kit('KIT-O', item, '3');
              w.succeeded(await kitMove(order.recordId, 'cancel', 1));
              assert.deepEqual(await live(order.recordId), []);
              const other = await kit('KIT-O2', item, '3');
              w.succeeded(await kitMove(other.recordId, 'confirm', 1));
              assert.equal(
                await rejected(kitMove(order.recordId, 'reopen', 2)),
                // APPROVAL-COMPOSES-1 review round 4 (rule A): Reopen is a
                // declared hold move, refused in the same plain words as any.
                'LINE_STOCK_HOLD_REFUSED: Only 1 of HOLD-O is free at this location; line 1 needs 3. Nothing was held.',
              );
              assert.deepEqual(await live(order.recordId), []);
              w.succeeded(await kitMove(other.recordId, 'back_to_draft', 2));
              w.succeeded(await kitMove(order.recordId, 'reopen', 2));
              assert.deepEqual(await live(order.recordId), ['3']);
            },
          );

          await t.test(
            'two records holding the last units at once: exactly one holds',
            async () => {
              for (const round of [1, 2, 3]) {
                const item = await w.stockItem(`HOLD-C${String(round)}`, '4');
                const a = await kit(`KIT-C${String(round)}A`, item, '3');
                const b = await kit(`KIT-C${String(round)}B`, item, '3');
                const outcomes = await together(2, () =>
                  Promise.all([
                    rejected(kitMove(a.recordId, 'confirm', 1)),
                    rejected(kitMove(b.recordId, 'confirm', 1)),
                  ]),
                );
                assert.deepEqual(
                  outcomes
                    .map((o) =>
                      o.startsWith('succeeded')
                        ? 'held'
                        : o.replace(/^.*(Only 1 of)/u, '$1'),
                    )
                    .sort(),
                  [
                    `Only 1 of HOLD-C${String(round)} is free at this location; line 1 needs 3. Nothing was held.`,
                    'held',
                  ],
                  `round ${String(round)}`,
                );
                const held = [
                  ...(await live(a.recordId)),
                  ...(await live(b.recordId)),
                ];
                assert.deepEqual(held, ['3']);
              }
            },
          );

          await t.test(
            'a hold racing a first-party reservation of the last units: exactly one keeps them',
            async () => {
              const item = await w.stockItem('HOLD-D', '4');
              const customer = randomUUID();
              w.succeeded(
                await w.world.invoke('party_create', {
                  recordId: customer,
                  values: {
                    [`${NS}:field.party_name`]: 'Hold race customer',
                    [`${NS}:field.party_number`]: `P-${customer.slice(0, 8)}`,
                    [`${NS}:field.party_default_currency`]: `${NS}:option.party_default_currency_cad`,
                  },
                  relations: {},
                }),
              );
              // Reserve revalidates an active customer role on the party.
              w.succeeded(
                await w.world.invoke('party_role_create', {
                  recordId: randomUUID(),
                  values: {
                    [`${NS}:field.party_role_kind`]: `${NS}:option.customer`,
                    [`${NS}:field.party_role_status`]: `${NS}:option.active`,
                  },
                  relations: { [`${NS}:relation.party_role_party`]: customer },
                }),
              );
              const now = new Date().toISOString();
              const order = await w.world.create('sales_order', {
                currency: 'CAD',
                customer_party_id: customer,
                notes: 'Hold race',
                order_date: now,
                requested_date: now,
                ship_to_name: 'Dock',
                ship_to_street: '1 Way',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
              });
              const line = await w.world.create(
                'sales_order_line',
                {
                  item_id: item,
                  line_number: '1',
                  ordered_quantity: '3',
                  unit_id: w.baseUnit,
                  unit_price: '1',
                },
                { order: order.recordId },
              );
              w.succeeded(
                await w.world.invoke('sales_order_release', {
                  recordId: order.recordId,
                  expectedRevision: order.revision,
                }),
              );
              const reservation = await w.world.create(
                'reservation',
                {
                  item_id: item,
                  location_id: w.van,
                  number: `RSV-${randomUUID()}`,
                  quantity: '3',
                  reason: 'Race',
                  state: option('draft'),
                  unit_id: w.baseUnit,
                },
                { order_line: line.recordId },
              );
              const holder = await kit('KIT-D', item, '3');
              const [held, reserved] = await together(2, () =>
                Promise.all([
                  rejected(kitMove(holder.recordId, 'confirm', 1)),
                  rejected(
                    w.world.invoke('reservation_reserve', {
                      recordId: reservation.recordId,
                      expectedRevision: reservation.revision,
                    }),
                  ),
                ]),
              );
              // One keeps the units; the other is refused for want of stock.
              assert.ok(
                (held.startsWith('succeeded') &&
                  /FULFILLMENT_RESERVATION_SHORTAGE/u.test(reserved)) ||
                  (reserved.startsWith('succeeded') &&
                    /Only 1 of HOLD-D is free/u.test(held)),
                JSON.stringify([held, reserved]),
              );
              const kept = await pool.query<{ n: string }>(
                `SELECT coalesce(sum(r.${w.column(RESERVATION, rf('quantity'))}), 0)::int::text AS n
                   FROM ${w.table(RESERVATION)} r
                  WHERE r.${w.column(RESERVATION, rf('item_id'))} = $1
                    AND r.${w.column(RESERVATION, rf('state'))} = $2`,
                [item, option('active')],
              );
              assert.equal(kept.rows[0]!.n, '3');
            },
          );

          await t.test(
            'a second release move releases nothing and writes nothing',
            async () => {
              const item = await w.stockItem('HOLD-E', '5');
              const order = await kit('KIT-E', item, '2');
              w.succeeded(await kitMove(order.recordId, 'confirm', 1));
              w.succeeded(await kitMove(order.recordId, 'back_to_draft', 2));
              const [once] = await holds(order.recordId);
              assert.deepEqual(
                [once?.state, Number(once?.revision), once?.remaining],
                [option('released'), 2, '0'],
              );
              // Cancel ends the record and releases: nothing is left to free.
              w.succeeded(await kitMove(order.recordId, 'cancel', 3));
              assert.deepEqual(await holds(order.recordId), [once]);
              assert.deepEqual(await transitions(once!.id), [
                [option('active'), option('released')],
              ]);
            },
          );

          await t.test(
            "a release never touches another company's hold of a record with the same ID",
            async () => {
              const item = await w.stockItem('HOLD-F', '5');
              const mine = await kit('KIT-F', item, '2');
              w.succeeded(await kitMove(mine.recordId, 'confirm', 1));
              const other = randomUUID();
              w.succeeded(
                await w.world.invoke('legal_entity_create', {
                  recordId: other,
                  values: {
                    [`${NS}:field.legal_entity_code`]: 'HOLD-F2',
                    [`${NS}:field.legal_entity_name`]: 'Second company',
                    [`${NS}:field.legal_entity_is_default`]: false,
                    [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
                  },
                }),
              );
              // A hold in the second company for a record with the same ID
              // (record IDs are unique per company only), as its own hold
              // move would write it.
              const [own] = await holds(mine.recordId);
              const forged = randomUUID();
              await pool.query(
                `INSERT INTO ${w.table(RESERVATION)}
                   (tenant_id, environment_id, legal_entity_id, record_id, revision, archived_at,
                    ${w.column(RESERVATION, rf('number'))}, ${w.column(RESERVATION, rf('state'))},
                    ${w.column(RESERVATION, rf('item_id'))}, ${w.column(RESERVATION, rf('location_id'))},
                    ${w.column(RESERVATION, rf('quantity'))}, ${w.column(RESERVATION, rf('unit_id'))},
                    ${w.column(RESERVATION, rf('held_for_record'))}, ${w.column(RESERVATION, rf('held_for_line'))})
                 SELECT tenant_id, environment_id, $2, $3, 1, NULL, 'KIT-F other', $4,
                        $5, $6, 1, $7, $8, $9
                   FROM ${w.table(RESERVATION)} WHERE record_id = $1`,
                [
                  own!.id,
                  other,
                  forged,
                  option('active'),
                  item,
                  w.van,
                  w.baseUnit,
                  mine.recordId,
                  randomUUID(),
                ],
              );
              w.succeeded(await kitMove(mine.recordId, 'back_to_draft', 2));
              const after = await holds(mine.recordId);
              assert.deepEqual(
                after
                  .map((h) => [h.company, h.state, Number(h.revision)])
                  .sort(),
                [
                  [COMPANY, option('released'), 2],
                  [other, option('active'), 1],
                ].sort(),
              );
            },
          );

          await t.test(
            'the first-party Reserve and Release refuse a hold; the place cannot change under a hold',
            async () => {
              const item = await w.stockItem('HOLD-G', '5');
              const job = await w.order('JOB-G', [
                { description: 'Hose', qty: '2', item },
              ]);
              w.succeeded(await repairMove(job.recordId, 'parts_used', 1));
              const [hold] = await holds(job.recordId);
              const stored = await w.world.read('reservation', hold!.id);
              assert.match(
                await rejected(
                  w.world.invoke('reservation_release', {
                    recordId: hold!.id,
                    expectedRevision: stored.revision,
                  }),
                ),
                /A hold is released by its own record, not here/u,
              );
              assert.match(
                await rejected(
                  w.world.invoke('reservation_reserve', {
                    recordId: hold!.id,
                    expectedRevision: stored.revision,
                  }),
                ),
                /FULFILLMENT_RESERVATION_STATE_CONFLICT/u,
              );
              // A link is not a writable field: the record's place stays.
              const elsewhere = composedApplicationSeed('distributor').filter(
                (r) => r.operationId === `${NS}:operation.location_create`,
              )[1]!.recordId;
              assert.notEqual(elsewhere, w.van);
              // The real refusal: the generic update has no such field.
              assert.equal(
                await rejected(
                  w.world.invoke('custom_repair_order_update', {
                    recordId: job.recordId,
                    expectedRevision: 2,
                    patch: { [rel('repair_order_take_from')]: elsewhere },
                  }),
                ),
                'MODULE_FIELD_UNSUPPORTED: operation input contains a field outside its writable set',
              );
              assert.deepEqual(await live(job.recordId), ['2']);
              const place = await pool.query<{ place: string }>(
                `SELECT ${w.relation(rel('repair_order_take_from'))}::text AS place
                   FROM ${w.table(ent('repair_order'))} WHERE record_id = $1`,
                [job.recordId],
              );
              assert.equal(place.rows[0]?.place, w.van);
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
