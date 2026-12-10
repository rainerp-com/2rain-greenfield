import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  bookingStatesTargets,
  draftBookingStates,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { bookingRuleChain, visitId } from './booking-rule-fixture.js';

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
