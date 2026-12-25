/**
 * COMBINED-BUSINESS-1, rental: what its three operating shards share. Each
 * installs the combined business for itself and raises one rental order:
 * combined-business-rental-approval names the quote's approver, and
 * combined-business-rental books the unit out and back (BATCH-254 split them,
 * because together they ran close to the test's own limit on GitHub);
 * combined-business-rental-role publishes the approver's role (BATCH-260, for
 * the same reason).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { ids } from '../agent/arrange.js';
import { COMBINED_BUSINESS_GAPS } from './combined-business-gaps.js';
import type { withCombinedBusiness } from './combined-business-world.js';

type CombinedWorld = Parameters<Parameters<typeof withCombinedBusiness>[2]>[0];

const fld = (local: string) => `${NS}:field.custom_${local}`;
export const ORDER = 'custom_rental_order';
const APPROVE = `${NS}:operation.${ORDER}_action_approve`;
/** The "Rental desk" role: combined-business-rental-role publishes it, the approval file starts with it. */
export const APPROVE_RIGHT = `${NS}:permission.${ORDER}_approve_approve`;
export const RENTAL_DESK = {
  kind: 'saveStaffRole',
  role: {
    roleKey: 'rental-desk',
    label: 'Rental desk',
    applicationPermissions: [APPROVE_RIGHT, `${NS}:permission.${ORDER}_read`],
  },
} as CustomizationPatch;

/** The owner's Customize path: draft, an independent approval, go live. */
export async function publishChange(
  { customize }: CombinedWorld,
  change: CustomizationPatch,
) {
  const drafted = await customize.draft(change, 'visualBuilder');
  assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
  const patchId = (drafted as { patchId: string }).patchId;
  await customize.approve(patchId);
  const live = await customize.activate(patchId);
  assert.equal(live.status, 'activated', JSON.stringify(live));
}

export const EMPLOYEE = { actor: 'buyer' as const };

/** Wall-clock minutes in the company's business calendar (America/Edmonton). */
export function civil(at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Edmonton',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** One quoted rental order, raised by the employee, and what moves it. */
export async function rentalOrder({ world, app }: CombinedWorld) {
  const revision = async (recordId: string) =>
    (await world.read(ORDER, recordId)).revision;
  const move = async (action: string, recordId: string) => {
    const r = await world.invoke(
      `${ORDER}_action_${action}`,
      { recordId, expectedRevision: await revision(recordId) },
      EMPLOYEE,
    );
    assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
  };
  const viewAs = <T>(
    actor: 'manager' | 'buyer',
    run: (view: RequestRuntimeView) => Promise<T>,
  ) =>
    app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      run,
    );
  const order = randomUUID();
  const now = Date.now();
  const created = await world.invoke(
    `${ORDER}_create`,
    {
      recordId: order,
      legalEntityId: COMPANY,
      values: {
        [fld('rental_order_name')]: 'Excavator for a week',
        [fld('rental_order_currency')]: 'CAD',
        [fld('rental_order_start')]: {
          schemaVersion: DATE_TIME_VALUE_VERSION,
          civil: civil(new Date(now)),
        },
        [fld('rental_order_end')]: {
          schemaVersion: DATE_TIME_VALUE_VERSION,
          civil: civil(new Date(now + 7 * 86_400_000)),
        },
      },
      relations: {
        [`${NS}:relation.custom_rental_order_customer`]: ids().lethbridge,
      },
    },
    EMPLOYEE,
  );
  assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
  /** The employee asks, through the record approvals gateway. */
  const ask = () =>
    viewAs('buyer', async (view) =>
      app.runtime.recordApprovals.submit(view, APPROVE, {
        recordId: order,
        expectedRevision: await revision(order),
      }),
    );
  return { order, revision, move, viewAs, ask };
}

/** The gaps one shard observes, exactly the rows that name it. */
export function assertGapsSeen(file: string, observed: ReadonlySet<string>) {
  assert.deepEqual(
    [...observed].sort(),
    COMBINED_BUSINESS_GAPS.filter((g) => g.seenIn === file)
      .map((g) => g.id)
      .sort(),
  );
}
