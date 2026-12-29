// postgres-suite: postgres-384 (estimate 166 s)
/**
 * COMBINED-BUSINESS-1, operating shard: stock and repair. The combined
 * rental, repair and distribution application (all fifteen publishable
 * changes installed; each is published through review and activation in its
 * own publishing shard, combined-business-publish-*) buys stock, sells
 * it, and runs one repair job that takes a part off stock and bills labour
 * and parts; then stock and the ledger are reconciled. Every step the
 * combined business cannot do through owner-configurable blocks is observed
 * as a named gap (test/helpers/combined-business-gaps.ts), never worked
 * around.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  canonical,
  ids,
  invoice,
  onHand,
  purchaseOrder,
  q,
  salesOrder,
  ship,
} from '../agent/arrange.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import { COMBINED_BUSINESS_GAPS } from '../helpers/combined-business-gaps.js';
import {
  combinedBatches,
  withCombinedBusiness,
  type CombinedWorld,
} from '../helpers/combined-business-world.js';

const fld = (local: string) => `${NS}:field.custom_${local}`;
const rel = (local: string) => `${NS}:relation.custom_${local}`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const SLIP_TAKE = `${NS}:operation.custom_repair_order_lines_stock_slip_take`;

/** Ledger rows of this tenant, read as the fixture superuser. */
async function ledger(w: CombinedWorld) {
  const tenant = w.app.runtime.identity.tenantId;
  const { rows } = await w.database.pool.query<{
    entry: string;
    record: string;
    reason: string;
    role: string;
    side: string;
    amount: string;
  }>(
    `SELECT x.entry_id::text AS entry, x.record_id::text AS record, x.reason_code AS reason,
            l.role_id AS role, l.side, l.amount::text AS amount
       FROM platform.ledger_entries x
       JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
      WHERE x.tenant_id = $1
      ORDER BY x.entry_id, l.line_number`,
    [tenant],
  );
  return rows;
}

/** Stock movements and posted balances of this tenant (the released lists). */
async function stockFigures(w: CombinedWorld) {
  const movements = await w.world.list(q('inventory_movement_list'));
  const balances = await w.world.list(q('posted_stock_balance_list'));
  const key = (item: unknown, location: unknown) =>
    `${String(item)}@${String(location)}`;
  const moved = new Map<string, number>();
  for (const m of movements) {
    const k = key(
      m.values[`${NS}:field.inventory_movement_item_id`],
      m.values[`${NS}:field.inventory_movement_location_id`],
    );
    moved.set(
      k,
      (moved.get(k) ?? 0) +
        Number(m.values[`${NS}:field.inventory_movement_quantity_delta`]),
    );
  }
  const posted = new Map<string, number>();
  for (const b of balances) {
    const k = key(
      b.values[`${NS}:field.posted_stock_balance_item_id`],
      b.values[`${NS}:field.posted_stock_balance_location_id`],
    );
    posted.set(
      k,
      (posted.get(k) ?? 0) +
        Number(b.values[`${NS}:field.posted_stock_balance_posted_quantity`]),
    );
  }
  return { movements, moved, posted };
}

