import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  DOCUMENT_TOLERANCE_STORED_DEFAULT,
  matchClearingVariance,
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

function checkCharge(row: PostedSource) {
  const source = {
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
  // The charge and an intentionally distinct fallback price are examples.
  // The delivery cost and quantity bound must come from the posted facts.
  const match = (quantity: string, unitPrice: string, amountMinor: bigint) =>
    matchClearingVariance(
      {
        matchId: 'northstar.app:match.custom_arrivals',
        version: 1,
        currency: 'CAD',
        moneyScale: row.minor_scale,
        priceBasis: 'deliveryCostElseOrder',
        deliveryDeclared: true,
        twoWayClasses: [],
        tolerance: { ...DOCUMENT_TOLERANCE_STORED_DEFAULT, revision: 0 },
        lines: [
          {
            lineId: 'charge',
            quantity,
            unit: 'EA',
            unitPrice,
            amountMinor,
            order: {
              lineId: row.order_line_id,
              currency: 'CAD',
              unit: 'EA',
              unitPrice: '7',
            },
            delivery: {
              lineId: row.delivery_line_id,
              currency: row.currency,
              unitCost: row.unit_cost,
            },
          },
        ],
      },
      [source],
    );
  const exact = match('5', '4', 2000n);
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
  const excess = match('6', '4', 2400n);
  assert.equal(
    !excess.ok && excess.code,
    'MATCH_QUANTITY_OVER_CAP',
    'posted receipt failed to cap the charge',
  );
  const higher = match('5', '5', 2500n);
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
      ['delivery entity', 'northstar.app:entity.custom_arrivals'],
      ['delivery line entity', 'northstar.app:entity.custom_arrivals_lines'],
      ['delivery', ids.delivery],
      ['delivery line', ids.deliveryLine],
      ['measure', 'northstar.app:measure.custom_arrivals'],
      ['link', 'northstar.app:link.custom_arrivals'],
      ['order entity', 'northstar.app:entity.custom_source_requests'],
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
    checkCharge(rows[0]!);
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
