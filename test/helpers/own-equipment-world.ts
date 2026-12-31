/**
 * MADE-COST-1: a business that makes carts, keeps them in stock and lets its
 * own ones out on visits (the fleet of stock-finish-fleet.test.ts), with the
 * two acts of own equipment on the unit's page and an asset register.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  draftSlotStock,
  draftStockedBooking,
  slotStockTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineGateway } from './engine-press.js';
import { finishBase, finishChange, finishWorld } from './finish-world.js';
import { changed, type Json, ns } from './part-for-record-designs.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { unitStockWorld } from './unit-stock-world.js';

export const UNIT = 'custom_equipment';
type Act = 'becomeEquipment' | 'backToStock';

/** The design, and what its two buttons are called in it. */
export function ownEquipmentDesign(
  more: (design: Json) => Json = (one) => one,
  /** What it added to its jobs once it made things. */
  last: (design: Json) => Json = (one) => one,
) {
  const base = more(finishBase());
  const making = last(changed(base, finishChange(base)));
  const booking = draftStockedBooking(making, 'Visit', {
    record: 'Equipment',
    itemLink: 'Stock item',
    homeLink: 'Available at',
    outLink: 'Out at',
  });
  assert.ok(booking);
  // The company lets the place of a unit change on a saved record.
  const [role] = slotStockTargets(changed(making, booking));
  let design: Json = changed(making, {
    kind: 'changeSet',
    patches: [
      ...(booking as unknown as { patches: readonly CustomizationPatch[] })
        .patches,
      ...draftSlotStock([role!], {
        action: 'linkStock',
        slotId: role!.slotId,
        item: `${ns}relation.${UNIT}_stock_item`,
        location: `${ns}relation.${UNIT}_available_at`,
        outLocation: `${ns}relation.${UNIT}_out_at`,
        placeChanges: true,
      }),
    ],
  });
  const put = (kind: Act) => {
    const option = allPopupOptions(design as unknown as LayoutDefinition).find(
      (one) =>
        one.surface === `${ns}surface.${UNIT}_detail` &&
        one.engine?.kind === kind,
    );
    assert.ok(option, `${kind} is not offered on what stands for a unit`);
    const made = popupCommand([option], {
      option: popupOptionId(option),
      inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
      label: kind,
    });
    // The same design every time it is made: a button's ID is drawn by chance.
    let n = 0;
    const fixed = JSON.parse(
      JSON.stringify(made).replaceAll(
        /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu,
        () =>
          `00000000-0000-4000-8000-${kind === 'backToStock' ? '1' : '2'}${String((n += 1)).padStart(11, '0')}`,
      ),
    ) as typeof made;
    design = changed(design, fixed);
    return fixed.actionId;
  };
  const buttons = {
    becomeEquipment: put('becomeEquipment'),
    backToStock: put('backToStock'),
  };
  return { design, buttons };
}