test(
  'the combined business buys, sells and repairs, and its stock and ledger reconcile',
  { timeout: 470_000 },
  async (t) => {
    const batches = combinedBatches().length;
    await withCombinedBusiness(
      'combined-stock',
      { from: batches, to: batches },
      async (w) => {
        const { world } = w;
        const { notebook: item, calgary: here, cascade, lethbridge } = ids();
        const observed = new Set<string>();
        const startOnHand = await onHand(world, item, here);
        const startMovements = (await stockFigures(w)).movements.length;
        const startLedger = (await ledger(w)).length;

        await t.test('purchase: 7 received into stock', async () => {
          const po = await purchaseOrder(
            world,
            cascade,
            [{ item, quantity: '7', price: '3.25' }],
            true,
            here,
          );
          const receipt = await world.create(
            'goods_receipt',
            {
              state: `${NS}:option.goods_receipt_state_draft`,
              kind: `${NS}:option.goods_receipt_kind_initial`,
              effective_at: new Date().toISOString(),
              location_id: here,
              reason_code: 'RECEIVE',
              reason_narrative: 'Received in full',
            },
            { order: po.recordId },
          );
          await world.create(
            'goods_receipt_line',
            {
              line_number: '1',
              item_id: item,
              quantity: '7',
              unit_id: 'EA',
              cost_status: `${NS}:option.goods_receipt_line_cost_status_known`,
              unit_cost: '3.25',
              currency: 'CAD',
            },
            { receipt: receipt.recordId, order_line: po.lines[0]! },
          );
          const current = await world.read('goods_receipt', receipt.recordId);
          const posted = await world.invoke('goods_receipt_post', {
            recordId: receipt.recordId,
            expectedRevision: current.revision,
          });
          assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
          assert.equal(await onHand(world, item, here), startOnHand + 7);
          // G04: the receipt moved stock and wrote no journal.
          assert.equal((await ledger(w)).length, startLedger);
          observed.add('G04-stock-books');
        });

        await t.test('sale: 3 shipped and invoiced', async () => {
          const so = await salesOrder(world, lethbridge, [
            { item, quantity: '3', price: '12.5' },
          ]);
          await ship(world, so, item, '3', here);
          assert.equal(await onHand(world, item, here), startOnHand + 4);
          const inv = await invoice(world, so.recordId);
          assert.equal(inv.total, '37.5');
          // G05: the first-party invoice reaches no ledger entry.
          assert.equal((await ledger(w)).length, startLedger);
          observed.add('G05-sale-invoice-books');
        });

        await t.test(
          'repair: a part off stock and labour billed on the invoice',
          async () => {
            // G09: the repair business's Job has no "take stock" operation.
            const live = await w.app.runtime.entry.run(MANAGER, async (view) =>
              JSON.stringify(view.projections.operation.payload),
            );
            assert.ok(!live.includes('custom_job_lines_stock_draft_take'));
            assert.ok(
              live.includes('custom_repair_order_lines_stock_draft_take'),
            );
            observed.add('G09-job-stock');

            // The employee (G03: the full-release demo role) opens the job.
            const employee = { actor: 'buyer' as const };
            const order = randomUUID();
            const created = await world.invoke(
              'custom_repair_order_create',
              {
                recordId: order,
                legalEntityId: COMPANY,
                values: {
                  [fld('repair_order_name')]: 'Pump overhaul',
                  [fld('repair_order_currency')]: 'CAD',
                },
                relations: {
                  [rel('repair_order_customer')]: lethbridge,
                  [rel('repair_order_take_from')]: here,
                },
              },
              employee,
            );
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            observed.add('G03-employee-role');
            const line = async (
              n: string,
              values: Record<string, string>,
              itemId?: string,
            ) => {
              const r = await world.invoke(
                'custom_repair_order_lines_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [fld('repair_order_lines_line_number')]: n,
                    ...values,
                  },
                  relations: {
                    [rel('repair_order_lines_parent')]: order,
                    ...(itemId
                      ? { [rel('repair_order_lines_item')]: itemId }
                      : {}),
                  },
                },
                employee,
              );
              assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
            };
            await line(
              '1',
              {
                [fld('repair_order_lines_part')]: 'Notebook as a part',
                [fld('repair_order_lines_qty')]: '2',
                [fld('repair_order_lines_amount')]: '25',
              },
              item,
            );
            // G08: labour is an amount typed on the line, not hours x rate.
            await line('2', {
              [fld('repair_order_lines_part')]: 'Labour',
              [fld('repair_order_lines_hours')]: '1.5',
              [fld('repair_order_lines_amount')]: '90',
            });
            observed.add('G08-labour-rate');

            // Take the part: one slip, confirmed through the kernel's review.
            const take = await world.invoke(
              'custom_repair_order_lines_stock_draft_take',
              { recordId: order },
              employee,
            );
            assert.equal(take.outcome, 'succeeded', JSON.stringify(take));
            const slips = await world.list(
              q('custom_repair_order_lines_stock_slip_list'),
            );
            assert.equal(slips.length, 1);
            const slip = slips[0]!.recordId;
            const reviewed = await w.app.runtime.entry.run(MANAGER, (view) =>
              w.app.runtime.operationGateway.prepareIssueConfirmation(
                view,
                SLIP_TAKE,
                slip,
                COMPANY,
              ),
            );
            const confirmed = await w.app.runtime.entry.run(MANAGER, (view) =>
              w.app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: SLIP_TAKE,
                  input: reviewed.review.input,
                  confirmationGrant: reviewed.grant,
                  idempotencyKey: randomUUID(),
                },
                w.app.runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
            assert.equal(
              confirmed.outcome,
              'succeeded',
              JSON.stringify(confirmed),
            );
            assert.equal(await onHand(world, item, here), startOnHand + 2);
            // G07: the take moved quantity only; no journal.
            assert.equal((await ledger(w)).length, startLedger);
            observed.add('G07-part-cost');

            // Bill the repair lines onto an invoice draft.
            const repair = await world.read('custom_repair_order', order);
            const billed = await world.invoke(
              'custom_repair_order_invoice_generate',
              {
                recordId: order,
                expectedRevision: repair.revision,
              },
            );
            assert.equal(billed.outcome, 'succeeded', JSON.stringify(billed));
            const draft = (billed.capabilityResult as { documentId: string })
              .documentId;
            assert.ok(draft);

            // G06: the books, started by the demo manager (owner) through the
            // bookkeeping operations.
            const company = await world.read('legal_entity', COMPANY);
            const started = await world.invoke('bookkeeping_books_start_set', {
              recordId: COMPANY,
              expectedRevision: company.revision,
              arguments: { date: '2026-01-01', expectedPrior: '' },
            });
            assert.equal(started.outcome, 'succeeded', JSON.stringify(started));
            const chart = await world.invoke('bookkeeping_chart_setup', {
              recordId: COMPANY,
              expectedRevision: (await world.read('legal_entity', COMPANY))
                .revision,
              arguments: {
                starter: 'canada',
                version: '1',
                jurisdiction: 'CA-BC',
              },
            });
            assert.equal(chart.outcome, 'succeeded', JSON.stringify(chart));

            // The lines were earned on the press day, the company's civil
            // day (America/Edmonton); the invoice is dated that day.
            const day = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Edmonton',
            }).format(new Date());
            const invoiceRecord = await world.read('custom_invoice', draft);
            const dated = await world.invoke('custom_invoice_update', {
              recordId: draft,
              expectedRevision: invoiceRecord.revision,
              patch: { [fld('invoice_document_date')]: day },
            });
            assert.equal(dated.outcome, 'succeeded', JSON.stringify(dated));
            const lines = await world.list(q('custom_invoice_lines_list'), {
              parentScope: {
                recordId: draft,
                relationId: rel('invoice_lines_parent'),
              },
            });
            // The invoice carries exactly the billed parts and labour.
            assert.deepEqual(
              lines
                .map((l) =>
                  canonical(String(l.values[fld('invoice_lines_amount')])),
                )
                .sort(),
              ['25', '90'],
            );
            const issued = await world.invoke('custom_invoice_action_issue', {
              recordId: draft,
              expectedRevision: (await world.read('custom_invoice', draft))
                .revision,
              arguments: {
                total: '115',
                postingDigest: (
                  await previewPosting(
                    w.database.pool,
                    world,
                    'custom_invoice_action_issue',
                    draft,
                  )
                ).postingDigest,
                lineSetDigest: openItemLineSetDigest(
                  lines.map((l) => ({
                    recordId: l.recordId,
                    revision: l.revision,
                  })),
                ),
              },
            });
            assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
            const journal = (await ledger(w)).filter((r) => r.record === draft);
            assert.deepEqual(
              journal.map((r) => [r.role, r.side, r.amount]).sort(),
              [
                ['northstar.ledger:role.receivable', 'D', '11500'],
                ['northstar.ledger:role.revenue', 'C', '11500'],
              ],
            );
            observed.add('G06-books-setup');
          },
        );

        await t.test(
          'reconcile: stock on hand equals movements; the trial balance balances',
          async () => {
            const { movements, moved, posted } = await stockFigures(w);
            assert.equal(movements.length, startMovements + 3);
            assert.deepEqual(
              [...posted].filter(([, n]) => n !== 0).sort(),
              [...moved].filter(([, n]) => n !== 0).sort(),
            );
            assert.equal(
              canonical(String(await onHand(world, item, here))),
              String(startOnHand + 2),
            );
            const rows = await ledger(w);
            const sum = (side: string) =>
              rows
                .filter((r) => r.side === side)
                .reduce((a, r) => a + BigInt(r.amount), 0n);
            assert.equal(sum('D'), sum('C'));
            // G04 again: no stock movement of this shard has a journal entry.
            const journaled = new Set(rows.map((r) => r.record));
            assert.ok(
              movements.every(
                (m) =>
                  !journaled.has(m.recordId) &&
                  !journaled.has(
                    String(
                      m.values[`${NS}:field.inventory_movement_source_id`],
                    ),
                  ),
              ),
            );
          },
        );

        assert.deepEqual(
          [...observed].sort(),
          COMBINED_BUSINESS_GAPS.filter(
            (g) => g.seenIn === 'postgres/combined-business-stock.test.ts',
          )
            .map((g) => g.id)
            .sort(),
        );
      },
    );
  },
);
