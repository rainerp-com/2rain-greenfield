/**
 * PARTS-2-FOLLOWED: two parts nobody shipped, "a batch" and "each piece", that a
 * company can have for one item, from a day on and with an end. No part has a
 * width yet, so the test says what they consist of, as the switch of a go-live
 * will (0512). Every row goes in at the doors of the application.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import type { AgentWorld } from '../agent/agent-world.js';

import { addPartRow } from '../../packages/postgres-provider/src/part-rows.js';
import { acquireStockIdentityLocks } from '../../packages/postgres-provider/src/stock-serializer.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  itemFollowed,
  type ItemFollowed,
} from '../../packages/postgres-provider/src/item-followed.js';

export const BATCHES = 'made.up:part.batches';
export const PIECES = 'made.up:part.pieces';
type Scope = Readonly<{ tenantId: string; environmentId: string }>;

/** Read the fixture's active storage through its setup connection. It cannot
 * enter the trusted request pool, even on a cache hit. */
export async function followedStorage(
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
): Promise<StorageTargetPayloadV1> {
  const { rows } = await pool.query<{ s: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage($1,$2) AS s',
    [tenantId, environmentId],
  );
  return rows[0]!.s;
}

export const followedWorld = (
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
  /** Who holds the owner's seat. */
  owner: string,
  itemType = 'northstar.app:entity.item',
) => {
  const as = async <T>(
    role: 'north_star_runtime' | 'north_star_module_runtime',
    run: (client: pg.PoolClient) => Promise<T>,
    principal = owner,
  ): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [tenantId, environmentId, principal],
      );
      const done = await run(client);
      await client.query('COMMIT');
      return done;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };
  const row = (
    company: string,
    part: string,
    becomes: 'begun' | 'ending',
    item?: string,
  ) =>
    as('north_star_runtime', (client) =>
      addPartRow(client, {
        company,
        part,
        becomes,
        ...(item && { thing: { entityId: itemType, recordId: item } }),
      }),
    );
  return {
    as,
    /** What the switch of a go-live writes of a part that an item can have. */
    declare: async (
      parts: readonly (readonly [
        part: string,
        answer: 'batch' | 'number',
      ])[] = [
        [BATCHES, 'batch'],
        [PIECES, 'number'],
      ],
    ) => {
      for (const [part, answer] of parts)
        await pool.query(
          `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,question,answer,release_id)
           SELECT p.tenant_id,p.environment_id,$3,'item',$4,'{}','{}','{}','{}','{}','[]','stock.followed',$5,p.release_id
             FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
          [tenantId, environmentId, part, `Made-up ${answer}`, answer],
        );
    },
    /** The last act of a go-live: today's followed items get their rows. */
    carry: () =>
      as('north_star_runtime', async (client) =>
        Number(
          (
            await client.query<{ n: number }>(
              'SELECT north_star_internal.stock_followed_carry() AS n',
            )
          ).rows[0]!.n,
        ),
      ),
    company: (company: string, part: string) => row(company, part, 'begun'),
    begin: (company: string, part: string, item: string) =>
      row(company, part, 'begun', item),
    end: (company: string, part: string, item: string) =>
      row(company, part, 'ending', item),
    /** As who restates will begin: the stock of the item at a place first, then
     * the row; `meanwhile` runs before it is kept. */
    beginHeld: (
      company: string,
      part: string,
      item: string,
      place: string,
      meanwhile: () => Promise<void>,
    ) =>
      as('north_star_runtime', async (client) => {
        await acquireStockIdentityLocks(client, [
          {
            tenantId,
            environmentId,
            legalEntityId: company,
            itemId: item,
            locationId: place,
          },
        ]);
        await addPartRow(client, {
          company,
          part,
          becomes: 'begun',
          thing: { entityId: itemType, recordId: item },
        });
        await meanwhile();
      }),
    /** The one answer, as every engine asks it. */
    of: async (company: string, item: string): Promise<ItemFollowed> => {
      const storage = await followedStorage(pool, { tenantId, environmentId });
      return as('north_star_module_runtime', async (client) =>
        (await itemFollowed(client, storage, company, [item]))(item),
      );
    },
  };
};

/** One adjustment by hand of one item at one place, on the day it states: each
 * line a number (or none) with a signed quantity. Gives the press that posts it. */
export async function drafted(
  world: Pick<AgentWorld, 'invoke'>,
  company: string,
  item: string,
  place: string,
  lines: readonly (readonly [number: string | null, quantity: string])[],
  at = new Date().toISOString(),
): Promise<(() => Promise<void>) & { readonly id: string }> {
  const ns = 'northstar.app:';
  const id = randomUUID();
  const make = async (
    kind: string,
    recordId: string,
    of: Record<string, string>,
    relations: Record<string, string>,
  ) => {
    const made = await world.invoke(`${kind}_create`, {
      recordId,
      legalEntityId: company,
      relations,
      values: Object.fromEntries(
        Object.entries(of).map(([k, v]) => [`${ns}field.${kind}_${k}`, v]),
      ),
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  };
  await make(
    'inventory_transaction',
    id,
    {
      actor_id: 'fixture',
      effective_at: at,
      recorded_at: at,
      reason_code: 'FOUND',
      reason_narrative: 'Counted by hand',
      source_id: id,
      source_type: 'inventoryTransaction',
      state: `${ns}option.inventory_transaction_state_draft`,
      type: `${ns}option.inventory_transaction_type_adjustment`,
    },
    {},
  );
  for (const [index, [number, quantity]] of lines.entries())
    await make(
      'inventory_transaction_line',
      randomUUID(),
      {
        item_id: item,
        [quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']:
          place,
        line_number: String(index + 1),
        quantity,
        unit_id: 'EA',
        ...(number !== null && { tracking_number: number }),
      },
      { [`${ns}relation.inventory_transaction_line_transaction`]: id },
    );
  const post = async () => {
    const posted = await world.invoke('inventory_transaction_post', {
      recordId: id,
      expectedRevision: 1,
    });
    assert.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
  };
  return Object.assign(post, { id });
}
/** Runs while the paper of an adjustment is held: a posting of it has taken its
 * stock and its moment by then, and no item yet. */
export async function whilePaperIsHeld(
  pool: pg.Pool,
  id: string,
  run: () => Promise<void>,
): Promise<void> {
  const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage(tenant_id,environment_id) AS plan FROM platform.active_release_pointers LIMIT 1',
  );
  const { physicalTableName } = rows[0]!.plan.entities.find(({ entityId }) =>
    entityId.endsWith(':entity.inventory_transaction'),
  )!;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const held = await client.query(
      `SELECT 1 FROM north_star_module."${physicalTableName}" WHERE record_id=$1 FOR UPDATE`,
      [id],
    );
    assert.equal(held.rowCount, 1);
    await run();
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
export const adjusted = async (
  ...of: Parameters<typeof drafted>
): Promise<void> => (await drafted(...of))();

/** 'posted', or everything that was said about why not. */
export const said = async (run: Promise<unknown>): Promise<string> => {
  try {
    await run;
    return 'posted';
  } catch (error) {
    const parts: string[] = [];
    for (
      let one = error as { code?: string; message?: string; cause?: unknown };
      one;
      one = one.cause as typeof one
    )
      parts.push(`${one.code ?? ''} ${one.message ?? String(one)}`);
    return parts.join(' | ');
  }
};

/**
 * What RESTATE-1 will do with goods that a booking or a hold keeps, which no
 * press can do yet: at one place, one off under the old number and one on under
 * the new. Written past every door, for a test alone.
 */
export async function restatedByHand(
  pool: pg.Pool,
  item: string,
  place: string,
  from: string | null,
  to: string | null,
  quantity = '1',
): Promise<void> {
  const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage(tenant_id,environment_id) AS plan FROM platform.active_release_pointers LIMIT 1',
  );
  const movement = rows[0]!.plan.entities.find((e) => e.factStorage)!;
  const column = (name: string) =>
    movement.columns.find((x) =>
      x.canonicalFieldId?.endsWith(`:field.inventory_movement_${name}`),
    )!.physicalName;
  const c = {
    itemId: column('item_id'),
    locationId: column('location_id'),
    sourceId: column('source_id'),
    quantityDelta: column('quantity_delta'),
    recordedAt: column('recorded_at'),
    effectiveAt: column('effective_at'),
  };
  const number = column('tracking_number');
  const table = `north_star_module."${movement.physicalTableName}"`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    const { rows: kept } = await client.query<{ names: string[] }>(
      "SELECT array_agg(attname::text) AS names FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''",
      [table],
    );
    const names = kept[0]!.names;
    for (const [as, sign] of [
      [from, '-'],
      [to, ''],
    ] as const) {
      const done = await client.query(
        `INSERT INTO ${table}(${names.map((one) => `"${one}"`).join(',')})
         SELECT ${names
           .map((one) =>
             one === 'record_id'
               ? 'gen_random_uuid()'
               : one === number
                 ? '$3::text'
                 : one === c.sourceId
                   ? 'gen_random_uuid()::text'
                   : one === c.quantityDelta
                     ? '$4::numeric'
                     : one === c.recordedAt || one === c.effectiveAt
                       ? "date_trunc('milliseconds',clock_timestamp())"
                       : `m."${one}"`,
           )
           .join(',')} FROM ${table} m
          WHERE m."${c.itemId}"::text=$1 AND m."${c.locationId}"::text=$2 LIMIT 1`,
        [item, place, as, sign + quantity],
      );
      assert.equal(done.rowCount, 1, 'nothing of it ever moved there');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Two own companies more, each with stock and without books. */
export const VAN = '20000000-0000-4000-8000-000000000001';
export const HUT = 'd0000000-0000-4000-8000-000000000001';
export async function ownCompany(
  world: Pick<AgentWorld, 'invoke'>,
  pool: pg.Pool,
  { tenantId, environmentId }: Scope,
  company: string,
  name: string,
): Promise<void> {
  const ns = 'northstar.app:';
  const made = await world.invoke('legal_entity_create', {
    recordId: company,
    relations: {},
    values: {
      [`${ns}field.legal_entity_name`]: name,
      [`${ns}field.legal_entity_code`]: name.toUpperCase(),
      [`${ns}field.legal_entity_is_default`]: false,
      [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
    },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  const s = COMPOSED_APPLICATION_INVENTORY_SCOPE;
  await pool.query(
    `SELECT platform.provision_inventory_scope($1,$2,$3,$4,$5,$6,$7,
       (SELECT contract_release_root FROM platform.inventory_posting_configurations LIMIT 1),
       $8::smallint,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
    [
      tenantId,
      environmentId,
      company,
      name.toUpperCase(),
      name,
      s.timeZone,
      s.businessDayBoundary,
      s.configurationVersion,
      s.negativeStock,
      s.maximumBackdateDays,
      s.adjustmentReasonRequirement,
      s.transferReasonRequirement,
      s.countReasonRequirement,
      s.correctionReasonRequirement,
      s.rebaselineReasonRequirement,
      s.adjustmentApprovalThreshold,
      s.transferApprovalThreshold,
      s.countApprovalThreshold,
      s.correctionApprovalThreshold,
      s.rebaselineApprovalThreshold,
    ],
  );
}

/** Pieces of an item in one company, added up from the movements themselves. */
export async function onHandIn(
  pool: pg.Pool,
  company: string,
  item: string,
): Promise<number> {
  const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage(tenant_id,environment_id) AS plan FROM platform.active_release_pointers LIMIT 1',
  );
  const movement = rows[0]!.plan.entities.find((e) => e.factStorage)!;
  const column = (name: string) =>
    movement.columns.find((c) =>
      c.canonicalFieldId?.endsWith(`:field.inventory_movement_${name}`),
    )!.physicalName;
  const held = await pool.query<{ n: string }>(
    `SELECT coalesce(sum("${column('quantity_delta')}"),0)::text AS n FROM north_star_module."${movement.physicalTableName}"
      WHERE "${movement.legalEntity!.column}"=$1 AND "${column('item_id')}"::text=$2`,
    [company, item],
  );
  return Number(held.rows[0]!.n);
}

/** What one company has of an item: its pieces under each number. */
export async function numbersIn(
  pool: pg.Pool,
  company: string,
  item: string,
): Promise<Readonly<Record<string, number>>> {
  const { rows } = await pool.query<{ plan: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage(tenant_id,environment_id) AS plan FROM platform.active_release_pointers WHERE release_id IS NOT NULL LIMIT 1',
  );
  const movement = rows[0]!.plan.entities.find((e) => e.factStorage)!;
  const column = (name: string) =>
    movement.columns.find((c) =>
      c.canonicalFieldId?.endsWith(`:field.inventory_movement_${name}`),
    )!.physicalName;
  const [number, quantity] = [
    column('tracking_number'),
    column('quantity_delta'),
  ];
  const held = await pool.query<{ n: string; q: number }>(
    `SELECT coalesce("${number}",'-') AS n,sum("${quantity}")::float8 AS q FROM north_star_module."${movement.physicalTableName}"
      WHERE "${movement.legalEntity!.column}"=$1 AND "${column('item_id')}"::text=$2 GROUP BY 1 HAVING sum("${quantity}")<>0 ORDER BY 1`,
    [company, item],
  );
  return Object.fromEntries(held.rows.map(({ n, q }) => [n, q]));
}
