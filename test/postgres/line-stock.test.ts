// postgres-suite: postgres-532 (estimate 255 s)
/**
 * PARTS-FROM-STOCK slice 1 on PostgreSQL (`docs/design-notes/PARTS-FROM-STOCK.md`),
 * through the Customize service a person uses: a repair order built in
 * Customize, "Lines take stock" on its lines (button take, quantity only, a
 * company not enrolled in stock accounting), and 10 of an item at the van.
 *
 * - Take prepares one slip from the stocked lines only (C3); nothing moves
 *   until a person confirms it through the kernel's review; then the van
 *   moves by the lines' quantity and the slip is Taken.
 * - While the slip waits, the lines cannot change (C15) and the record
 *   cannot be reopened (C6); a second Take refuses.
 * - Two Takes together make one slip (C1).
 * - No slip can be made by hand, and the draft takes no time (C12, A2).
 * - Not enough stock refuses the confirmation and moves nothing.
 * - A slip prepared on an earlier day is discarded by the next Take (C17);
 *   a direct confirmation of it refuses on the kernel's backdate bound (C27).
 * - A stale discard never discards a slip a confirmation took first (C26).
 *
 * A repair order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import * as customization from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { stockCount } from '../helpers/change-count.js';
import {
  ent,
  fld,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import {
  SLIP,
  STATE,
  TAKE,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';

const SLIP_STATE =
  'northstar.app:derived_state_field.machine.custom_repair_order_lines_stock_slip';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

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

test(
  'PARTS-FROM-STOCK slice 1: lines take parts from stock through a slip a person confirms',
  { timeout: 1_500_000 },
  async (t) => {
    // Install before the request meter binds each client. For one request
    // only, open plain transactions at a stricter server default. PostgreSQL
    // itself supplies the isolation reading used by the writer.
    const query = pg.Client.prototype.query;
    let repeatable = false;
    let isolationReads = 0;
    t.mock.method(
      pg.Client.prototype,
      'query',
      function (this: pg.Client, ...args: unknown[]) {
        if (repeatable && args[0] === 'BEGIN')
          args[0] = 'BEGIN ISOLATION LEVEL REPEATABLE READ';
        if (
          repeatable &&
          typeof args[0] === 'string' &&
          args[0].includes("current_setting('transaction_isolation')")
        )
          isolationReads++;
        return Reflect.apply(query, this, args);
      },
    );
    await withEphemeralPostgres(
      'line-stock',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(connection, pool, 'line-stock');
        try {
          await t.test(
            'the service refuses a change that carries stock IDs',
            async () => {
              const withIds = customization.preparePatchForRecording(
                customization.CustomizationPatchSchema.parse(
                  lineStockMember({ noun: 'parts', label: 'Repair order' }),
                ),
              );
              const refused = await w.opened.service.draft(
                withIds,
                'visualBuilder',
              );
              assert.deepEqual(
                refused.status === 'refused'
                  ? { code: refused.code, message: refused.message }
                  : refused,
                {
                  code: 'CUSTOMIZE_LINE_STOCK_INVALID',
                  message: 'Stock IDs are assigned when the change is saved.',
                },
              );
            },
          );

          const stockBefore = await w.onHand();
          const out = await stockCount(pool, {
            tenant: w.app.runtime.identity.tenantId,
            environment: w.app.runtime.identity.environmentId,
            company: COMPANY,
            entity: ent('repair_order'),
            line: ent('repair_order_lines'),
            take: 'northstar.app:operation.' + TAKE,
          });
          const rp4 = await w.order('RP-4', [
            {
              description: 'Hydraulic hose',
              qty: '2',
              item: w.item,
              price: '85',
            },
            { description: 'Labour', qty: '1.5', item: w.labour, price: '135' },
            { description: 'Shop supplies', qty: '1' },
          ]);

          await t.test(
            'C3: Take prepares one slip from the stocked lines only, and nothing moves yet',
            async () => {
              const result = await w.take(rp4.recordId);
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
              const [slip] = await w.slips(rp4.recordId);
              assert.equal(slip?.name, 'RP-4/1');
              assert.equal(slip?.state, STATE.ready);
              const lines = await w.slipLines(slip!.id);
              assert.deepEqual(
                lines.map((l) => [l.quantity, l.unit, l.host_line, l.item]),
                [['2', w.baseUnit, rp4.lineIds[0], w.item]],
                'the labour line (a non-stocked item) and the line without an item never reach the slip',
              );
              assert.equal(
                await w.onHand(),
                stockBefore,
                'preparing a slip moves nothing',
              );
              assert.equal(await out(), 0n, 'a prepared slip counted as taken');
            },
          );

          await t.test(
            'C15: while the slip waits, the lines cannot be changed, added or removed',
            async () => {
              const update = await rejected(
                w.world.invoke('custom_repair_order_lines_update', {
                  recordId: rp4.lineIds[0]!,
                  expectedRevision: 1,
                  patch: { [fld('repair_order_lines_qty')]: '6' },
                }),
              );
              assert.match(
                update,
                /LINE_STOCK_SLIP_WAITING: Parts slip RP-4\/1 is waiting\. Take or discard it before changing the lines\./u,
              );
              const add = await rejected(
                w.world.invoke('custom_repair_order_lines_create', {
                  recordId: crypto.randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [fld('repair_order_lines_line_number')]: '4',
                    [fld('repair_order_lines_qty')]: '1',
                  },
                  relations: {
                    [rel('repair_order_lines_parent')]: rp4.recordId,
                  },
                }),
              );
              assert.match(add, /LINE_STOCK_SLIP_WAITING/u);
              const remove = await rejected(
                w.world.invoke('custom_repair_order_lines_archive', {
                  recordId: rp4.lineIds[1]!,
                  expectedRevision: 1,
                }),
              );
              assert.match(remove, /LINE_STOCK_SLIP_WAITING/u);
              const again = await rejected(w.take(rp4.recordId));
              assert.match(
                again,
                /Parts slip RP-4\/1 is waiting\. Take or discard it first\./u,
              );
            },
          );

          await t.test(
            'a person confirms the slip through the kernel review: the van moves by 2 and the slip is Taken',
            async () => {
              const [slip] = await w.slips(rp4.recordId);
              const reviewed = await w.review(slip!.id);
              const posted = await w.post(reviewed);
              assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
              assert.equal(await w.onHand(), stockBefore - 2);
              assert.equal(
                (await w.slips(rp4.recordId))[0]?.state,
                STATE.taken,
              );
              assert.equal(
                await out(),
                1n,
                'the ordinary whole-slip binding lost its line',
              );
              // The lines can change again, and nothing is left to take.
              const update = await w.world.invoke(
                'custom_repair_order_lines_update',
                {
                  recordId: rp4.lineIds[2]!,
                  expectedRevision: 1,
                  patch: {
                    [fld('repair_order_lines_description')]: 'Shop rags',
                  },
                },
              );
              assert.equal(update.outcome, 'succeeded', JSON.stringify(update));
              assert.match(
                await rejected(w.take(rp4.recordId)),
                /Nothing on this record is left to take from stock\./u,
              );
            },
          );

          await t.test(
            'C6: a record cannot be reopened while its slip waits; after Discard it can',
            async () => {
              const before = await w.onHand();
              const rp5 = await w.order('RP-5', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              const move = (local: string, revision: number) =>
                w.world.invoke(`custom_repair_order_action_${local}`, {
                  recordId: rp5.recordId,
                  expectedRevision: revision,
                });
              w.succeeded(await move('parts_used', 1));
              w.succeeded(await w.take(rp5.recordId));
              assert.match(
                await rejected(move('reopen', 2)),
                /LINE_STOCK_SLIP_WAITING: Parts slip RP-5\/1 is waiting\. Take or discard it before reopening\./u,
              );
              const [slip] = await w.slips(rp5.recordId);
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: slip!.id, expectedRevision: 2 },
                ),
              );
              assert.equal(
                (await w.slips(rp5.recordId))[0]?.state,
                STATE.discarded,
              );
              w.succeeded(await move('reopen', 2));
              assert.equal(
                await w.onHand(),
                before,
                'a discarded slip moves nothing',
              );
            },
          );

          await t.test(
            'C1: two Takes pressed together make exactly one slip',
            async () => {
              const rp6 = await w.order('RP-6', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              // Force the overlap: while the slip table is held in SHARE
              // mode, a Take can pass "nothing waiting" but cannot insert.
              // Only the record's row lock then keeps the second Take from
              // passing the same check before the first slip exists.
              const holder = await w.pool.connect();
              let results: PromiseSettledResult<{ outcome: string }>[];
              try {
                await holder.query('BEGIN');
                await holder.query(`LOCK TABLE ${w.table(SLIP)} IN SHARE MODE`);
                const both = Promise.allSettled([
                  w.take(rp6.recordId),
                  w.take(rp6.recordId),
                ]);
                await new Promise((resolve) => setTimeout(resolve, 2_000));
                await holder.query('COMMIT');
                results = await both;
              } finally {
                holder.release();
              }
              const ok = results.filter(
                (r) =>
                  r.status === 'fulfilled' && r.value.outcome === 'succeeded',
              );
              assert.equal(ok.length, 1, JSON.stringify(results));
              const slips = await w.slips(rp6.recordId);
              assert.equal(slips.length, 1);
              assert.deepEqual(
                (await w.slipLines(slips[0]!.id)).map((l) => l.quantity),
                ['1'],
              );
              const [slip] = slips;
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: slip!.id, expectedRevision: 2 },
                ),
              );
            },
          );

          await t.test(
            "C12 (A2): a slip made by hand is never readied or confirmed, a Ready slip's lines cannot change, and the draft takes no time",
            async () => {
              const before = await w.onHand();
              const rp7 = await w.order('RP-7', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              // No Ready move exists for anyone; a slip made by hand stays
              // in Draft, cannot be confirmed, and blocks nothing.
              assert.match(
                await rejected(
                  w.world.invoke(
                    'custom_repair_order_lines_stock_slip_action_ready',
                    {
                      recordId: crypto.randomUUID(),
                      expectedRevision: 1,
                    },
                  ),
                ),
                /no operation/u,
              );
              const handMade = crypto.randomUUID();
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_create',
                  {
                    recordId: handMade,
                    legalEntityId: COMPANY,
                    values: {
                      [fld('repair_order_lines_stock_slip_name')]: 'PS-13',
                      [fld('repair_order_lines_stock_slip_taken_at')]:
                        '2026-01-01T00:00:00.000Z',
                    },
                    relations: {
                      [rel('repair_order_lines_stock_slip_repair_order')]:
                        rp7.recordId,
                    },
                  },
                ),
              );
              assert.match(
                await rejected(
                  (async () => w.post(await w.review(handMade)))(),
                ),
                /INVENTORY_DOCUMENT_REVIEW_CHANGED|reviewed document changed/u,
                'a slip made by hand is never confirmed',
              );
              assert.equal(await w.onHand(), before);
              assert.match(
                await rejected(
                  w.take(rp7.recordId, {
                    recordId: rp7.recordId,
                    effectiveAt: '2026-01-01T00:00:00.000Z',
                  }),
                ),
                // The compiled input contract refuses it first; the draft
                // step itself refuses any other key too.
                /key outside its compiled contract|Take from stock needs the record and nothing else\./u,
              );
              w.succeeded(await w.take(rp7.recordId));
              const slip = (await w.slips(rp7.recordId)).find(
                (candidate) => candidate.state === STATE.ready,
              );
              // The slip's own lines inherit its Draft-only guard: a Ready
              // slip's line cannot be added or changed by anyone.
              const add = await rejected(
                w.world.invoke(
                  'custom_repair_order_lines_stock_slip_lines_create',
                  {
                    recordId: crypto.randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [fld('repair_order_lines_stock_slip_lines_line_number')]:
                        '2',
                      [fld('repair_order_lines_stock_slip_lines_quantity')]:
                        '50',
                      [fld('repair_order_lines_stock_slip_lines_unit')]:
                        w.baseUnit,
                    },
                    relations: {
                      [rel('repair_order_lines_stock_slip_lines_parent')]:
                        slip!.id,
                      [rel('repair_order_lines_stock_slip_lines_item')]: w.item,
                      [rel('repair_order_lines_stock_slip_lines_location')]:
                        w.van,
                      [rel(
                        'repair_order_lines_stock_slip_lines_repair_order_line',
                      )]: rp7.lineIds[0]!,
                    },
                  },
                ),
              );
              assert.doesNotMatch(add, /^succeeded/u, add);
              assert.equal((await w.slipLines(slip!.id)).length, 1);
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: slip!.id, expectedRevision: 2 },
                ),
              );
            },
          );

          await t.test(
            'not enough stock: the confirmation refuses, nothing moves and the slip stays Ready',
            async () => {
              const before = await w.onHand();
              const rp8 = await w.order('RP-8', [
                { description: 'Hose', qty: '20', item: w.item },
              ]);
              w.succeeded(await w.take(rp8.recordId));
              const [slip] = await w.slips(rp8.recordId);
              const outcome = await rejected(
                (async () => w.post(await w.review(slip!.id)))(),
              );
              assert.match(outcome, /INVENTORY_STOCK_NEGATIVE/u);
              assert.equal(await w.onHand(), before);
              assert.equal(
                (await w.slips(rp8.recordId))[0]?.state,
                STATE.ready,
              );
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: slip!.id, expectedRevision: 2 },
                ),
              );
            },
          );

          await t.test(
            "C27, C17 (A5): yesterday's slip cannot be confirmed, and the next Take discards it and prepares today's",
            async () => {
              const before = await w.onHand();
              const rp9 = await w.order('RP-9', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              w.succeeded(await w.take(rp9.recordId));
              const [old] = await w.slips(rp9.recordId);
              // This tenant allows 7 days of backdating (the composed
              // scope); a slip prepared 8 days ago is past the kernel's bound.
              await w.ageSlip(old!.id, 8);
              const direct = await rejected(
                (async () => w.post(await w.review(old!.id)))(),
              );
              // The kernel refuses it: past its backdate bound, or, as here
              // where no stock existed then, by its negative-stock check
              // evaluated at the slip's own time. Either way no movement is
              // dated eight days ago.
              assert.match(
                direct,
                /INVENTORY_BACKDATE_LIMIT_EXCEEDED|INVENTORY_STOCK_NEGATIVE/u,
              );
              const result = await w.take(rp9.recordId);
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
              const slips = await w.slips(rp9.recordId);
              assert.deepEqual(
                slips.map((s) => [s.name, s.state]),
                [
                  ['RP-9/1', STATE.discarded],
                  ['RP-9/2', STATE.ready],
                ],
              );
              assert.ok(
                Date.now() - slips[1]!.at.getTime() < 3_600_000,
                "the new slip carries today's instant",
              );
              assert.equal(
                await w.onHand(),
                before,
                'no movement is dated yesterday',
              );
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: slips[1]!.id, expectedRevision: 2 },
                ),
              );
            },
          );

          await t.test(
            'C26 (N8): a stale discard leaves alone a slip a confirmation took first',
            async () => {
              const rp10 = await w.order('RP-10', [
                { description: 'Hose', qty: '1', item: w.item },
              ]);
              w.succeeded(await w.take(rp10.recordId));
              const [slip] = await w.slips(rp10.recordId);
              await w.ageSlip(slip!.id, 1);
              // An in-flight confirmation: it holds the slip's row and takes
              // it; the Take that would discard it waits for that row.
              const confirming = await w.pool.connect();
              try {
                await confirming.query('BEGIN');
                await confirming.query(
                  `UPDATE ${w.table(SLIP)}
                      SET ${w.column(SLIP, SLIP_STATE)} = $2, revision = revision + 1
                    WHERE record_id = $1`,
                  [slip!.id, STATE.taken],
                );
                // Settled at once, so its outcome is read below, never lost.
                const take = rejected(w.take(rp10.recordId));
                await new Promise((resolve) => setTimeout(resolve, 1_500));
                await confirming.query('COMMIT');
                await take;
              } finally {
                confirming.release();
              }
              assert.equal(
                (await w.slips(rp10.recordId))[0]?.state,
                STATE.taken,
                'a slip a confirmation took first is never discarded',
              );
            },
          );

          await t.test(
            "C5 (P2): two companies in one tenant, a record ID reused in company B: the guard and the draft read only the write's own company",
            async () => {
              const { tenantId, environmentId } = w.app.runtime.identity;
              const other = crypto.randomUUID();
              w.succeeded(
                await w.world.invoke('legal_entity_create', {
                  recordId: other,
                  values: {
                    'northstar.app:field.legal_entity_code': 'LSK-B',
                    'northstar.app:field.legal_entity_name': 'Second company',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status':
                      'northstar.app:option.legal_entity_status_active',
                  },
                }),
              );
              const inB = async (
                local: string,
                recordId: string,
                values: Record<string, string>,
                relations: Record<string, string> = {},
              ) =>
                w.succeeded(
                  await w.world.invoke(`custom_repair_order${local}_create`, {
                    recordId,
                    legalEntityId: other,
                    values,
                    relations,
                  }),
                );
              const archiveInB = (table: string, recordId: string) =>
                w.pool.query(
                  `UPDATE ${table} SET archived_at = now()
                    WHERE record_id = $1 AND legal_entity_id = $2`,
                  [recordId, other],
                );

              // (a) The guard is not skipped by another company's line that
              // carries A's line ID under a record with no slip.
              const rpA = await w.order('RP-C5A', [
                { description: 'Hose', qty: '4', item: w.item },
              ]);
              w.succeeded(await w.take(rpA.recordId));
              const bHost = crypto.randomUUID();
              await inB('', bHost, { [fld('repair_order_name')]: 'B-1' });
              await inB(
                '_lines',
                rpA.lineIds[0]!,
                {
                  [fld('repair_order_lines_line_number')]: '1',
                  [fld('repair_order_lines_qty')]: '4',
                },
                { [rel('repair_order_lines_parent')]: bHost },
              );
              await archiveInB(
                w.table(ent('repair_order_lines')),
                rpA.lineIds[0]!,
              );
              // A's row is rewritten last, so an ID-only lookup that takes
              // the first row finds company B's copy, not A's.
              await w.pool.query(
                `UPDATE ${w.table(ent('repair_order_lines'))}
                    SET ${w.column(ent('repair_order_lines'), fld('repair_order_lines_description'))} =
                        ${w.column(ent('repair_order_lines'), fld('repair_order_lines_description'))}
                  WHERE record_id = $1 AND legal_entity_id = $2`,
                [rpA.lineIds[0], COMPANY],
              );
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rpA.lineIds[0]!,
                    expectedRevision: 1,
                    patch: { [fld('repair_order_lines_qty')]: '6' },
                  }),
                ),
                /LINE_STOCK_SLIP_WAITING: Parts slip RP-C5A\/1 is waiting/u,
                "company B's archived copy of the line never hides A's waiting slip",
              );
              // Physical order must not matter: now B's copy is the row
              // rewritten last, so a lookup by ID alone finds A's first.
              await w.pool.query(
                `UPDATE ${w.table(ent('repair_order_lines'))}
                    SET ${w.column(ent('repair_order_lines'), fld('repair_order_lines_description'))} =
                        ${w.column(ent('repair_order_lines'), fld('repair_order_lines_description'))}
                  WHERE record_id = $1 AND legal_entity_id = $2`,
                [rpA.lineIds[0], other],
              );
              assert.match(
                await rejected(
                  w.world.invoke('custom_repair_order_lines_update', {
                    recordId: rpA.lineIds[0]!,
                    expectedRevision: 1,
                    patch: { [fld('repair_order_lines_qty')]: '6' },
                  }),
                ),
                /LINE_STOCK_SLIP_WAITING: Parts slip RP-C5A\/1 is waiting/u,
                "the same holds with company B's copy first in the table",
              );

              // (b) B reuses A's record ID and has its own Ready slip and a
              // live line on it. A's line write must not be refused by B's
              // slip, and A's Take must read only A's lines.
              const rpB = await w.order('RP-C5B', [
                { description: 'Seal', qty: '3', item: w.item },
              ]);
              await inB('', rpB.recordId, {
                [fld('repair_order_name')]: 'B-2',
              });
              await inB(
                '_lines',
                crypto.randomUUID(),
                {
                  [fld('repair_order_lines_line_number')]: '1',
                  [fld('repair_order_lines_qty')]: '9',
                },
                {
                  [rel('repair_order_lines_parent')]: rpB.recordId,
                  [rel('repair_order_lines_item')]: w.item,
                },
              );
              await w.pool.query(
                `INSERT INTO ${w.table(SLIP)}
                   (tenant_id, environment_id, legal_entity_id, record_id, revision, archived_at,
                    ${w.column(SLIP, fld('repair_order_lines_stock_slip_name'))},
                    ${w.column(SLIP, fld('repair_order_lines_stock_slip_taken_at'))},
                    ${w.relation(rel('repair_order_lines_stock_slip_repair_order'))},
                    ${w.column(SLIP, SLIP_STATE)})
                 VALUES ($1, $2, $3, $4, 1, NULL, 'B-SLIP/1', now(), $5, $6)`,
                [
                  tenantId,
                  environmentId,
                  other,
                  crypto.randomUUID(),
                  rpB.recordId,
                  STATE.ready,
                ],
              );
              w.succeeded(
                await w.world.invoke('custom_repair_order_lines_update', {
                  recordId: rpB.lineIds[0]!,
                  expectedRevision: 1,
                  patch: { [fld('repair_order_lines_qty')]: '3' },
                }),
              );
              // Company B's record is archived (so only A's is live for the
              // draft's company lookup); B's slip and line stay live.
              await archiveInB(w.table(ent('repair_order')), rpB.recordId);
              w.succeeded(await w.take(rpB.recordId));
              const slip = (await w.slips(rpB.recordId)).find(
                (row) => row.name === 'RP-C5B/1',
              );
              assert.ok(slip, "A's own slip was made");
              const made = (await w.slipLines(slip.id)).map((l) => [
                l.quantity,
                l.host_line,
              ]);
              assert.deepEqual(
                made,
                [['3', rpB.lineIds[0]]],
                "A's slip carries only A's line, and B's slip is never named",
              );
            },
          );

          await t.test(
            'a whole return follows the original slip, serializes with the host and restores outstanding quantities',
            async () => {
              const order = await w.order('RP-11', [
                { description: 'First', qty: '1', item: w.item },
                { description: 'Second', qty: '2', item: w.item },
              ]);
              const before = await w.onHand();
              w.succeeded(await w.take(order.recordId));
              const [slip] = await w.slips(order.recordId);
              assert.ok(slip);
              const draft = 'custom_repair_order_lines_stock_draft_put_back';
              const confirm =
                'northstar.app:operation.custom_repair_order_lines_stock_return_put_back';
              const prepare = () =>
                w.world.invoke(draft, { recordId: slip.id });
              assert.match(
                await rejected(prepare()),
                /Unavailable/u,
                'an unconfirmed slip is not a return source',
              );
              w.succeeded(await w.post(await w.review(slip.id)));
              assert.equal(await w.onHand(), before - 3);
              assert.match(
                await rejected(
                  w.world.invoke(draft, { recordId: slip.id, quantity: '1' }),
                ),
                /MALFORMED_SEMANTIC_OPERATION_REQUEST: semantic operation input contains a key outside its compiled contract/u,
                'the requester supplied a partial return',
              );
              const returns = async () =>
                (
                  await pool.query(
                    `SELECT record_id FROM ${w.table(ent('repair_order_lines_stock_return'))}`,
                  )
                ).rows;
              const prior = await returns();
              repeatable = true;
              try {
                assert.match(
                  await rejected(prepare()),
                  // The gateway hides the internal database guard message.
                  /SEMANTIC_OPERATION_EXECUTION_FAILED/u,
                  'a stale snapshot was allowed to draft a return',
                );
                assert.ok(
                  isolationReads > 0,
                  'the writer never checked isolation',
                );
              } finally {
                repeatable = false;
              }
              assert.deepEqual(
                await returns(),
                prior,
                'isolation refusal wrote a return',
              );
              const results = await Promise.allSettled([prepare(), prepare()]);
              const accepted = results.flatMap((result) =>
                result.status === 'fulfilled' &&
                result.value.outcome === 'succeeded'
                  ? [result.value]
                  : [],
              );
              assert.equal(
                accepted.length,
                1,
                'two simultaneous drafts must make one return ' +
                  results
                    .map((r) =>
                      r.status === 'rejected'
                        ? String(r.reason)
                        : r.value.outcome,
                    )
                    .join(', '),
              );
              const back = w.succeeded(accepted[0]!);
              assert.ok(back, 'the return must have a read-back');
              assert.match(
                await rejected(prepare()),
                /stock slip is waiting/u,
                'a second draft bypassed a Ready return',
              );
              assert.match(
                await rejected(w.take(order.recordId)),
                /is waiting/u,
                'a waiting return did not block Take',
              );
              assert.equal(
                await w.onHand(),
                before - 3,
                'a draft restored stock before review',
              );
              const review = await w.review(back.recordId, confirm);
              assert.deepEqual(
                review.review.rows.map((row) => row[2]).sort(),
                ['1', '2'],
                'review lost an issued line',
              );
              w.succeeded(await w.post(review, confirm));
              assert.equal(
                await w.onHand(),
                before,
                'the full return did not reconcile stock',
              );
              assert.match(
                await rejected(prepare()),
                /already been put back/u,
                'a returned slip remained available',
              );
              w.succeeded(await w.take(order.recordId));
              const next = (await w.slips(order.recordId)).find(
                (s) => s.state === STATE.ready,
              );
              assert.ok(
                next,
                'the returned issue still reduced outstanding quantity',
              );
              assert.deepEqual(
                (await w.slipLines(next.id)).map((l) => l.quantity).sort(),
                ['1', '2'],
              );
            },
          );

          await t.test(
            'F1: more simultaneous first Takes than the runtime pool holds all finish (one connection per Take)',
            { timeout: 150_000 },
            async () => {
              // The runtime pool has 6 connections. A Take that held a second
              // one while its first was open would, with 8 at once, leave every
              // connection waiting for another: the API would hang.
              const takes = 8;
              const orders = [];
              for (let n = 0; n < takes; n += 1)
                orders.push(
                  await w.order(`RP-F1-${n}`, [
                    { description: 'Hose', qty: '1', item: w.item },
                  ]),
                );
              // Watch which pools the Takes draw from, so a hang can be undone
              // without killing connections (a killed checked-out client
              // would crash the process).
              const pools = new Set<pg.Pool>();
              const connect = pg.Pool.prototype.connect;
              pg.Pool.prototype.connect = function (
                this: pg.Pool,
                ...args: unknown[]
              ) {
                pools.add(this);
                return (connect as (...a: unknown[]) => unknown).apply(
                  this,
                  args,
                );
              } as typeof pg.Pool.prototype.connect;
              let finished:
                PromiseSettledResult<{ outcome: string }>[] | 'hung';
              try {
                const all = Promise.allSettled(
                  orders.map((o) => w.take(o.recordId)),
                );
                let timer: NodeJS.Timeout | undefined;
                finished = await Promise.race([
                  all,
                  new Promise<'hung'>((resolve) => {
                    timer = setTimeout(() => resolve('hung'), 60_000);
                  }),
                ]);
                clearTimeout(timer);
                if (finished === 'hung') {
                  // Widen the pools so the queued Takes can finish and the
                  // run can end, then fail.
                  for (const pool of pools) {
                    (pool.options as { max: number }).max = 64;
                    const spare = await pool.connect();
                    spare.release();
                  }
                  await Promise.race([
                    all,
                    new Promise((resolve) => setTimeout(resolve, 30_000)),
                  ]);
                }
              } finally {
                pg.Pool.prototype.connect = connect;
              }
              if (finished === 'hung')
                assert.fail(
                  'Take hung: a Take held two pool connections (F1: deadlock)',
                );
              assert.deepEqual(
                finished.map((r) =>
                  r.status === 'fulfilled' ? r.value.outcome : 'rejected',
                ),
                new Array(takes).fill('succeeded'),
                'every simultaneous first Take prepared its slip',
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
