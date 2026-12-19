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
  visitId,
} from './booking-rule-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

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
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

/**
 * Fix round 1: a class role and a pool role on the same Visit, each limited to
 * Contract like the unit role. The class (Equipment type, members Equipment)
 * is declared through Customize; Customize declares no pool role yet, so the
 * pool role's Hold, Confirm and Cancel are authored as dispatch-definition.ts
 * authors one (the unit role's commands, kind pool, their own slot).
 */
export const TYPE_ENTITY = id('entity.custom_equipment_type');
export const POOL_SLOT = id('slot.custom_visit_equipment_pool');
export const POOL = (verb: 'hold' | 'confirm' | 'cancel') =>
  `custom_visit_equipment_pool_${verb}`;
function withPoolRole(authored: Row) {
  const operations = authored.operations as Row[];
  for (const verb of ['hold', 'confirm', 'cancel'] as const) {
    const unit = operations.find(
      (o) =>
        (o.booking as Row | undefined)?.slotId === SLOT &&
        (o.booking as Row).operation === verb,
    )!;
    operations.push({
      ...structuredClone(unit),
      operationId: id('operation.' + POOL(verb)),
      label:
        { hold: 'Hold', confirm: 'Confirm', cancel: 'Cancel' }[verb] +
        ' Equipment pool',
      booking: {
        ...structuredClone(unit.booking as Row),
        kind: 'pool',
        slotId: POOL_SLOT,
        slotRevision: id('revision.custom_visit_equipment_pool'),
        declarationRevision: id('revision.custom_equipment_pool'),
      },
    });
  }
  return authored;
}
let kindsFixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The released Visit with the class and pool roles, both limited to Contract. */
export function bookingStatesKindsRelease() {
  if (!kindsFixture) {
    const base = appBase();
    const { chain } = statesFixture(base);
    const typeRecord = {
      kind: 'addRecordType',
      label: 'Equipment type',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    } as unknown as CustomizationPatch;
    const typed = applied(base, [...chain, typeRecord]);
    const cls = draftBookingClass(
      customizationTargets(typed as never).bookingClasses!,
      {
        kind: 'declareBookingClass',
        bookingClass: {
          action: 'declare',
          resource: { entityId: TYPE_ENTITY },
          member: { entityId: equipmentId },
          owner: { entityId: visitId },
        },
      },
    );
    const classed = withPoolRole(applied(base, [...chain, typeRecord, cls]));
    const targets = bookingStatesTargets(classed).filter(
      (t) => t.slotId !== SLOT,
    );
    assert.deepEqual(targets.map((t) => t.roleLabel).sort(), [
      'Equipment pool',
      'Equipment type',
    ]);
    let authored = classed;
    for (const t of targets) {
      const [limit] = draftBookingStates(targets, {
        kind: 'limitBookingStates',
        bookingStates: {
          action: 'limit',
          slotId: t.slotId,
          states: ['Contract'],
        },
      });
      const result = applyCustomizationPatches(authored, [limit!]);
      assert.equal(result.status, 'applied', JSON.stringify(result));
      authored = (result as { authored: Row }).authored;
    }
    authored.package = base.package;
    kindsFixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return kindsFixture;
}
