import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';
import { resultMarkSources } from '../../packages/customization/src/apply/declare-result-mark.js';
import {
  deriveLineStockIds,
  draftRecordAdditions,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { countBooks } from './count-books-world.js';
import { finishDesign, finishWorld, FINISHED, IDS } from './finish-world.js';
import { OUTSIDE } from './part-for-record-bills.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';

/**
 * SHOP-RESULT-2: the business of MAKE-STOCK-1 (parts taken for a job at cost, a
 * bill for work outside, later costs, finished goods, counts), whose owner keeps
 * its costs apart. A shop is only an example: a repair business has two shops,
 * a hire company its depots.
 */
export const SHOP = entity('custom_shop');
const link = (paper: string) =>
  relation(`${paper.startsWith('custom_') ? paper : `custom_${paper}`}_shop`);
export const PLACE_SHOP = link('location');
export const JOB_SHOP = link(JOB);
export const BILL_SHOP = link(OUTSIDE);
const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

/** What was taken for a job can come back in parts. */
function partsBack(design: Json): Json {
  const change = draftRecordAdditions(design, entity(JOB), {
    partReturns: true,
  });
  assert.ok(change, 'returns in parts are not offered');
  return changed(design, change);
}

/** `plain` leaves the kind out: the same lists and links, and nothing else. */
export function goodsMarksDesign(
  plain = false,
  base = partsBack(finishDesign()),
): Json {
  const linked = [
    {
      kind: 'addRecordType',
      label: 'Shop',
      companyOwnership: 'tenantShared',
      fields: [{ type: 'text', label: 'Name' }],
    },
    ...[entity('location'), entity(JOB), entity(OUTSIDE)].map((from) => ({
      kind: 'addLink',
      entity: from,
      label: 'Shop',
      target: SHOP,
    })),
  ].reduce<Json>((design, patch) => changed(design, patch), base);
  if (plain) return linked;
  const sources = resultMarkSources(linked).filter((s) => s.list === SHOP);
  assert.deepEqual(
    [...new Set(sources.map((s) => s.id))].sort(),
    [BILL_SHOP, JOB_SHOP, PLACE_SHOP].sort(),
  );
  return changed(linked, {
    kind: 'declareResultMark',
    entity: SHOP,
    name: 'Shop',
    sources: [...new Set(sources.map((s) => s.id))],
  });
}

/** Net debit of income and cost in cents by shop; `-` is not marked. After every
 * step all shops and what is not marked are the books, and no balance line has
 * a mark. */
export async function shopsInBooks(
  pool: Pool,
  names: Readonly<Record<string, string>>,
) {
  const { rows } = await pool.query<{ shop: string; net: string }>(
    `SELECT coalesce($2::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
            sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
       FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id AND r.role_class IN ('income','expense')
       LEFT JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
      WHERE l.company_id=$1 GROUP BY 1`,
    [
      COMPANY,
      JSON.stringify(
        Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k])),
      ),
    ],
  );
  const found = Object.fromEntries(
    rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]),
  );
  const [books] = (
    await pool.query<{ net: string; stray: string }>(
      `SELECT coalesce(sum(b.debit_total-b.credit_total),0)::text AS net,
              (SELECT count(*) FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
                WHERE l.company_id=$1 AND l.dimension_set_id IS NOT NULL AND r.role_class NOT IN ('income','expense'))::text AS stray
         FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
         JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
        WHERE b.company_id=$1`,
      [COMPANY],
    )
  ).rows;
  assert.equal(
    Object.values(found).reduce((sum, net) => sum + net, 0),
    Number(books!.net),
    'the shops and what is not marked are not the books',
  );
  assert.equal(books!.stray, '0', 'a balance line has a mark');
  return found;
}

