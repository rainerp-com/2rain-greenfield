/**
 * BOOKING-EDGES-1: the three-in-one company (`three-in-one-setup.ts`) opened
 * without a browser, for what its journeys are too slow to try one by one.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { BookingFreeAnswer } from '../../packages/canonical-model/src/booking-binding-schema.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  loadSurfaceComposition,
  renderCompositionActions,
  submitCompositionAction,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld, type World } from './booking-slot-ui-world.js';
import { edgesRelease } from './booking-edges-release.js';
import { TYPES } from './three-in-one-setup.js';

export { edgesRelease };

export const STATE = (type: string) =>
  `${NS}:derived_state_field.machine.${type}`;
export const op = (local: string) => `${NS}:operation.${local}`;

export interface Reviewed {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}

/** “Change the unit” of a record type: no Customize change makes this action
 * yet, so it is added to the design as `unit-link-later` does. */
export const withLinkChange =
  (...links: readonly (readonly [type: string, link: string] | string)[]) =>
  (authored: Record<string, unknown>) => {
    const pairs = (
      typeof links[0] === 'string' ? [links] : links
    ) as readonly (readonly [string, string])[];
    const operations = authored.operations as {
      operationId: string;
      effect: { entity: unknown; schemaVersion: unknown };
      precondition?: unknown;
    }[];
    for (const [type, link] of pairs) {
      const update = structuredClone(
        operations.find((o) => o.operationId === op(`${type}_update`))!,
      );
      delete update.precondition;
      operations.push({
        ...update,
        operationId: op(`${type}_set_${link}`),
        label: 'Change the unit',
        confirmation: 'humanRequired',
        effect: {
          entity: update.effect.entity,
          kind: 'setRelationEffect',
          relationId: `${NS}:relation.${type}_${link}`,
          schemaVersion: update.effect.schemaVersion,
        },
      } as (typeof operations)[number]);
    }
  };

export async function edgesWorld(name: string, release = edgesRelease()) {
  const { world } = await visitWorld(name, release);
  return { world, ...edgesOver(world) };
}

/** The manager asks for the move on the record as it is; a second person, who
 * holds the named role and nothing else, approves it. */
