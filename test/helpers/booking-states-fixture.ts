import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  bookingStatesTargets,
  customizationTargets,
  draftBookingClass,
  draftBookingStates,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  holdId,
  visitId,
} from './booking-rule-fixture.js';

/**
 * BOOKING-SLOT-UI slice 3: the Visit -> Equipment role (BOOKING-SLOT-1's
 * members) on a Visit with a lifecycle Quote -> Order -> Contract (and Reopen
 * back to Quote), limited by `limitBookingStates` to Contract: booking happens
 * only once the contract is signed, never at quote.
 */
type Row = Record<string, unknown>;
const id = (local: string) => 'northstar.app:' + local;
export const SLOT = id('slot.custom_visit_equipment');
export const STATE = (s: 'quote' | 'order' | 'contract') =>
  id('state.custom_visit_' + s);
export const MOVE = (verb: 'accept' | 'sign' | 'reopen') =>
  `custom_visit_action_${verb}`;
export const lifecycle = {
  kind: 'declareLifecycle',
  entity: visitId,
  initial: 'Quote',
  states: ['Quote', 'Order', 'Contract'].map((label) => ({ label })),
  transitions: [
    ['Accept', 'Quote', 'Order'],
    ['Sign', 'Order', 'Contract'],
    ['Reopen', 'Contract', 'Quote'],
  ].map(([label, from, to]) => ({ label, from, to })),
} as unknown as CustomizationPatch;

export function applied(base: Row, chain: readonly CustomizationPatch[]) {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600),
  );
  return (result as { authored: Row }).authored;
}

export const limitTo = (authored: Row, states: readonly string[]) =>
  draftBookingStates(bookingStatesTargets(authored), {
    kind: 'limitBookingStates',
    bookingStates: { action: 'limit', slotId: SLOT, states: [...states] },
  });
export const openAgain = (authored: Row) =>
  draftBookingStates(bookingStatesTargets(authored), {
    kind: 'limitBookingStates',
    bookingStates: { action: 'open', slotId: SLOT },
  });

/** The role and the lifecycle; then the limit to Contract. */
export function statesFixture(base: Row) {
  const chain = [...bookingRuleChain(base), lifecycle];
  const typed = applied(base, chain);
  const [limit] = limitTo(typed, ['Contract']);
  return { chain, typed, limit: limit! };
}

const appBase = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The released Visit/Equipment application with the Contract-only limit. */
export function bookingStatesRelease() {
  if (!fixture) {
    const base = appBase();
    const { chain, limit } = statesFixture(base);
    const authored = applied(base, [...chain, limit]);
    authored.package = base.package;
    fixture = nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

// ---- fix round 1: class and pool roles are limited too ----

/** The Visit reserves places of an Equipment type (a class whose members are
 * Equipment units), and a pool Hold of Equipment beside the unit role. */
export const TYPE = id('entity.custom_equipment_type');
export const POOL_HOLD = id('operation.custom_visit_equipment_hold_pool');
const typeRecord = {
  kind: 'addRecordType',
  label: 'Equipment type',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
} as unknown as CustomizationPatch;

/**
 * The unit role, the lifecycle and the Equipment type class owned by the
 * Visit, applied; then a pool Hold of Equipment added by hand on the unit
 * role's slot (no Customize member declares a pool; the binding is the one
 * hand-authored dispatch definitions carry, test/helpers/dispatch-definition.ts).
 */
export function classPoolTyped(base: Row) {
  const chain = [...bookingRuleChain(base), lifecycle, typeRecord];
  const typed = applied(base, chain);
  const declared = draftBookingClass(
    customizationTargets(typed as never).bookingClasses!,
    {
      kind: 'declareBookingClass',
      bookingClass: {
        action: 'declare',
        resource: { entityId: TYPE },
        member: { entityId: equipmentId },
        owner: { entityId: visitId },
      },
    },
  ) as unknown as CustomizationPatch;
  const authored = applied(base, [...chain, declared]);
  const operations = authored.operations as Row[];
  const unitHold = operations.find((op) => op.operationId === holdId)!;
  operations.push({
    ...structuredClone(unitHold),
    operationId: POOL_HOLD,
    booking: {
      ...(unitHold.booking as Row),
      kind: 'pool',
      declarationRevision: id('revision.custom_equipment_pool'),
    },
  });
  return authored;
}

/** The Equipment type class's Hold (its slot ID is a hash of the class). */
export const classHold = (authored: Row) =>
  (authored.operations as Row[]).find(
    (op) =>
      (op.booking as Row | undefined)?.kind === 'class' &&
      (op.booking as Row).bindingVersion === 'booking.commitment/v1' &&
      (op.booking as Row).operation === 'hold',
  )!;

/** Every role on the Visit (unit with its pool Hold, and the class) limited to Contract. */
export function classPoolLimited(typed: Row) {
  const limits = bookingStatesTargets(typed).flatMap((t) =>
    draftBookingStates(bookingStatesTargets(typed), {
      kind: 'limitBookingStates',
      bookingStates: {
        action: 'limit',
        slotId: t.slotId,
        states: ['Contract'],
      },
    }),
  );
  return {
    limits,
    authored: applied(typed, [
      { kind: 'changeSet', patches: limits } as unknown as CustomizationPatch,
    ]),
  };
}

let classPool:
  | {
      release: ReturnType<typeof nextPlatformRelease>;
      /** Local operation names: the class's enrol and Hold, the pool Hold. */
      enroll: string;
      classHold: string;
      poolHold: string;
    }
  | undefined;
const local = (operationId: unknown) =>
  String(operationId)
    .split(':')[1]!
    .replace(/^operation\./u, '');
/** The released Visit application with its unit, pool and class roles limited to Contract. */
export function classPoolRelease() {
  if (!classPool) {
    const base = appBase();
    const { authored } = classPoolLimited(classPoolTyped(base));
    authored.package = base.package;
    const hold = classHold(authored);
    const enroll = (authored.operations as Row[]).find(
      (op) =>
        (op.booking as Row | undefined)?.operation === 'addMember' &&
        (op.booking as Row).resourceEntity ===
          (hold.booking as Row).resourceEntity,
    )!;
    classPool = {
      release: nextPlatformRelease(
        JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
        authored,
        customPermissionBindings(authored),
      ),
      enroll: local(enroll.operationId),
      classHold: local(hold.operationId),
      poolHold: local(POOL_HOLD),
    };
  }
  return classPool;
}
