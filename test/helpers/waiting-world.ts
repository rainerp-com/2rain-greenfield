/**
 * SHOP-PLAN-3: the workshop and the bakery of `waiting-shop.ts` in one release
 * on PostgreSQL, with what a test does to them: make, press, edit and book, and
 * read the plan through the real gateway, grants and booking engine. All work
 * is “not before” a Monday two weeks ahead, whatever the time of the run.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  derivedStateFieldId,
  workDayAfter,
  type WorkPlanLine,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import type { WorkPlanRevision } from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { CivilCalendar } from '../../packages/canonical-model/src/civil-calendar.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { headers, timeWorld, type TimeWorld } from './time-clock-world.js';
import {
  BAKED,
  PAINTED,
  placeAfter,
  severalWaits,
  timePasses,
  waitingShop,
} from './waiting-shop.js';
import {
  applied,
  id,
  local,
  NS,
  type Row,
  type Shop,
} from './work-plan-shop.js';

export const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
export const workshop = waitingShop(base, PAINTED, severalWaits(PAINTED));
export const bakery = waitingShop(base, BAKED, {
  ...severalWaits(BAKED),
  ...timePasses(BAKED),
  ...placeAfter(BAKED),
});
export const H = 3600;
export const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
export const day = (n: number) => workDayAfter(MONDAY, n);

let shared: Promise<TimeWorld> | undefined;
export const world = (name = 'work-plan-waits') =>
  (shared ??= (async () => {
    const authored = structuredClone(
      applied(base, [...workshop.chain, ...bakery.chain]),
    );
    authored.package = base.package;
    return timeWorld(
      name,
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        authored,
        customPermissionBindings(authored),
      ),
    );
  })());

export async function make(
  w: TimeWorld,
  type: string,
  values: Row,
  links: Readonly<Record<string, string | undefined>> = {},
  company?: string,
) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`custom_${type}_create`, {
    recordId,
    ...(company ? { legalEntityId: company } : {}),
    values: Object.fromEntries(
      Object.entries(values).map(([k, v]) => [id('field', `${type}_${k}`), v]),
    ) as never,
    relations: Object.fromEntries(
      Object.entries(links).flatMap(([k, v]) =>
        v ? [[id('relation', `${type}_${k}`), v]] : [],
      ),
    ),
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
/** A machine or a place that is ready. */
export const thing = (
  w: TimeWorld,
  type: string,
  name: string,
  more: Row = {},
) =>
  make(w, type, {
    name,
    status: `${NS}:option.custom_${type}_status_ready`,
    ...more,
  });