export async function ownEquipmentWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  /** What else the company set up before. */
  more?: (design: Json) => Json,
  {
    last,
    start = finishWorld,
  }: {
    readonly last?: (design: Json) => Json;
    /** A world of more than finished goods, over the same design. */
    readonly start?: typeof finishWorld;
  } = {},
) {
  const { design, buttons } = ownEquipmentDesign(more, last);
  const w = await start(slug, connection, pool, design);
  const [tenant, environment, company] = w.scope as [string, string, string];
  const scope = { tenantId: tenant, environmentId: environment };
  await switchStockTracking(
    pool,
    scope,
    await seatStaffAccount(pool, scope, 'staff-owner'),
    COMPANY,
  );
  const account = async (code: string, role: string, label: string) => {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$7)',
      [
        tenant,
        environment,
        company,
        id,
        code,
        `northstar.ledger:role.${role}`,
        label,
      ],
    );
    return id;
  };
  // Bills that name no account keep going to the one they went to.
  await pool.query(
    `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
       SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
        WHERE tenant_id=$1 AND account_code='6000' ON CONFLICT DO NOTHING`,
    [tenant],
  );
  await account('1500', 'fixed_asset', 'Equipment');
  const worn = await account('1590', 'accumulated_depreciation', 'Worn');
  const wear = await account('6300', 'expense', 'Depreciation');
  const sold = await account('7900', 'other_expense', 'Sold equipment');
  const manager = await w.runtime.entry.run(w.manager, (view) =>
    Promise.resolve(view.principalId),
  );
  await pool.query(
    `INSERT INTO platform.fixed_asset_account_settings(tenant_id,environment_id,company_id,version,accumulated_account_id,expense_account_id,disposal_account_id,set_by,set_at,invocation_id)
       VALUES ($1,$2,$3,1,$4,$5,$6,$7,now(),gen_random_uuid())`,
    [tenant, environment, company, worn, wear, sold, manager],
  );
  for (const name of ['configure', 'depreciate', 'dispose'])
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$2,'northstar.ledger:capability.fixed_assets' FROM platform.current_policy_memberships
          WHERE tenant_id=$1 AND principal_id=$3 AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
      [tenant, `northstar.ledger:permission.assets_${name}`, manager],
    );

  const gateway = engineGateway(w.runtime as never);
  const pressOf = (act: Act, unit: string) => ({
    surfaceId: `${ns}surface.${UNIT}_detail`,
    actionId: buttons[act],
    company: COMPANY as string,
    recordId: unit,
    rowId: null,
  });
  const read = async (
    act: Act,
    unit: string,
    values: Readonly<Record<string, string>> | null,
  ) => {
    const press = pressOf(act, unit);
    const seen = await w.runtime.entry.run(w.manager, (view) =>
      gateway.read(view as never, press, values),
    );
    return {
      seen,
      text: JSON.stringify(seen),
      done: () => {
        assert.ok(seen?.kind === 'review', JSON.stringify(seen).slice(0, 900));
        return w.runtime.entry.run(w.manager, (view) =>
          gateway.agree(view as never, press, values ?? {}, seen as never),
        );
      },
    };
  };
  const agreed = async (...given: Parameters<typeof read>) => {
    const one = await read(...given);
    const answer = await one.done();
    assert.equal(answer?.kind, 'done', JSON.stringify(answer).slice(0, 900));
    return one.text;
  };
  const register = async (unit: string) =>
    (
      await pool.query<{
        asset: string;
        cost: string;
        gone: string | null;
        withdrawn: boolean;
        name: string;
      }>(
        `SELECT a.asset_id::text AS asset,a.cost::text,a.disposed_on::text AS gone,a.withdrawn_at IS NOT NULL AS withdrawn,n.description AS name
           FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id)
          WHERE a.record_id=$1 ORDER BY n.asset_number`,
        [unit],
      )
    ).rows;
  /** So many months ago it became equipment, as if the time had gone by. */
  const monthsAgo = async (unit: string, months: number) => {
    const db = await pool.connect();
    try {
      await db.query("SET session_replication_role='replica'");
      await db.query(
        `UPDATE platform.fixed_assets SET in_service=(date_trunc('month',in_service)-make_interval(months=>$2))::date
          WHERE record_id=$1 AND disposed_on IS NULL AND withdrawn_at IS NULL`,
        [unit, months],
      );
    } finally {
      await db.query('RESET session_replication_role');
      db.release();
    }
  };
  /** The register's own run, month by month, up to the month before this one. */
  const wornUp = async (unit: string, each: number) => {
    const [asset] = (await register(unit)).slice(-1);
    const { rows } = await pool.query<{ month: string }>(
      `SELECT to_char(m,'YYYY-MM') AS month FROM platform.fixed_assets a,
         generate_series(date_trunc('month',a.in_service),date_trunc('month',now() AT TIME ZONE 'America/Edmonton')-interval '1 month',interval '1 month') m WHERE a.asset_id=$1 ORDER BY 1`,
      [asset!.asset],
    );
    for (const { month } of rows)
      await w.scoped((db) =>
        db.query('SELECT platform.fixed_asset_depreciate($1,$2,$3,$4)', [
          company,
          asset!.asset,
          month,
          each,
        ]),
      );
    return rows.length;
  };
  const u = await unitStockWorld(w.world as never, pool, {
    role: 'equipment',
    values: {},
  });
  /** "Kept at" of a saved unit, changed as its page does. */
  const keptAt = async (unit: string, target: string) => {
    const operationId = `${ns}operation.${UNIT}_available_at_change_place`;
    const input = {
      recordId: unit,
      expectedRevision: (await w.world.read(UNIT, unit)).revision,
      target,
    };
    const { entry, operationGateway, operationMediation } = w.runtime;
    const done = await entry.run(w.manager, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: operationMediation.issueConfirmationGrant(
            view,
            operationId,
            input,
          ),
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  };
  /** Pieces and units the program counts at each place, by the place. */
  const counted = async (item: string, number: string | null) =>
    w.scoped(async (db, release) => {
      const { rows } = await db.query<{ place: string; counts: string }>(
        `SELECT place::text,trim_scale(pieces)::text||' for '||units::text AS counts
           FROM north_star_internal.unit_place_counts($1,$2,$3,$4,$5,$6) WHERE pieces<>0 OR units<>0`,
        [tenant, environment, release, company, item, number],
      );
      return Object.fromEntries(rows.map((r) => [r.place, r.counts]));
    });
  return {
    ...w,
    u,
    keptAt,
    counted,
    read,
    agreed,
    register,
    monthsAgo,
    wornUp,
    buttons,
    offered: async (unit: string) =>
      (
        await w.runtime.entry.run(w.manager, (view) =>
          w.runtime.stepButtons.offered(view as never, {
            surfaceId: `${ns}surface.${UNIT}_detail`,
            company: COMPANY,
            recordId: unit,
          }),
        )
      ).map(({ actionId }) =>
        actionId === buttons.becomeEquipment
          ? 'becomeEquipment'
          : 'backToStock',
      ),
  };
}
