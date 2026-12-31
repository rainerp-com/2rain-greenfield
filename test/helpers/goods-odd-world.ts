/**
 * GOODS-ODD-1: `finish-world`'s business, whose own record types take goods from
 * stock. The ready list and the three buttons are what Customize drafts; no code
 * names one of the types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import {
  STOCK_COLUMNS as C,
  STOCK_USED_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  customPermissionBindings,
  deriveLineStockIds,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import type { StepPress } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { placeButtons } from './as-saved.js';
import { layoutOf } from './fill-form-fixture.js';
import { engineGateway, N, placedButton } from './engine-press.js';
import { finishDesign, finishSteps } from './finish-world.js';
import { rentalApplication } from './line-totals-fixture.js';
import { changed, entity, JOB, type Json } from './part-for-record-designs.js';
import { partForRecordStepsOf } from './part-for-record-world.js';
import { readSourceView, readyList } from './source-lists.js';

export const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));
export const USED_LIST = `${N}surface.custom_goods_used_on_records_list`;
export const MARKS = {
  beyond: 'uses_beyond',
  cost: 'sets_work_cost',
} as const;

/** On the page of a job, both costs of what was used on it, side by side. */
const onItsPage = (authored: Json) => {
  const page = `${N}surface.${JOB}_detail`;
  const known = knownForPages(
    authored,
    engineCatalogue(authored),
  )((authored.surfaces as Json[]).find((one) => one.surfaceId === page)!);
  return layoutCommand(
    { ...layoutOf(authored, page, 'detail'), known },
    {
      action: 'addPart',
      part: {
        label: 'Goods used',
        entries: [
          {
            source: STOCK_USED_SOURCE,
            show: 'table',
            columns: [
              C.title,
              C.quantity,
              C.usedHow,
              C.booksCost,
              C.recordCost,
              C.reason,
            ].map((columnId) => ({ columnId })),
          },
        ],
      },
    },
  );
};

export const oddDesign = (from: Json = finishDesign()): Json => {
  const listed = changed(from, readyList(STOCK_USED_SOURCE)(from) as never);
  placeButtons([JOB, 'useBeyond'])(listed as never);
  return changed(listed, onItsPage(listed) as never);
};

/** A role of the company with these ticks alone, given to somebody. */
export async function tick(
  pool: Pool,
  [tenant, environment]: readonly string[],
  principal: string,
  company: string,
  ...ticks: readonly (keyof typeof MARKS)[]
): Promise<string> {
  const role = randomUUID();
  await pool.query(
    'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3::uuid,$4)',
    [tenant, environment, role, `odd-${role.slice(0, 8)}`],
  );
  for (const one of ticks)
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       VALUES ($1,$2,$3,'northstar.roles:permission.'||$4::text,'northstar.roles:scope.'||$4::text)`,
      [tenant, environment, role, MARKS[one]],
    );
  await pool.query(
    'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
    [tenant, environment, principal, role, company],
  );
  return role;
}

export async function oddWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored: Json = oddDesign(),
) {
  const app = await startComposedApplication({
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
    port: 0,
    compiledApplication: rentalApplication(
      authored as never,
      customPermissionBindings(authored),
    ),
  });
  const w = await finishSteps(
    await partForRecordStepsOf(app.runtime as never, connection, pool),
    pool,
  );
  return {
    ...(await oddSteps(w, app.runtime, pool, authored)),
    app,
    close: () => app.close(),
  };
}

/** What a person does with goods used on a record, in a business that runs. */
export async function oddSteps<
  World extends Awaited<
    ReturnType<
      typeof finishSteps<Awaited<ReturnType<typeof partForRecordStepsOf>>>
    >
  >,
>(
  w: World,
  runtime: Awaited<ReturnType<typeof startComposedApplication>>['runtime'],
  pool: Pool,
  authored: Json,
) {
  const as = (actor: DemoActor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
  });
  const principalOf = (actor: DemoActor) =>
    runtime.entry.run(as(actor), (view) => Promise.resolve(view.principalId));
  const open = async (opened: boolean, ...kinds: readonly string[]) => {
    await pool.query(
      "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101') ON CONFLICT DO NOTHING",
      w.scope.slice(0, 2),
    );
    await recordStaffKinds(
      pool,
      { tenantId: w.scope[0]!, environmentId: w.scope[1]! } as never,
      opened,
      { kinds, ruling: 'test ruling: the owner on goods used' },
    );
  };
  const gateway = engineGateway(runtime);
  const pressing = async (
    press: StepPress,
    answers: Readonly<Record<string, string>>,
    actor: DemoActor = 'manager',
    key: string = randomUUID(),
  ) =>
    runtime.entry.run(as(actor), async (view) => {
      const seen = await gateway.read(view, press, answers);
      return {
        seen,
        yes: () =>
          seen?.kind === 'review'
            ? runtime.entry.run(as(actor), (again) =>
                gateway.agree(again, press, answers, seen, key),
              )
            : Promise.resolve(seen),
      };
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
  const rowButton = (act: string) =>
    (
      authored.surfaces as {
        surfaceId: string;
        popupActions?: { actionId: string; target: { action?: string } }[];
      }[]
    )
      .find(({ surfaceId }) => surfaceId === USED_LIST)!
      .popupActions!.find(({ target }) => target.action === act)!.actionId;
  const onRow = (
    act: 'settleBeyond' | 'sayWorkCost',
    rowId: string,
    company: string = COMPANY,
  ): StepPress => ({
    surfaceId: USED_LIST,
    actionId: rowButton(act),
    company,
    recordId: null,
    rowId,
  });
  const onJob = (recordId: string, company: string = COMPANY): StepPress => ({
    surfaceId: `${N}surface.${JOB}_detail`,
    actionId: placedButton('useBeyond', JOB, 'detail'),
    company,
    recordId,
    rowId: null,
  });
  const list = (
    label = 'Everything',
    actor: DemoActor = 'manager',
    company: string = COMPANY,
  ) =>
    runtime.entry.run(as(actor), (view) =>
      readSourceView(
        runtime.queryGateway,
        view as never,
        USED_LIST,
        label,
        company,
        100,
        '',
      ),
    );
  /** The rows of one record: "3 stock 12.00 12.00". */
  const used = async (job: string, actor?: DemoActor) => {
    const { rows } = await list('Everything', actor);
    return rows
      .filter(({ values: v }) =>
        String(v[C.forRecord] ?? '').endsWith(` ${job}`),
      )
      .map(({ rowId, values: v }) => ({
        rowId,
        said: [
          v[C.quantity],
          v[C.usedHow],
          v[C.booksCost] ?? '-',
          v[C.recordCost] ?? '-',
        ].join(' '),
        reason: v[C.reason],
      }))
      .sort((a, b) => (a.said < b.said ? -1 : 1));
  };
  /** On hand of an item, all places. */
  const onHand = async (item: string) =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT coalesce(sum(quantity_delta),0)::text AS n FROM platform.inventory_movement_facts WHERE item_id=$1',
          [item],
        )
      ).rows[0]!.n,
    );
  /** Every ledger entry and every movement there is, counted. */
  const booked = async () =>
    (
      await pool.query<{ entries: string; movements: string }>(
        'SELECT (SELECT count(*) FROM platform.ledger_entries)::text AS entries,(SELECT count(*) FROM platform.inventory_movement_facts)::text AS movements',
      )
    ).rows[0]!;
  return {
    ...w,
    as,
    principalOf,
    open,
    pressing,
    done,
    onRow,
    onJob,
    list,
    used,
    onHand,
    booked,
  };
}
export type OddWorld = Awaited<ReturnType<typeof oddWorld>>;
