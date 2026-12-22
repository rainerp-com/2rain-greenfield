import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  DOCUMENT_TOLERANCE_STORED_DEFAULT,
  matchPostedCharge,
  type previewPostedCharge,
  type postedDeliveryPath,
} from '../../packages/canonical-model/src/index.js';

interface PostedSource {
  movement_id: string;
  order_line_id: string;
  delivery_line_id: string;
  unit_id: string;
  currency: string;
  quantity: string;
  amount_minor: string;
  unit_cost: string;
  minor_scale: number;
}

interface ChargeProposal {
  preview: NonNullable<ReturnType<typeof previewPostedCharge>>;
  order: Parameters<typeof matchPostedCharge>[1]['orders'][number];
  orderLine: Parameters<typeof matchPostedCharge>[1]['orderLines'][number];
}

function checkCharge(row: PostedSource, proposal: ChargeProposal) {
  const { preview, order, orderLine } = proposal;
  const { rule, link } = preview;
  const source = {
    orderId: order.recordId,
    measureId: preview.source.measureId,
    linkId: preview.source.linkId,
    unitCost: row.unit_cost,
    minorScale: row.minor_scale,
    movementId: row.movement_id,
    orderLineId: row.order_line_id,
    deliveryLineId: row.delivery_line_id,
    unit: row.unit_id,
    currency: row.currency,
    entitlement: {
      quantity: row.quantity,
      amountMinor: BigInt(row.amount_minor),
    },
    settlements: [],
  };
  // Only the proposed charge is synthetic. Read the order through the
  // signed-in query gateway and the receipt through its posted allocation.
  const match = (quantity: string, unitPrice: string, amount: string) =>
    matchPostedCharge(preview, {
      moneyScale: row.minor_scale,
      toleranceSettingId: rule.toleranceSettingId,
      tolerance: { ...DOCUMENT_TOLERANCE_STORED_DEFAULT, revision: 0 },
      orders: [order],
      orderLines: [orderLine],
      sources: [source],
      charge: {
        recordId: 'charge',
        entityId: rule.entityId,
        values: { [preview.currencyFieldId]: 'CAD' },
      },
      lines: [
        {
          recordId: 'charged-line',
          entityId: link.targetLineType,
          values: {
            [link.lineParentRelation]: 'charge',
            [rule.order.relationId]: orderLine.recordId,
            [link.sourceRelation]: row.delivery_line_id,
            [link.unitField]: 'EA',
            [link.quantityField]: quantity,
            [rule.line.unitPriceFieldId]: unitPrice,
            [preview.amountFieldId]: amount,
          },
        },
      ],
    });
  const exact = match('5', '4', '20');
  assert.ok(exact.ok, 'posted receipt refused its exact charge');
  assert.equal(exact.outcome, 'within', 'posted receipt held its exact charge');
  assert.equal(
    exact.expectedTotalMinor,
    2000n,
    'posted receipt lost its clearing amount',
  );
  assert.equal(
    exact.lines[0]!.clearingMovementId,
    row.movement_id,
    'charge lost the posted movement',
  );
  const excess = match('6', '4', '24');
  assert.equal(
    !excess.ok && excess.code,
    'MATCH_QUANTITY_OVER_CAP',
    'posted receipt failed to cap the charge',
  );
  const higher = match('5', '5', '25');
  assert.ok(
    higher.ok && higher.outcome === 'held',
    'default tolerance admitted a higher price',
  );
  assert.equal(
    higher.totalVarianceMinor,
    500n,
    'incorrect variance against the posted receipt',
  );
}