async function approve(
  world: World,
  operationId: string,
  record: { readonly recordId: string; readonly revision: number },
) {
  const url = new URL(world.databaseUrl);
  const admin = new pg.Pool({ connectionString: url.toString() });
  url.username = 'north_star_runtime';
  const runtime = new pg.Pool({ connectionString: url.toString() });
  for (const pool of [admin, runtime]) pool.on('error', () => undefined);
  try {
    const service = new PostgresMoveApprovalService(runtime);
    const decider = randomUUID();
    await world.runtime.entry.run(manager, async (view) => {
      const scope = [view.tenantId, view.environmentId];
      // The named role, with the one right to approve this move.
      const approval = (
        parsePinnedOperationCatalog(view.projections.operation.payload).find(
          (one) => one.operationId === operationId,
        )!.effect as {
          approval: { deciderPermissionId: string; deciderResourceId: string };
        }
      ).approval;
      const role = randomUUID();
      await admin.query(
        `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1,$2,$3,'rental-approver') ON CONFLICT DO NOTHING`,
        [...scope, role],
      );
      const named = (
        await admin.query<{ role_id: string }>(
          `SELECT role_id FROM platform.current_policy_roles
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key='rental-approver'`,
          scope,
        )
      ).rows[0]!.role_id;
      // One right for each approved move the test asks about.
      const held = await admin.query(
        `SELECT 1 FROM platform.current_policy_permission_grants
          WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3 AND permission_id=$4`,
        [...scope, named, approval.deciderPermissionId],
      );
      if (!held.rowCount)
        await admin.query(
          `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1,$2,$3,$4,$5)`,
          [
            ...scope,
            named,
            approval.deciderPermissionId,
            approval.deciderResourceId,
          ],
        );
      await admin.query(
        `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [...scope, randomUUID(), decider, named, COMPANY],
      );
      const as = (principalId: string) =>
        new AuthenticatedRequestEntryAdapter(() =>
          Promise.resolve({
            tenantId: view.tenantId,
            environmentId: view.environmentId,
            principalId,
          }),
        ).enter({});
      const approvalId = await service.request(
        view,
        await as(view.principalId),
        {
          operationId,
          recordId: record.recordId,
          expectedRevision: record.revision,
        },
      );
      const decided = await service.decide(view, await as(decider), {
        operationId,
        recordId: record.recordId,
        approvalId,
        decision: 'APPROVED',
      });
      if (decided !== 'decided') throw new Error(`approval: ${decided}`);
    });
  } finally {
    await admin.end();
    await runtime.end();
  }
}

export function edgesOver(world: World) {
  /** A record every company shares: it is created for no company. */
  const shared = async (local: string, values: Record<string, string>) => {
    const recordId = randomUUID();
    await world.invoke(`${local}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          `${NS}:field.${local}_${name}`,
          value,
        ]),
      ),
    });
    return { recordId };
  };
  const item = (sku: string) =>
    shared('item', { sku, name: `Item ${sku}`, base_unit: 'EA' });
  const place = (code: string) =>
    shared('location', {
      code,
      name: `Place ${code}`,
      type: `${NS}:option.warehouse`,
    });
  const party = (number: string) =>
    shared('party', { number, name: `Party ${number}` });
  /** What every unit, job and rental of the tests points at. */
  const setting = async (code: string) => {
    const [stock, kept, out, customer] = [
      await item(`SKU-${code}`),
      await place(`IN-${code}`),
      await place(`OUT-${code}`),
      await party(`P-${code}`),
    ];
    return {
      customer: customer.recordId,
      place: kept.recordId,
      item: stock.recordId,
      stock: stock.recordId,
      kept: kept.recordId,
      out: out.recordId,
      unit: (name: string, more: Readonly<Record<string, string>> = {}) =>
        world.create(
          TYPES.unit,
          { name },
          {
            ...more,
            stock_item: stock.recordId,
            kept_at: kept.recordId,
            out_at: out.recordId,
          },
        ),
      job: (name: string, fleetUnit?: string) =>
        world.create(
          TYPES.job,
          { name, currency: 'CAD' },
          {
            location: kept.recordId,
            customer: customer.recordId,
            ...(fleetUnit ? { fleet_unit: fleetUnit } : {}),
          },
        ),
      rental: (
        name: string,
        starts: string,
        ends: string,
        links: Record<string, string> = {},
      ) =>
        world.create(
          TYPES.rental,
          {
            name,
            currency: 'CAD',
            starts_at: {
              schemaVersion: DATE_TIME_VALUE_VERSION,
              civil: starts,
            },
            ends_at: { schemaVersion: DATE_TIME_VALUE_VERSION, civil: ends },
          },
          { customer: customer.recordId, ...links },
        ),
    };
  };
  const move = async (type: string, recordId: string, action: string) =>
    world.invoke(`${type}_action_${action}`, {
      recordId,
      expectedRevision: (await world.read(type, recordId)).revision,
    });
  const review = (
    type: string,
    recordId: string,
    action: string,
  ): Promise<Reviewed> =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
        op(`${type}_action_${action}`),
        recordId,
        COMPANY,
      ),
    );
  const confirm = (
    type: string,
    action: string,
    reviewed: Reviewed,
    /** The same key again is the same confirmation arriving twice. */
    idempotencyKey: string = randomUUID(),
  ) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op(`${type}_action_${action}`),
          input: reviewed.input ?? null,
          idempotencyKey,
          confirmationGrant: reviewed.grant ?? null,
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  /** Presses the action `withLinkChange` adds. */
  const relink = async (
    action: string,
    type: string,
    recordId: string,
    target: string,
  ) => {
    const input = {
      recordId,
      expectedRevision: (await world.read(type, recordId)).revision,
      target,
    };
    const { entry, operationGateway, operationMediation } = world.runtime;
    const done = await entry.run(manager, (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op(action),
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: operationMediation.issueConfirmationGrant(
            view,
            op(action),
            input,
          ),
        },
        operationMediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
    if (done.outcome !== 'succeeded') throw new Error(JSON.stringify(done));
  };
  /** `archive` is an operation of its own, any other name an action. */
  const warnings = (type: string, recordId: string, action: string) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.previewMoveWarnings(
        view,
        op(
          action === 'archive' ? `${type}_archive` : `${type}_action_${action}`,
        ),
        recordId,
        COMPANY,
      ),
    );
  type Setting = Awaited<ReturnType<typeof setting>>;
  /** A rental order the manager asked for and another person approved. */
  const agreedRental = async (
    make: Setting,
    name: string,
    starts: string,
    ends: string,
    links?: Record<string, string>,
  ) => {
    const rental = await make.rental(name, starts, ends, links);
    await approve(world, op(`${TYPES.rental}_action_agree`), rental);
    await move(TYPES.rental, rental.recordId, 'agree');
    return rental.recordId;
  };
  /** Holds and confirms `unit` for the order, for these wall times. */
  const book = async (
    rental: string,
    unit: string,
    start: string,
    end: string,
  ) => {
    const press = async (verb: string, args: Record<string, unknown>) =>
      (
        await world.invoke(`${TYPES.rental}_unit_${verb}`, {
          recordId: rental,
          expectedRevision: (await world.read(TYPES.rental, rental)).revision,
          arguments: args as Record<string, ImmutableJsonValue>,
        })
      ).capabilityResult as { bookingId: string; revision: number };
    const held = await press('hold', {
      resourceId: unit,
      quantity: '1',
      interval: { kind: 'time', start, end },
    });
    return press('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
  };
  const setDate = async (rental: string, name: string, civil: string) =>
    world.invoke(`${TYPES.rental}_update`, {
      recordId: rental,
      expectedRevision: (await world.read(TYPES.rental, rental)).revision,
      patch: {
        [`${NS}:field.${TYPES.rental}_${name}`]: {
          schemaVersion: DATE_TIME_VALUE_VERSION,
          civil,
        },
      },
    });
  /** Runs `run` while nobody holds the permission, then gives it back. */
  const without = async <T>(permission: string, run: () => Promise<T>) => {
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    const set = (value: string) =>
      admin.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`,
        [`${NS}:permission.${permission}`],
      );
    try {
      await set('now()');
      return await run();
    } finally {
      await set('NULL');
      await admin.end();
    }
  };
  /** What takes each unit between the two instants, as the page reads it. */
  const takenOf = (unit: string, from: string, until: string) =>
    world.runtime.entry.run(manager, async (view) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        `${NS}:query.${TYPES.unit}_availability`,
      )!;
      const scope = query.legalEntityScope!;
      const { records } = await world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: unit,
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? COMPANY : [COMPANY],
          availability: { from, until, taken: true },
        },
      });
      const answer = Object.values(records[0]!.values).find(
        (value) => value && typeof value === 'object' && 'taken' in value,
      );
      return BookingFreeAnswer.parse(answer).taken[0]!.bookings;
    });
  const state = async (type: string, recordId: string) =>
    String((await world.read(type, recordId)).values[STATE(type)]).split(
      `state.${type}_`,
    )[1];
  return {
    /** The manager asks for the move on the record as it is; a second person
     * approves it. */
    approved: async (type: string, recordId: string, action: string) =>
      approve(world, op(`${type}_action_${action}`), {
        recordId,
        revision: (await world.read(type, recordId)).revision,
      }),
    item,
    setting,
    move,
    review,
    confirm,
    state,
    relink,
    warnings,
    agreedRental,
    book,
    setDate,
    without,
    takenOf,
    TYPES,
  };
}

/** The record page's Tasks of one record, driven as a form post does; with
 * `line`, that row of the line table is the selected one. */
export function pageOf(
  world: World,
  type: string,
  recordId: string,
  line?: { readonly type: string; readonly recordId: string },
) {
  const pageId = `${NS}:surface.${type}_detail`;
  const scope = `${NS}:parameter.${type}_get_legal_entity_scope`;
  const datasetOf = (view: RequestRuntimeView) =>
    surfaceOf(view).composition!.children.find((child) =>
      child.query.targetId.endsWith(`:query.${line!.type}_list`),
    )!.datasetId;
  const urlOf = (view: RequestRuntimeView) =>
    `/?surface=${encodeURIComponent(pageId)}&record=${recordId}&${encodeURIComponent(scope)}=${COMPANY}${
      line
        ? `&dataset=${encodeURIComponent(datasetOf(view))}&${encodeURIComponent(`select:${datasetOf(view)}`)}=${line.recordId}`
        : ''
    }`;
  const {
    queryGateway,
    operationGateway,
    operationMediation,
    chargesSoFar,
    documents,
  } = world.runtime;
  const gateways = {
    queryGateway,
    operationGateway,
    operationMediation,
    chargesSoFar,
    documents,
  };
  let token = '';
  const surfaceOf = (view: RequestRuntimeView) =>
    readCompiledSurfaceManifest(view).surfaces.find(
      (s) => s.surfaceId === pageId,
    )!;
  return {
    /** The buttons and notices the page shows. */
    async actions() {
      return world.runtime.entry.run(manager, async (view) =>
        renderCompositionActions(
          surfaceOf(view),
          await loadSurfaceComposition(
            view,
            surfaceOf(view),
            await world.read(type, recordId),
            urlOf(view),
            COMPANY,
            gateways,
          ),
          view,
        ),
      );
    },
    async post(action: string, submission: Record<string, string> = {}) {
      const response = await world.runtime.entry.run(manager, (view) =>
        submitCompositionAction(
          view,
          surfaceOf(view),
          urlOf(view),
          {
            compositionAction: `${NS}:action.${line?.type ?? type}_${action}`,
            ...(token ? { taskToken: token } : {}),
            ...submission,
          },
          gateways,
          (html, _data, statusCode) => ({ html, statusCode }),
        ),
      );
      token =
        /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
      return response.html;
    },
  };
}
