/**
 * BOOKING-EDGES-1: the three-in-one company (`three-in-one-setup.ts`) opened
 * without a browser, for what its journeys are too slow to try one by one.
 */
import { randomUUID } from 'node:crypto';

import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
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
  const state = async (type: string, recordId: string) =>
    String((await world.read(type, recordId)).values[STATE(type)]).split(
      `state.${type}_`,
    )[1];
  return { item, setting, move, review, confirm, state, TYPES };
}
