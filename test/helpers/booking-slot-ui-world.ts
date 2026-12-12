/**
 * BOOKING-SLOT-UI slice 1: the PostgreSQL harness its two test files share.
 * One container per file (before/after); each test takes a fresh world on
 * the Visit -> Equipment role built by the Customize members.
 */
import { after, before } from 'node:test';
import type pg from 'pg';

import {
  loadSurfaceComposition,
  renderCompositionActions,
  submitCompositionAction,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import { bookingRuleRelease, statusValue } from './booking-rule-fixture.js';

export type World = AgentWorld & { close(): Promise<void> };
export const BOOKINGS = `${NS}:query.custom_visit_bookings`;
export const BOOKINGS_PERMISSION = `${NS}:permission.custom_visit_bookings`;
export const SCOPE = `${NS}:parameter.custom_visit_get_legal_entity_scope`;
export const PAGE = `${NS}:surface.custom_visit_detail`;
export const task = (verb: string) =>
  `${NS}:action.custom_visit_equipment_${verb}` as const;
export const WHEN = `${NS}:input.custom_visit_equipment_hold_when`;
export const WHICH = `${NS}:input.custom_visit_equipment_hold_resource`;
export const day = '2031-03-04';
export const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});
export const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

// One container for the file; each test takes a fresh world from it.
let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('booking-slot-ui', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

export async function visitWorld(
  name: string,
  release: unknown = bookingRuleRelease(),
) {
  const world = (await worlds.fresh(name, release)) as World;
  const unit = (label: string) =>
    world.create('custom_equipment', {
      name: label,
      status: statusValue('ready'),
      zone: 'East',
    });
  return { world, unit };
}
export const run = <T>(
  world: World,
  body: (view: RequestRuntimeView) => Promise<T>,
) => world.runtime.entry.run(manager, body);

export function liveRead(world: World, recordId: string, usage: unknown) {
  return run(world, async (view) => {
    const result = await world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: BOOKINGS,
      arguments: { recordId, [SCOPE]: COMPANY, usage } as never,
    });
    return result.records[0]!.values[`${NS}:metric.custom_visit_bookings`];
  });
}
export const hold = (
  world: World,
  visit: { recordId: string; revision: number },
  resourceId: string,
  start: string,
  end: string,
) =>
  world
    .invoke('custom_visit_equipment_hold', {
      recordId: visit.recordId,
      expectedRevision: visit.revision,
      arguments: { resourceId, quantity: '1', interval: interval(start, end) },
    })
    .then(
      (r) =>
        r.capabilityResult as {
          bookingId: string;
          revision: number;
          state: string;
        },
    );
export const verb = async (
  world: World,
  name: 'confirm' | 'cancel',
  recordId: string,
  bookingId: string,
  bookingRevision: number,
) =>
  world.invoke('custom_visit_equipment_' + name, {
    recordId,
    expectedRevision: (await world.read('custom_visit', recordId)).revision,
    arguments: {
      bookingId,
      bookingRevision,
      ...(name === 'cancel' ? { reason: null } : {}),
    },
  });

/** Drives the record page's Task exactly as a form post does. */
export function taskDriver(world: World, recordId: string) {
  const url = `/?surface=${encodeURIComponent(PAGE)}&record=${recordId}&${encodeURIComponent(SCOPE)}=${COMPANY}`;
  const gateways = {
    queryGateway: world.runtime.queryGateway,
    operationGateway: world.runtime.operationGateway,
    operationMediation: world.runtime.operationMediation,
  };
  const surfaceOf = (view: RequestRuntimeView) =>
    readCompiledSurfaceManifest(view).surfaces.find(
      (s) => s.surfaceId === PAGE,
    )!;
  let token = '';
  return {
    async page() {
      return run(world, async (view) => {
        const surface = surfaceOf(view);
        const record = await world.read('custom_visit', recordId);
        const data = await loadSurfaceComposition(
          view,
          surface,
          record,
          url,
          COMPANY,
          gateways,
        );
        return renderCompositionActions(surface, data, view);
      });
    },
    /** BOOKING-SLOT-UI-3: the Tasks the page offers before conditions (T5). */
    async offered() {
      return run(world, async (view) => {
        const record = await world.read('custom_visit', recordId);
        const data = await loadSurfaceComposition(
          view,
          surfaceOf(view),
          record,
          url,
          COMPANY,
          gateways,
        );
        return [...data.offeredActionIds];
      });
    },
    async post(submission: Record<string, string>) {
      const response = await run(world, (view) =>
        submitCompositionAction(
          view,
          surfaceOf(view),
          url,
          { ...(token ? { taskToken: token } : {}), ...submission },
          gateways,
          (html, _data, statusCode) => ({ html, statusCode }),
        ),
      );
      token =
        /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
      return response.html;
    },
    reset() {
      token = '';
    },
  };
}
export const preparedId = (html: string) =>
  /name="preparedId" value="([^"]+)"/u.exec(html)?.[1] ?? '';

/** Copies a closed booking `count` times into the owner's history (fixture). */
export async function pastBookings(
  admin: pg.Pool,
  bookingId: string,
  count: number,
) {
  await admin.query(
    `WITH src AS (SELECT * FROM platform.booking_commitments WHERE booking_id=$1)
     INSERT INTO platform.booking_commitments
     SELECT (jsonb_populate_record(NULL::platform.booking_commitments,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid))).*
     FROM src, generate_series(1,$2) g`,
    [bookingId, count],
  );
  await admin.query(
    `WITH src AS (SELECT * FROM platform.booking_history WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1),
       top AS (SELECT max(h.cursor_value) AS c FROM platform.booking_history h JOIN src USING (owner_key))
     INSERT INTO platform.booking_history
     SELECT (jsonb_populate_record(NULL::platform.booking_history,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid,
         'cursor_value',top.c+g,'after_fact',src.after_fact||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid)))).*
     FROM src, top, generate_series(1,$2) g`,
    [bookingId, count],
  );
  await admin.query(
    `UPDATE platform.booking_owner_cursors o SET cursor_value=(SELECT max(cursor_value) FROM platform.booking_history h WHERE h.owner_key=o.owner_key)
     WHERE owner_key=(SELECT owner_key FROM platform.booking_commitments WHERE booking_id=$1)`,
    [bookingId],
  );
}
