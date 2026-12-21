import { readFileSync } from 'node:fs';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { bookingRuleChain, visitId } from './booking-rule-fixture.js';
import { applied } from './booking-states-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

/**
 * CANCEL-EFFECTS-1, effect 1: the Visit -> Equipment role (BOOKING-SLOT-1's
 * members) on a Visit whose lifecycle is Quote -> Order -> Contract, Reopen
 * back to Quote, and Drop (Contract -> Dropped) which the owner marked as
 * cancelling the record. Booking is open in every state (no limit), so the
 * writer's refusal is the only thing that keeps a dropped visit unbooked.
 * Reopen is an ordinary move: it never touches a booking.
 */
type Row = Record<string, unknown>;
const id = (local: string) => 'northstar.app:' + local;
export const CANCEL_STATE = (s: 'quote' | 'order' | 'contract' | 'dropped') =>
  id('state.custom_visit_' + s);
export const CANCEL_MOVE = (verb: 'accept' | 'sign' | 'reopen' | 'drop') =>
  `custom_visit_action_${verb}`;
export const cancellingLifecycle = {
  kind: 'declareLifecycle',
  entity: visitId,
  initial: 'Quote',
  states: ['Quote', 'Order', 'Contract', 'Dropped'].map((label) => ({
    label,
  })),
  transitions: [
    { label: 'Accept', from: 'Quote', to: 'Order' },
    { label: 'Sign', from: 'Order', to: 'Contract' },
    { label: 'Reopen', from: 'Contract', to: 'Quote' },
    { label: 'Drop', from: 'Contract', to: 'Dropped', cancels: true },
  ],
} as unknown as CustomizationPatch;

const appBase = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;

/** The authored Visit/Equipment application with the cancelling Drop. */
export function cancellingAuthored(base: Row = appBase()) {
  return applied(base, [...bookingRuleChain(base), cancellingLifecycle]);
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The released application (one compile per process). */
export function cancellingBookingRelease() {
  if (!fixture) {
    const base = appBase();
    const authored = cancellingAuthored(base);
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
 * CANCEL-EFFECTS-1 review fixes: the same Visit with a line table "Items"
 * whose lines own a booking role of their own ("Item unit", a line table can
 * own a role: Customize offers it), and a second cancelling move, Void
 * (Order -> Voided), that needs a staff approval, so the approved request's
 * press is driven on the page. Drop stays without an approval.
 */
export const LINES = id('entity.custom_visit_lines');
export const linesLifecycle = {
  ...cancellingLifecycle,
  states: ['Quote', 'Order', 'Contract', 'Dropped', 'Voided'].map((label) => ({
    label,
  })),
  transitions: [
    ...(cancellingLifecycle as unknown as { transitions: Row[] }).transitions,
    { label: 'Void', from: 'Order', to: 'Voided', cancels: true },
  ],
} as unknown as CustomizationPatch;

export function cancellingLinesAuthored(base: Row = appBase()) {
  const chain = bookingRuleChain(base);
  const lined = [
    ...chain,
    {
      kind: 'addLineTable',
      entity: visitId,
      label: 'Items',
      fields: [{ label: 'Name', type: 'text' }],
    },
  ] as CustomizationPatch[];
  const a = applied(base, lined) as never;
  const slot = draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: LINES,
        resourceEntityId: id('entity.custom_equipment'),
        role: 'item_unit',
        roleLabel: 'Item unit',
      },
    },
    [chain.at(-2)],
  );
  return applied(base, [
    ...lined,
    slot,
    linesLifecycle,
    { kind: 'requireApproval', entity: visitId, action: 'Void' },
  ] as unknown as CustomizationPatch[]);
}

let linesFixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function cancellingLinesRelease() {
  if (!linesFixture) {
    const base = appBase();
    const authored = cancellingLinesAuthored(base);
    authored.package = base.package;
    linesFixture = nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    );
  }
  return linesFixture;
}
