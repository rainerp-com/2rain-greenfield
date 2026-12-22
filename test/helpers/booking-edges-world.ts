/**
 * BOOKING-EDGES-1: the three-in-one company (`three-in-one-setup.ts`) opened
 * without a browser, for what its journeys are too slow to try one by one.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld, type World } from './booking-slot-ui-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { composeThreeInOne, TYPES } from './three-in-one-setup.js';

export const STATE = (type: string) =>
  `${NS}:derived_state_field.machine.${type}`;
export const op = (local: string) => `${NS}:operation.${local}`;

export interface Reviewed {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}

/** The configured company as the next release of the demo deployment. */
export function edgesRelease() {
  const { authored } = composeThreeInOne();
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

export async function edgesWorld(name: string) {
  const { world } = await visitWorld(name, edgesRelease());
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
      const role = (
        await admin.query<{ role_id: string }>(
          `SELECT role_id FROM platform.current_policy_roles
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key LIKE '%rental-approver'`,
          scope,
        )
      ).rows[0]!.role_id;
      await admin.query(
        `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [...scope, randomUUID(), decider, role, COMPANY],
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
      unit: (name: string) =>
        world.create(
          TYPES.unit,
          { name },
          {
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
      rental: (name: string, starts: string, ends: string) =>
        world.create(
          TYPES.rental,
          { name, currency: 'CAD', starts_at: starts, ends_at: ends },
          { customer: customer.recordId },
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
  const confirm = (type: string, action: string, reviewed: Reviewed) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op(`${type}_action_${action}`),
          input: reviewed.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: reviewed.grant ?? null,
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const warnings = (type: string, recordId: string, action: string) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.previewMoveWarnings(
        view,
        op(`${type}_action_${action}`),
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
  ) => {
    const rental = await make.rental(name, starts, ends);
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
  const state = async (type: string, recordId: string) =>
    String((await world.read(type, recordId)).values[STATE(type)]).split(
      `state.${type}_`,
    )[1];
  return {
    item,
    setting,
    move,
    review,
    confirm,
    state,
    warnings,
    agreedRental,
    book,
    TYPES,
  };
}