export const revisionOf = async (
  w: TimeWorld,
  type: string,
  recordId: string,
) => Number((await w.world.read(`custom_${type}`, recordId)).revision);
export async function press(
  w: TimeWorld,
  type: string,
  action: string,
  recordId: string,
  revision?: number,
) {
  const done = await w.world.invoke(`custom_${type}_action_${action}`, {
    recordId,
    expectedRevision: revision ?? (await revisionOf(w, type, recordId)),
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
export interface Made {
  readonly on: string;
  readonly hours?: string;
  readonly after?: string;
  readonly into?: string;
  /** What its list “Pieces” names. */
  readonly pieces?: readonly string[];
  readonly quoted?: true;
  readonly company?: string;
  readonly more?: Row;
  readonly links?: Readonly<Record<string, string>>;
}
/** Work of either trade, not before Monday; agreed unless it is a quote. */
export async function work(w: TimeWorld, shop: Shop, name: string, made: Made) {
  const type = local(shop.work);
  const company = made.company ?? COMPANY;
  const recordId = await make(
    w,
    type,
    { name, not_before: MONDAY, hours_needed: made.hours ?? '1', ...made.more },
    {
      [local(shop.resource)]: made.on,
      waits_for: made.after,
      goes_into: made.into,
      ...made.links,
    },
    company,
  );
  for (const [n, piece] of (made.pieces ?? []).entries())
    await make(
      w,
      `${type}_lines`,
      { line_number: String(n + 1) },
      { parent: recordId, piece },
      company,
    );
  if (!made.quoted) await press(w, type, 'accept', recordId, 1);
  return recordId;
}
export const PLANS = new Map<Shop, WorkPlanRevision>([
  [PAINTED.shop, workshop.revision],
  [BAKED.shop, bakery.revision],
]);
export async function plan(
  w: TimeWorld,
  shop: Shop,
  more: Row = {},
): Promise<WorkPlanPage> {
  const { surfaceId, revisionId, body } = PLANS.get(shop)!;
  const result = await w.world.runtime.entry.run(headers('manager'), (view) =>
    w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        [`${body.listQuery.queryId.replace(':query.', ':parameter.')}_legal_entity_scope`]:
          COMPANY,
        timelinePage: {
          surfaceId,
          revisionId,
          company: COMPANY,
          date: MONDAY,
          days: 14,
          filters: {},
          ...more,
        },
      },
    }),
  );
  assert.equal(result.outcome, 'exact', JSON.stringify(result));
  return result.timelinePage!.plan!;
}
export const line = (page: WorkPlanPage, recordId: string): WorkPlanLine => {
  const found = page.lines.find((l) => l.recordId === recordId);
  assert.ok(found, 'it has a line');
  return found;
};
/** `4 08:00`, by the day after Monday. */
export const start = (page: WorkPlanPage, recordId: string) => {
  const l = line(page, recordId);
  assert.ok(l.start, JSON.stringify(l));
  const days =
    (Date.parse(l.start + 'T00:00:00Z') - Date.parse(MONDAY + 'T00:00:00Z')) /
    86_400_000;
  return `${String(days)} ${l.places!.startsAt}`;
};
export async function edit(
  w: TimeWorld,
  type: string,
  recordId: string,
  values: Row,
) {
  const done = await w.world.invoke(`custom_${type}_update`, {
    recordId,
    expectedRevision: await revisionOf(w, type, recordId),
    patch: Object.fromEntries(
      Object.entries(values).map(([k, v]) => [id('field', `${type}_${k}`), v]),
    ) as never,
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
/** The rights of everybody to one permission, off for as long as `body` runs. */
export async function without<T>(
  w: TimeWorld,
  permission: string,
  body: () => Promise<T>,
) {
  const right = (on: boolean) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
        WHERE permission_id=$1`,
      [`${NS}:permission.${permission}`],
    );
  await right(false);
  try {
    return await body();
  } finally {
    await right(true);
  }
}
/** Where the records of a type are kept. */
export async function stored(
  w: TimeWorld,
  type: 'job' | 'job_lines' | 'batch',
) {
  interface Projection {
    readonly entity: {
      readonly physicalTableName: string;
      readonly columns: readonly {
        readonly canonicalFieldId: string;
        readonly physicalName: string;
      }[];
    };
    readonly relations: readonly {
      readonly relationId: string;
      readonly relationColumn: { readonly physicalName: string };
    }[];
  }
  const release = await w.run('manager', async (v) => v.release.releaseId);
  const { entity, relations } = (
    await w.admin.query<Projection>(
      `SELECT (SELECT x FROM jsonb_array_elements(p->'entities') x WHERE x->>'entityId'=$4) AS entity, p->'relations' AS relations
         FROM (SELECT north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload') AS p) s`,
      [w.tenant, w.environment, release, id('entity', type)],
    )
  ).rows[0]!;
  const column = (fieldId: string) =>
    entity.columns.find((c) => c.canonicalFieldId === fieldId)!.physicalName;
  const source = (type === 'batch' ? bakery : workshop).revision.body
    .sources[0]!;
  assert.ok(source.kind === 'plannedWork');
  return {
    table: entity.physicalTableName,
    field: (name: string) => column(id('field', `${type}_${name}`)),
    link: (name: string) =>
      relations.find((r) => r.relationId === id('relation', `${type}_${name}`))!
        .relationColumn.physicalName,
    /** Its stage; a line has none. */
    state:
      type === 'job_lines'
        ? ''
        : column(derivedStateFieldId(source.stages.machineId)),
  };
}
/** The moment of a change of this record, by the end of its action's name. */
export const changedAt = async (
  w: TimeWorld,
  recordId: string,
  action: string,
) =>
  Number(
    (
      await w.admin.query<{ at: string }>(
        `SELECT extract(epoch FROM recorded_at)::text AS at FROM platform.trust_business_change_documents
          WHERE record_id=$1 AND action_id LIKE '%' || $2`,
        [recordId, action],
      )
    ).rows[0]!.at,
  );
/** A change of this record happened two hours before. */
export async function twoHoursAgo(
  w: TimeWorld,
  recordId: string,
  action: string,
) {
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      `UPDATE platform.trust_business_change_documents SET recorded_at = recorded_at - interval '2 hours'
        WHERE record_id=$1 AND action_id LIKE '%' || $2`,
      [recordId, action],
    );
  } finally {
    await client.query('SET session_replication_role = origin');
    client.release();
  }
}
/** Hours from then to a day and time ahead, to the hundredth and not above. */
export const hoursUntil = async (w: TimeWorld, from: number, civil: string) =>
  String(
    Math.floor(
      ((new CivilCalendar(await businessZone(w)).resolveBoundary(
        Date.parse(civil + 'Z'),
      ) /
        1000 -
        from) /
        H) *
        100,
    ) / 100,
  );
export const businessZone = async (w: TimeWorld) =>
  (
    await w.admin.query<{ zone: string }>(
      `SELECT DISTINCT time_zone AS zone FROM platform.business_calendar_versions`,
    )
  ).rows[0]!.zone;
/** Baked now, and on a trolley until this moment. */
export async function baked(
  w: TimeWorld,
  name: string,
  made: Partial<Made> & { readonly on: string },
  until: string,
) {
  const { shop } = BAKED;
  const company = made.company ?? COMPANY;
  const recordId = await work(w, shop, name, made);
  const of = (action: string) => press(w, 'batch', action, recordId);
  if (company === COMPANY) {
    await of('start');
    await of('finish');
    await edit(w, 'batch', recordId, {
      hours_it_stands: await hoursUntil(
        w,
        await changedAt(w, recordId, '_finish'),
        until,
      ),
    });
    return recordId;
  }
  // Of another company: by its revisions, for its records are not read here.
  await press(w, 'batch', 'start', recordId, 2);
  await press(w, 'batch', 'finish', recordId, 3);
  const { table, field } = await stored(w, 'batch');
  await w.admin.query(
    `UPDATE north_star_module."${table}" SET "${field('hours_it_stands')}"=$1 WHERE record_id=$2`,
    [
      await hoursUntil(w, await changedAt(w, recordId, '_finish'), until),
      recordId,
    ],
  );
  return recordId;
}
