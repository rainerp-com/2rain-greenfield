// postgres-suite: postgres-910 (estimate 120 s)
/**
 * SHOP-PLAN-3 on PostgreSQL: a workshop and a bakery, both built of Customize
 * members in one release. The workshop's plan counts in days and its work
 * waits for several others; in the bakery time must pass too, so its plan
 * counts in hours. The plans are read through the real gateway,
 * grants and booking engine and compared with dates written by hand. All work
 * is “not before” a Monday two weeks ahead, whatever the time of the run.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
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
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  headers,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import {
  BAKED,
  PAINTED,
  severalWaits,
  timePasses,
  waitingShop,
} from '../helpers/waiting-shop.js';
import {
  applied,
  id,
  local,
  NS,
  stateOf,
  type Row,
  type Shop,
} from '../helpers/work-plan-shop.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const workshop = waitingShop(base, PAINTED, severalWaits(PAINTED));
const bakery = waitingShop(base, BAKED, {
  ...severalWaits(BAKED),
  ...timePasses(BAKED),
});
const H = 3600;
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);

let shared: Promise<TimeWorld> | undefined;
const world = () =>
  (shared ??= (async () => {
    const authored = structuredClone(
      applied(base, [...workshop.chain, ...bakery.chain]),
    );
    authored.package = base.package;
    return timeWorld(
      'work-plan-waits',
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        authored,
        customPermissionBindings(authored),
      ),
    );
  })());

async function make(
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
const thing = (w: TimeWorld, type: string, name: string, more: Row = {}) =>
  make(w, type, {
    name,
    status: `${NS}:option.custom_${type}_status_ready`,
    ...more,
  });
const revisionOf = async (w: TimeWorld, type: string, recordId: string) =>
  Number((await w.world.read(`custom_${type}`, recordId)).revision);
async function press(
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
interface Made {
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
async function work(w: TimeWorld, shop: Shop, name: string, made: Made) {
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
const PLANS = new Map<Shop, WorkPlanRevision>([
  [PAINTED.shop, workshop.revision],
  [BAKED.shop, bakery.revision],
]);
async function plan(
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
const line = (page: WorkPlanPage, recordId: string): WorkPlanLine => {
  const found = page.lines.find((l) => l.recordId === recordId);
  assert.ok(found, 'it has a line');
  return found;
};
/** `4 08:00`, by the day after Monday. */
const start = (page: WorkPlanPage, recordId: string) => {
  const l = line(page, recordId);
  assert.ok(l.start, JSON.stringify(l));
  const days =
    (Date.parse(l.start + 'T00:00:00Z') - Date.parse(MONDAY + 'T00:00:00Z')) /
    86_400_000;
  return `${String(days)} ${l.places!.startsAt}`;
};
async function edit(w: TimeWorld, type: string, recordId: string, values: Row) {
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
async function without<T>(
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
async function stored(w: TimeWorld, type: 'job' | 'batch') {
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
  const source = (type === 'job' ? workshop : bakery).revision.body.sources[0]!;
  assert.ok(source.kind === 'plannedWork');
  return {
    table: entity.physicalTableName,
    field: (name: string) => column(id('field', `${type}_${name}`)),
    link: (name: string) =>
      relations.find((r) => r.relationId === id('relation', `${type}_${name}`))!
        .relationColumn.physicalName,
    state: column(derivedStateFieldId(source.stages.machineId)),
  };
}
const businessZone = async (w: TimeWorld) =>
  (
    await w.admin.query<{ zone: string }>(
      `SELECT DISTINCT time_zone AS zone FROM platform.business_calendar_versions`,
    )
  ).rows[0]!.zone;
/** A frame of three pieces, each on a machine of its own. */
async function frame(
  w: TimeWorld,
  shop: Shop,
  said: 'list' | 'into',
  more: Partial<Made> = {},
) {
  const machine = local(shop.resource);
  const on = await Promise.all(
    [1, 2, 3, 4, 5].map((n) => thing(w, machine, `Machine ${String(n)}`)),
  );
  const pieces: string[] = [];
  const last = { on: on[3]!, hours: '4', ...more };
  const make = async (into?: string) => {
    for (const [n, hours] of ['8', '16', '32'].entries())
      pieces.push(
        await work(w, shop, `Piece ${String(n + 1)}`, {
          on: on[n]!,
          hours,
          ...(into && { into }),
        }),
      );
  };
  if (said === 'list') await make();
  const whole = await work(w, shop, 'Whole', {
    ...last,
    ...(said === 'list' && { pieces }),
  });
  if (said === 'into') await make(whole);
  return { on, pieces, whole };
}

test('it starts after its last piece, said by a list or by the pieces; two trades', async () => {
  const w = await world();
  for (const [shop, said] of [
    [PAINTED.shop, 'list'],
    [PAINTED.shop, 'into'],
    [BAKED.shop, 'list'],
    [BAKED.shop, 'into'],
  ] as const) {
    const { on, pieces, whole } = await frame(w, shop, said);
    const page = await plan(w, shop);
    assert.deepEqual(
      [...pieces, whole]
        .map((one) => line(page, one))
        .map((l) => [l.start, l.end]),
      [
        [day(0), day(0)],
        [day(0), day(1)],
        [day(0), day(3)],
        [day(4), day(4)],
      ],
      `${shop.work} ${said}`,
    );
    assert.deepEqual(line(page, whole).after, {
      recordId: pieces[2],
      label: 'Piece 3',
      end: day(3),
    });
    assert.deepEqual(line(page, whole).waits, { count: 3, other: false });
    // A quote of 40 hours that goes into it: still Friday, and it is said.
    const cover = await work(w, shop, 'Cover', {
      on: on[4]!,
      hours: '40',
      into: whole,
      quoted: true,
    });
    for (const ask of [{}, { withoutQuoted: true }]) {
      const now = line(await plan(w, shop, ask), whole);
      assert.equal(now.start, day(4));
      assert.deepEqual(now.quotes, {
        work: [{ recordId: cover, label: 'Cover' }],
        other: false,
      });
    }
    // Agreed, it holds it: 40 hours end the Friday, so the Monday after.
    await press(w, local(shop.work), 'accept', cover, 1);
    assert.equal(line(await plan(w, shop), whole).start, day(7));
  }
});

test('who may not read the list has the same dates, and only “other work”', async () => {
  const w = await world();
  const { pieces, whole } = await frame(w, PAINTED.shop, 'list');
  const all = await plan(w, PAINTED.shop);
  const page = await without(w, 'custom_job_lines_read', () =>
    plan(w, PAINTED.shop),
  );
  const mine = line(page, whole);
  assert.deepEqual(
    page.lines.map((l) => [l.recordId, l.start, l.end]),
    all.lines.map((l) => [l.recordId, l.start, l.end]),
  );
  assert.deepEqual(mine.after, { recordId: null, label: null, end: null });
  assert.deepEqual(mine.waits, { count: 0, other: true });
  assert.ok(!/Piece/u.test(JSON.stringify(mine)));
  // Nor is what stops it named to them.
  await press(w, 'job', 'give_up', pieces[1]!);
  const [told, hidden] = [
    line(await plan(w, PAINTED.shop), whole),
    await without(w, 'custom_job_lines_read', async () =>
      line(await plan(w, PAINTED.shop), whole),
    ),
  ];
  assert.equal(told.notPlanned, 'waitsOutside');
  assert.deepEqual(told.stoppedBy, {
    work: [{ recordId: pieces[1], label: 'Piece 2' }],
    other: false,
  });
  assert.equal(hidden.notPlanned, 'waitsOutside');
  assert.deepEqual(hidden.stoppedBy, { work: [], other: true });
});

test('done and archived pieces hold nothing; one that is given up stops it and is named', async () => {
  const w = await world();
  const { on, pieces, whole } = await frame(w, PAINTED.shop, 'into');
  await press(w, 'job', 'start', pieces[2]!);
  await press(w, 'job', 'finish', pieces[2]!);
  const page = await plan(w, PAINTED.shop);
  assert.equal(line(page, whole).start, day(2));
  assert.deepEqual(line(page, whole).waits, { count: 2, other: false });
  // Archived: it no longer goes into anything.
  const gone = await w.world.invoke('custom_job_archive', {
    recordId: pieces[1]!,
    expectedRevision: await revisionOf(w, 'job', pieces[1]!),
  });
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
  assert.equal(line(await plan(w, PAINTED.shop), whole).start, day(1));
  await press(w, 'job', 'give_up', pieces[0]!);
  const stopped = line(await plan(w, PAINTED.shop), whole);
  assert.equal(stopped.notPlanned, 'waitsOutside');
  assert.deepEqual(stopped.stoppedBy?.work, [
    { recordId: pieces[0], label: 'Piece 1' },
  ]);
  void on;
});

test('the page of the plan says it in words', async () => {
  const w = await world();
  const { whole } = await frame(w, PAINTED.shop, 'list');
  const { surfaceId, body } = workshop.revision;
  const scope = `${body.listQuery.queryId.replace(':query.', ':parameter.')}_legal_entity_scope`;
  const { html } = await w.world.runtime.entry.run(headers('manager'), (view) =>
    renderSurfaceRuntimeWithData(
      view,
      `/?surface=${encodeURIComponent(surfaceId)}&date=${MONDAY}&days=14&${encodeURIComponent(scope)}=${COMPANY}`,
      {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
      } as never,
    ),
  );
  const row = new RegExp(`<tr data-record="${whole}">(.*?)</tr>`, 'su').exec(
    html,
  )![1]!;
  assert.match(row, /Piece 3<\/a> \(ends /u);
  assert.match(row, /The last of 3 it waits for/u);
});

test('time that must pass goes on over nights and days off, and after it is done', async () => {
  const w = await world();
  const { shop } = BAKED;
  const oven = await thing(w, 'oven', 'Oven');
  const other = await thing(w, 'oven', 'Other');
  // Seven hours from Tuesday: it ends at 15:00.
  const glaze = await work(w, shop, 'Glaze', {
    on: oven,
    hours: '7',
    more: { not_before: day(1), hours_after_it: '16' },
  });
  const next = await work(w, shop, 'Next', { on: other, after: glaze });
  assert.equal(start(await plan(w, shop), next), '2 08:00');
  await edit(w, 'batch', glaze, { hours_after_it: '20' });
  assert.equal(start(await plan(w, shop), next), '2 11:00');
  await edit(w, 'batch', glaze, {
    not_before: day(4),
    hours_after_it: '16',
    next_within: '48',
  });
  const page = await plan(w, shop);
  assert.equal(start(page, next), '7 08:00');
  assert.deepEqual(line(page, next).tooLate, [
    { recordId: glaze, label: 'Glaze', within: 48 * H, after: 65 * H },
  ]);

  // Done now; its time is made to end on Thursday at 09:30.
  await press(w, 'batch', 'start', glaze);
  await press(w, 'batch', 'finish', glaze);
  const at = async (action: string) =>
    Number(
      (
        await w.admin.query<{ at: string }>(
          `SELECT extract(epoch FROM recorded_at)::text AS at FROM platform.trust_business_change_documents
            WHERE record_id=$1 AND action_id LIKE '%' || $2`,
          [glaze, action],
        )
      ).rows[0]!.at,
    );
  const zone = await businessZone(w);
  const target =
    new CivilCalendar(zone).resolveBoundary(Date.parse(day(3) + 'T09:30:00Z')) /
    1000;
  const hours = Math.floor(((target - (await at('_finish'))) / H) * 100) / 100;
  await edit(w, 'batch', glaze, {
    hours_after_it: hours.toFixed(2),
    next_within: null,
  });
  // To the hundredth of an hour: within the minute before 09:30, or at it.
  const held = await plan(w, shop);
  assert.match(start(held, next), /^3 09:(29|30)$/u);
  const { after, waits } = line(held, next);
  assert.equal(after!.label, 'Glaze');
  assert.ok(after!.passes!.done);
  assert.equal(after!.passes!.until.day, day(3));
  assert.deepEqual(waits, { count: 1, other: false });
  // A date and time of its own says it instead: exactly then.
  await edit(w, 'batch', glaze, {
    dry_from: {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: day(1) + 'T09:30:00',
    },
    hours_after_it: '49.5',
  });
  assert.equal(start(await plan(w, shop), next), '3 11:00');
  // A second stage that means done does not start its time again.
  await edit(w, 'batch', glaze, {
    dry_from: null,
    hours_after_it: hours.toFixed(2),
  });
  await press(w, 'batch', 'invoice', glaze);
  assert.equal(start(await plan(w, shop), next), start(held, next));
  // Typed or read in as done, without a move: from its first change.
  const sweet = await work(w, shop, 'Read in', {
    on: oven,
    quoted: true,
    more: { hours_after_it: hours.toFixed(2) },
  });
  const fresh = await work(w, shop, 'Fresh', { on: other, after: sweet });
  const { table, state } = await stored(w, 'batch');
  await w.admin.query(
    `UPDATE north_star_module."${table}" SET "${state}"=$1 WHERE record_id=$2`,
    [stateOf(shop, 'Baked'), sweet],
  );
  assert.match(start(await plan(w, shop), fresh), /^3 09:(29|3\d)$/u);
});