export async function goodsMarksWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored: Json = goodsMarksDesign(),
) {
  const w = await finishWorld(slug, connection, pool, authored);
  const shop = async (name: string) => {
    const recordId = randomUUID();
    w.succeeded(
      await w.world.invoke('custom_shop_create', {
        recordId,
        values: { [`${ns}field.custom_shop_name`]: name },
        relations: {},
      }),
    );
    return recordId;
  };
  const names = {
    North: await shop('North'),
    South: await shop('South'),
  };
  const shops = w.table(SHOP);
  /** Which shop a stored record names, past every page. */
  const names_ = (type: string, record: string, to: string | null) =>
    pool.query(
      `UPDATE ${w.table(entity(type)).name} SET ${w.table(entity(type)).link(link(type))}=$2 WHERE record_id=$1`,
      [record, to],
    );
  const shelfOf = async (code: string, to: string | null) => {
    const place = await w.place(code);
    if (to !== null) await names_('location', place, to);
    return place;
  };
  const byShop = async () => {
    const found = await shopsInBooks(pool, names);
    // The stock account still holds what the goods are worth.
    for (const row of await w.reconciled())
      assert.deepEqual(row, { difference: '0', first: null });
    return found;
  };
  /** What one job holds, in cents, by shop. */
  const jobByShop = async (job: string) => {
    const { rows } = await pool.query<{ shop: string; net: string }>(
      `SELECT coalesce($2::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON s.set_id=l.dimension_set_id
        WHERE s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','recordId',$1::text)) GROUP BY 1`,
      [
        job,
        JSON.stringify(
          Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k])),
        ),
      ],
    );
    return Object.fromEntries(
      rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]),
    );
  };
  const slipLines = w.table(STOCK.slipLineEntityId);
  const backLines = w.table(entity('custom_jobs_lines_stock_return_lines'));
  const of = (type: string, name: string) =>
    relation(`custom_jobs_lines_stock_${type}_lines_${name}`);
  /** The lines of a slip lie at these places instead of the job's own. */
  const takeFrom = async (job: string, places: readonly string[]) => {
    const slip = await w.takeSlip(job);
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id AS id FROM ${slipLines.name} WHERE ${slipLines.link(of('slip', 'parent'))}=$1
        ORDER BY ${slipLines.column(field('custom_jobs_lines_stock_slip_lines_line_number'))}`,
      [slip],
    );
    assert.equal(rows.length, places.length);
    for (const [k, place] of places.entries())
      await pool.query(
        `UPDATE ${slipLines.name} SET ${slipLines.link(of('slip', 'location'))}=$2 WHERE record_id=$1`,
        [rows[k]!.id, place],
      );
    await w.confirmTake(slip);
    return slip;
  };
  /** `quantity` of the one line of a slip, put back. */
  const partBack = async (slip: string, quantity: string) => {
    const { recordId } = w.succeeded(
      await w.press(STOCK.putBackOperationId, {
        recordId: slip,
        sendAgain: false,
      }),
    );
    await pool.query(
      `UPDATE ${backLines.name} SET ${backLines.column(field('custom_jobs_lines_stock_return_lines_quantity'))}=$2
        WHERE ${backLines.link(of('return', 'parent'))}=$1`,
      [recordId, quantity],
    );
    await w.posted(STOCK.returnOperationId, recordId);
  };
  /** Goods bought onto one shelf: each item, how many, at what cost each. */
  const shelfAt = async (
    place: string,
    entries: readonly (readonly [item: string, count: string, cost: string])[],
  ) => {
    const order = await w.order(
      'Shelf',
      entries.map(([item, quantity, rate]) => ({ item, quantity, rate })),
    );
    const truck = await w.arrival(
      'Truck',
      order.recordId,
      entries.map(([item, quantity, cost], k) => ({
        item,
        quantity,
        cost,
        origin: order.lines[k]!,
        at: place,
      })),
    );
    await w.receive(truck);
    return truck;
  };
  /** An open job of `parts`, for a shop or for none. */
  const jobFor = async (
    name: string,
    to: string | null,
    parts: readonly (readonly [string, string])[],
  ) => {
    const { recordId } = await w.job(name, parts);
    if (to !== null) await names_(JOB, recordId, to);
    return recordId;
  };
  /** One account off, as it is when stock waits for its books. */
  const accountActive = (code: string, on: boolean) =>
    pool.query(
      'UPDATE platform.ledger_accounts SET active=$2 WHERE account_code=$1',
      [code, on],
    );
  /** What waited for the books is released today. */
  const release = (document: string) =>
    w.scoped((db) =>
      db.query(
        `SELECT north_star_internal.stock_release_hold($1,m.transaction_id,clock_timestamp())
           FROM (SELECT DISTINCT transaction_id FROM platform.inventory_movement_facts WHERE source_record_id=$2) m`,
        [COMPANY, document],
      ),
    );
  const setArchived = (id: string, archived: boolean) =>
    pool.query(
      `UPDATE ${shops.name} SET archived_at=${archived ? 'now()' : 'NULL'} WHERE record_id=$1`,
      [id],
    );
  /** The same person without the right to read the list of shops. */
  const withoutShopRead = async <T>(work: () => Promise<T>): Promise<T> => {
    const { rowCount } = await pool.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
      [`${ns}permission.custom_shop_read`],
    );
    assert.ok(rowCount, 'nobody could read shops to begin with');
    try {
      return await work();
    } finally {
      await pool.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
        [`${ns}permission.custom_shop_read`],
      );
    }
  };
  /** Counts and scrap, posted as their page posts them. */
  const counts = async () => {
    const c = await countBooks(
      {
        world: w.world,
        runtime: w.runtime,
        manager: w.manager,
        ns,
        location: w.main,
        pool,
      } as never,
      {
        scoped: w.scoped,
        account: (
          db: { query: typeof pool.query },
          id: string,
          code: string,
          role: string,
          active = true,
        ) =>
          db.query(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,$5)',
            [COMPANY, id, code, `northstar.ledger:role.${role}`, active],
          ),
      } as never,
    );
    await c.account();
    return c;
  };
  return {
    ...w,
    pool,
    shop,
    names,
    byShop,
    jobByShop,
    shelfOf,
    takeFrom,
    partBack,
    IDS,
    TAKE: STOCK.issueOperationId,
    shelfAt,
    jobFor,
    accountActive,
    release,
    setArchived,
    withoutShopRead,
    counts,
    /** Another shop for a place, a job or a bill. */
    belongs: names_,
    finishedType: FINISHED,
  };
}
export type GoodsMarksWorld = Awaited<ReturnType<typeof goodsMarksWorld>>;
