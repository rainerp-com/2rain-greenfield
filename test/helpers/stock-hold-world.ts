import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient, PoolConfig } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  STOCK_COLUMNS as C,
  STOCK_HOLDS_SOURCE,
  STOCK_TRACE_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
} from '../../packages/customization/src/index.js';
import type { StepPress } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { placeButtons } from './as-saved.js';
import { openDailyStock } from './daily-stock-world.js';
import { engineGateway, N, placedButton } from './engine-press.js';
import { finishDesign, finishSteps } from './finish-world.js';
import { rentalApplication } from './line-totals-fixture.js';
import { numbersManySteps } from './numbers-many-world.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  field,
  JOB,
  SENT,
  withGoodsBack,
  type Json,
} from './part-for-record-designs.js';
import { partForRecordStepsOf } from './part-for-record-world.js';
import { readSourceView, readyList } from './source-lists.js';

/**
 * LOT-TRACE-1: a business whose own record types take numbered goods, finish
 * numbered goods and are for customers. No code names one of them. Its two
 * lists and its buttons are what Customize drafts.
 */
export const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));
export const TRACE_LIST = `${N}surface.custom_follow_a_number_list`;
export const HOLDS_LIST = `${N}surface.custom_held_stock_list`;

export const holdDesign = (): Json => {
  const authored = [STOCK_TRACE_SOURCE, STOCK_HOLDS_SOURCE].reduce<Json>(
    (design, source) => changed(design, readyList(source)(design) as never),
    withGoodsBack(finishDesign()),
  );
  placeButtons(
    ['item', 'holdStock'],
    ['location', 'holdStock'],
    [JOB, 'holdStock'],
  )(authored as never);
  return authored;
};