export async function checkPostedSource(
  pool: Pool,
  path: NonNullable<ReturnType<typeof postedDeliveryPath>>,
  ids: {
    tenant: string;
    environment: string;
    company: string;
    order: string;
    orderLine: string;
    delivery: string;
    deliveryLine: string;
    item: string;
  },
  proposal: ChargeProposal,
) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const scope = (tenant: string, environment: string) =>
      db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [tenant, environment],
      );
    await scope(ids.tenant, ids.environment);
    const key = [
      ['company', ids.company],
      ['delivery entity', path.deliveryEntityId],
      ['delivery line entity', path.deliveryLineEntityId],
      ['delivery', ids.delivery],
      ['delivery line', ids.deliveryLine],
      ['measure', path.measureId],
      ['link', path.linkId],
      ['order entity', path.orderEntityId],
      ['order', ids.order],
      ['order line', ids.orderLine],
      ['item', ids.item],
    ] as const;
    const read = async (wrong?: string) =>
      (
        await db.query<PostedSource>(
          'SELECT * FROM north_star_internal.match_posted_source($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          key.map(([name, value]) => (name === wrong ? randomUUID() : value)),
        )
      ).rows;
    const movement = await db.query<{ movement_id: string }>(
      `SELECT movement_id FROM platform.inventory_movement_facts
       WHERE (tenant_id,environment_id,company_id,source_record_id,source_line_id)=($1,$2,$3,$4,$5) AND effect='receive'`,
      [
        ids.tenant,
        ids.environment,
        ids.company,
        ids.delivery,
        ids.deliveryLine,
      ],
    );
    assert.equal(movement.rowCount, 1, 'expected one posted receipt movement');
    const movementId = movement.rows[0]!.movement_id;
    const rows = await read();
    assert.deepEqual(
      rows,
      [
        {
          movement_id: movementId,
          order_line_id: ids.orderLine,
          delivery_line_id: ids.deliveryLine,
          unit_id: 'EA',
          currency: 'CAD',
          quantity: '5',
          amount_minor: '2000',
          unit_cost: '4',
          minor_scale: 2,
        },
      ],
      'resolved posted source differs from the booked movement',
    );
    checkCharge(rows[0]!, proposal);
    for (const [name] of key)
      assert.deepEqual(
        await read(name),
        [],
        'posted source accepted wrong ' + name,
      );
    await scope(randomUUID(), ids.environment);
    assert.deepEqual(await read(), [], 'posted source accepted wrong tenant');
    await scope(ids.tenant, randomUUID());
    assert.deepEqual(
      await read(),
      [],
      'posted source accepted wrong environment',
    );
    await scope(ids.tenant, ids.environment);
    for (const role of ['north_star_runtime', 'north_star_module_runtime']) {
      const grant = await db.query(
        `SELECT has_function_privilege($1::name,
         'north_star_internal.match_posted_source(uuid,text,text,uuid,uuid,text,text,text,uuid,uuid,uuid)',
         'EXECUTE') AS allowed`,
        [role],
      );
      assert.equal(
        grant.rows[0]?.allowed,
        false,
        'posted source exposed to ' + role,
      );
    }
    // Owner-only corruption probes. Revert every change, including the
    // trigger setting, before observing the next independent failure.
    const probe = async (name: string, sql: string, id: string) => {
      await db.query('SAVEPOINT original_source');
      await db.query("SET LOCAL session_replication_role='replica'");
      const changed = await db.query(sql, [id]);
      assert.equal(changed.rowCount, 1, 'missing probe for ' + name);
      await db.query("SET LOCAL session_replication_role='origin'");
      assert.deepEqual(await read(), [], 'posted source accepted ' + name);
      await db.query('ROLLBACK TO SAVEPOINT original_source');
      assert.deepEqual(await read(), rows, 'rollback did not restore ' + name);
    };
    await probe(
      'two live order lines',
      `INSERT INTO platform.progress_allocations
       (tenant_id,environment_id,company_id,measure_id,source_line_id,source_parent_id,
        link_id,target_header_id,target_line_id,header_revision,quantity,unit_id,release_id,invocation_id)
       SELECT tenant_id,environment_id,company_id,measure_id,gen_random_uuid(),source_parent_id,
        link_id,target_header_id,target_line_id,header_revision+100,quantity,unit_id,release_id,invocation_id
       FROM platform.progress_allocations WHERE target_line_id=$1 AND compensates IS NULL
       ORDER BY header_revision DESC LIMIT 1`,
      ids.deliveryLine,
    );
    for (const [name, patch] of [
      ['an altered allocated quantity', 'quantity=quantity+1'],
      ['a different allocated unit', "unit_id='BOX'"],
    ] as const) {
      await probe(
        name,
        `UPDATE platform.progress_allocations a SET ${patch}
         WHERE a.target_line_id=$1 AND a.compensates IS NULL
         AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=a.allocation_id)`,
        ids.deliveryLine,
      );
    }
    await probe(
      'a different entitlement quantity',
      'UPDATE platform.stock_clearing_entitlements SET quantity=quantity+1 WHERE movement_id=$1',
      movementId,
    );
    await probe(
      'an altered clearing credit',
      `UPDATE platform.ledger_lines l SET amount=amount+1
       FROM platform.stock_clearing_entitlements r WHERE r.movement_id=$1
       AND (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=
           (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.original_line_number)`,
      movementId,
    );
    await probe(
      'a different cost basis',
      "UPDATE platform.inventory_movement_facts SET basis_digest=repeat('f',64) WHERE movement_id=$1",
      movementId,
    );
    await probe(
      'a different reviewed price',
      `UPDATE platform.inventory_document_grants
       SET reviewed=jsonb_set(reviewed,'{lines,0,unitCost}',to_jsonb('5'::text))
       WHERE source_record_id=$1 AND consumed_at IS NOT NULL`,
      ids.delivery,
    );
    // Probe only the retirement marker, even before its journal is available.
    // Reuse the source keys as a synthetic mirror inside this rollback.
    const retired = await db.query(
      `INSERT INTO platform.stock_clearing_retirements
         (tenant_id, environment_id, company_id, movement_id, reversal_movement_id, transaction_id, currency_code)
       SELECT tenant_id, environment_id, company_id, movement_id, movement_id, transaction_id, currency_code
       FROM platform.stock_clearing_entitlements
       WHERE (tenant_id,environment_id,company_id,movement_id)=($1,$2,$3,$4)`,
      [ids.tenant, ids.environment, ids.company, movementId],
    );
    assert.equal(retired.rowCount, 1, 'missing retirement probe');
    assert.deepEqual(
      await read(),
      [],
      'posted source accepted retired movement',
    );
  } finally {
    try {
      await db.query('ROLLBACK');
    } finally {
      db.release();
    }
  }
}