export const MARKS = {
  hold: 'holds_stock',
  release: 'releases_stock',
} as const;
/** A role of the company with these ticks alone, given to somebody. */
export async function tickHolds(
  pool: Pool,
  [tenant, environment]: readonly string[],
  principal: string,
  company: string,
  ...ticks: readonly (keyof typeof MARKS)[]
): Promise<string> {
  const role = randomUUID();
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3::uuid,$4)',
    [tenant, environment, role, `holds-${role.slice(0, 8)}`],
  );
  for (const tick of ticks)
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       VALUES ($1,$2,$3,'northstar.roles:permission.'||$4::text,'northstar.roles:scope.'||$4::text)`,
      [tenant, environment, role, MARKS[tick]],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
    [tenant, environment, principal, role, company],
  );
  return role;
}

export async function holdWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
) {
  const authored = holdDesign();
  const app = await startComposedApplication({
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
    port: 0,
    compiledApplication: rentalApplication(
      authored as never,
      customPermissionBindings(authored),
    ),
  });
  const w = await numbersManySteps(
    await finishSteps(
      await partForRecordStepsOf(app.runtime as never, connection, pool),
      pool,
    ),
    pool,
  );
  await w.books.enable(`${N}operation.${SENT}_action_move_goods`);
  const as = (actor: DemoActor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
  });
  const principalOf = (actor: DemoActor) =>
    app.runtime.entry.run(as(actor), (view) =>
      Promise.resolve(view.principalId),
    );
  /** Goods from the supplier, each line with its number; the arrival. */
  const bought = async (
    entries: readonly {
      readonly item: string;
      readonly quantity: string;
      readonly cost: string;
      readonly number?: string;
      readonly at?: string;
    }[],
  ) => {
    const order = await w.order(
      'Shelf',
      entries.map(({ item, quantity, cost }) => ({
        item,
        quantity,
        rate: cost,
      })),
    );
    const { recordId } = await w.world.create(
      ARRIVAL,
      {
        name: 'Truck',
        currency: 'CAD',
        received_at: {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: `${companyDay(-1)}T12:00`,
        },
      },
      { source: order.recordId, location: w.main },
    );
    for (const [k, entry] of entries.entries())
      await w.world.create(
        `${ARRIVAL}_lines`,
        {
          line_number: String(k + 1),
          description: 'Entry',
          arrived: entry.quantity,
          unit: 'EA',
          unit_cost: entry.cost,
          ...(entry.number && { lot_or_serial: entry.number }),
        },
        {
          parent: recordId,
          product: entry.item,
          origin: order.lines[k]!,
          stock_location: entry.at ?? w.main,
        },
      );
    await w.move(ARRIVAL, recordId, 'mark_ready');
    await w.receive(recordId);
    return { recordId, orderLines: order.lines };
  };
  /** An open job, for a customer, that needs these goods and makes others. */
  const wanted = async (
    name: string,
    customer: string,
    parts: readonly (readonly [string, string])[],
    makes?: readonly [item: string, count: string],
  ) => {
    const { recordId } = await w.world.create(
      JOB,
      { name, ...(makes && { how_many: makes[1] }) },
      { customer, location: w.main, ...(makes && { makes: makes[0] }) },
    );
    const lines: string[] = [];
    for (const [k, [product, needed]] of parts.entries())
      lines.push(
        (
          await w.world.create(
            `${JOB}_lines`,
            { line_number: String(k + 1), description: 'Part', needed },
            { parent: recordId, product },
          )
        ).recordId,
      );
    await w.move(JOB, recordId, 'open');
    return { recordId, lines };
  };
  /** A slip for exactly these numbers, not yet confirmed. */
  const slipOf = async (
    { recordId, lines }: Awaited<ReturnType<typeof wanted>>,
    ...taken: readonly (readonly [
      line: number,
      quantity: string,
      number?: string,
    ])[]
  ) =>
    w.succeeded(
      await w.press(STOCK.takeOperationId, {
        recordId,
        quantities: taken.map(([line, quantity, trackingNumber]) => ({
          lineId: lines[line]!,
          quantity,
          ...(trackingNumber && { trackingNumber }),
        })),
      }),
    ).recordId;
  const partner = (number: string, name: string) =>
    w.made('party', { number, name, contact_summary: 'Agreed terms' });

  const list = (
    surface: string,
    label: string,
    typed = '',
    actor: DemoActor = 'manager',
    company: string = COMPANY,
  ) =>
    app.runtime.entry.run(as(actor), (view) =>
      readSourceView(
        app.runtime.queryGateway,
        view as never,
        surface,
        label,
        company,
        100,
        typed,
      ),
    );
  /** The trace of a number, a line each: "forward 1 went 3 CAN C-1 → Kay". */
  const follow = async (number: string, actor?: DemoActor) => {
    const { rows, ...rest } = await list(
      TRACE_LIST,
      'Everything',
      number,
      actor,
    );
    return {
      ...rest,
      rows,
      said: rows.map(({ values: v }) =>
        [
          v[C.way],
          v[C.step],
          v[C.happened],
          v[C.quantity] ?? '-',
          v[C.itemName],
          v[C.number] ?? '-',
          v[C.forName] ?? '-',
          v[C.partnerName] ?? '-',
        ].join(' | '),
      ),
    };
  };
  const gateway = engineGateway(app.runtime);
  /** A button as a person presses it: filled in, read, and the yes. */
  const pressing = async (
    press: StepPress,
    answers: Readonly<Record<string, string>>,
    actor: DemoActor = 'manager',
    key: string = randomUUID(),
  ) =>
    app.runtime.entry.run(as(actor), async (view) => {
      const seen = await gateway.read(view, press, answers);
      return {
        seen,
        yes: () =>
          seen?.kind === 'review'
            ? app.runtime.entry.run(as(actor), (again) =>
                gateway.agree(again, press, answers, seen, key),
              )
            : Promise.resolve(seen),
      };
    });
  const onRow = (
    act: 'holdTraced' | 'releaseStock',
    rowId: string,
    company: string = COMPANY,
  ): StepPress => ({
    surfaceId: act === 'holdTraced' ? TRACE_LIST : HOLDS_LIST,
    actionId: rowButton(act),
    company,
    recordId: null,
    rowId,
  });
  const rowButton = (act: string) => {
    const surface = (
      authored.surfaces as {
        surfaceId: string;
        popupActions?: { actionId: string; target: { action?: string } }[];
      }[]
    ).find(({ popupActions }) =>
      popupActions?.some(({ target }) => target.action === act),
    );
    return surface!.popupActions!.find(({ target }) => target.action === act)!
      .actionId;
  };
  const onRecord = (type: string, recordId: string): StepPress => ({
    surfaceId: `${N}surface.${type}_detail`,
    actionId: placedButton('holdStock', type, 'detail'),
    company: COMPANY,
    recordId,
    rowId: null,
  });
  const done = async (
    press: StepPress,
    answers: Readonly<Record<string, string>>,
    actor?: DemoActor,
    key?: string,
  ) => {
    const { yes } = await pressing(press, answers, actor, key);
    const answer = await yes();
    assert.equal(answer?.kind, 'done', JSON.stringify(answer));
    return answer;
  };
  return {
    ...w,
    app,
    as,
    principalOf,
    bought,
    wanted,
    slipOf,
    partner,
    list,
    follow,
    pressing,
    done,
    onRow,
    onRecord,
    openHolds: (opened = true) =>
      openDailyStock(
        pool,
        { tenantId: w.scope[0]!, environmentId: w.scope[1]! },
        ['stockHold'],
        opened,
      ),
    close: () => app.close(),
  };
}
export type HoldWorld = Awaited<ReturnType<typeof holdWorld>>;

const MOVED = (local: string) => field(`inventory_movement_${local}`);
/** Copies of rows `o`, each with these changes, without what the database works
 * out by itself. */
const copied = async (db: PoolClient, name: string, changes: string) => {
  const { rows } = await db.query<{ names: string }>(
    "SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' AND attidentity=''",
    [name],
  );
  const { names } = rows[0]!;
  return `INSERT INTO ${name}(${names}) SELECT ${names
    .split(',')
    .map((one) => `(made).${one}`)
    .join(
      ',',
    )} FROM (SELECT jsonb_populate_record(NULL::${name},to_jsonb(o)||jsonb_build_object(${changes})) AS made`;
};
/** FIXTURE: `count` more jobs like this one, each a second before the last:
 * the record, its movements with their facts, and what was finished, under a
 * number of its own (F-1, F-2, ...). Its triggers are off: only what a trace
 * reads is written. */
export async function clonedJobs(
  w: Pick<HoldWorld, 'table'>,
  db: PoolClient,
  job: string,
  count: number,
) {
  const jobs = w.table(entity(JOB)).name;
  const { name, column } = w.table(entity('inventory_movement'));
  await db.query(
    'CREATE TEMP TABLE jobs_made ON COMMIT DROP AS SELECT k,gen_random_uuid() AS id,gen_random_uuid() AS paper FROM generate_series(1,$1::int) k',
    [count],
  );
  await db.query(
    `CREATE TEMP TABLE moves_made ON COMMIT DROP AS
       SELECT j.*,f.movement_id AS was,gen_random_uuid() AS move FROM jobs_made j
         JOIN platform.inventory_movement_facts f ON f.cost_object_record_id=$1`,
    [job],
  );
  await db.query(
    `${await copied(db, jobs, "'record_id',j.id")} FROM ${jobs} o,jobs_made j WHERE o.record_id=$1) x`,
    [job],
  );
  await db.query(
    `${await copied(
      db,
      name,
      `'record_id',n.move,
         '${column(MOVED('effective_at'))}',o."${column(MOVED('effective_at'))}"-n.k*interval '1 second',
         'business_period',north_star_internal.inventory_business_period(o.tenant_id,o."${column(MOVED('effective_at'))}"-n.k*interval '1 second'),
         '${column(MOVED('tracking_number'))}',CASE WHEN o."${column(MOVED('tracking_number'))}"='F-0' THEN 'F-'||n.k ELSE o."${column(MOVED('tracking_number'))}" END`,
    )} FROM ${name} o JOIN moves_made n ON n.was=o.record_id) x`,
  );
  // One paper for the parts of a job, and one for what it finished.
  await db.query(
    `${await copied(
      db,
      'platform.inventory_movement_facts',
      `'movement_id',n.move,'cost_object_record_id',n.id,
         'transaction_id',CASE WHEN o.effect='receive' THEN n.paper ELSE n.id END,
         'effective_at',o.effective_at-n.k*interval '1 second'`,
    )} FROM platform.inventory_movement_facts o JOIN moves_made n ON n.was=o.movement_id) x`,
  );
  await db.query(
    `${await copied(
      db,
      'platform.stock_finishes',
      "'movement_id',n.move,'order_record_id',n.id,'transaction_id',n.paper",
    )} FROM platform.stock_finishes o JOIN moves_made n ON n.was=o.movement_id) x`,
  );
}
/** FIXTURE: the first movement of these goods `count` times more, a day before
 * it, as if they had only been carried from place to place. */
export async function carried(
  w: Pick<HoldWorld, 'table'>,
  db: PoolClient,
  item: string,
  count: number,
) {
  const { name, column } = w.table(entity('inventory_movement'));
  const role = `"${column(MOVED('posting_role'))}"`;
  const at = `"${column(MOVED('effective_at'))}"`;
  await db.query(
    `${await copied(
      db,
      name,
      `'record_id',gen_random_uuid(),
         '${column(MOVED('effective_at'))}',o.${at}-interval '1 day'-k*interval '1 millisecond',
         'business_period',north_star_internal.inventory_business_period(o.tenant_id,o.${at}-interval '1 day'-k*interval '1 millisecond'),
         '${column(MOVED('posting_role'))}',regexp_replace(o.${role}::text,'_role_.*$','_role_transfer')`,
    )} FROM (SELECT * FROM ${name} WHERE "${column(MOVED('item_id'))}"::text=$1 ORDER BY ${at} LIMIT 1) o,generate_series(1,$2::int) k) x`,
    [item, count],
  );
}

/** Holds and lets go as this person, through the functions the app calls: for a
 * world that has no list and no button. The part is open and both ticks are on. */
export async function holdsBy(
  pool: Pool,
  who: {
    readonly tenant: string;
    readonly environment: string;
    readonly principal: string;
    readonly company?: string;
  },
) {
  const { tenant, environment, principal, company = COMPANY } = who;
  await tickHolds(
    pool,
    [tenant, environment],
    principal,
    company,
    'hold',
    'release',
  );
  await openDailyStock(pool, { tenantId: tenant, environmentId: environment }, [
    'stockHold',
  ]);
  const call = async (sql: string, values: unknown[]) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SET LOCAL ROLE north_star_runtime');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        [tenant, environment, principal],
      );
      await db.query(sql, values);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  return {
    hold: (
      what:
        | { readonly item: string; readonly lot: string }
        | { readonly place: string },
      supplier = false,
    ) =>
      call('SELECT platform.stock_hold_set($1,$2,$3,$4,$5,$6)', [
        company,
        'lot' in what ? JSON.stringify([what]) : '[]',
        'place' in what ? what.place : null,
        supplier,
        'Cracked seals',
        randomUUID(),
      ]),
    release: async () => {
      const { rows } = await pool.query<{ id: string }>(
        'SELECT hold_id::text AS id FROM platform.stock_holds h WHERE company_id=$1 AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)',
        [company],
      );
      if (rows.length)
        await call('SELECT platform.stock_hold_release($1,$2,$3,$4)', [
          company,
          rows.map(({ id }) => id),
          'Tested, it is good',
          randomUUID(),
        ]);
    },
  };
}
/** What anything that takes held stock answers. */
export const HELD =
  /is held since \d{4}-\d{2}-\d{2}: “Cracked seals”\. Nothing was taken\./u;
