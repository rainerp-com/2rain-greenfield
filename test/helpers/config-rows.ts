/**
 * CHECK-JOIN-1: things of a made-up trade that are lent out, on a record that has
 * stages of its own too, and clocks on such a record, for the tests of the walk.
 * No code names these types; every part is a change of Customize.
 */
import assert from 'node:assert/strict';

import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import type { CheckInput } from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';
import {
  check,
  entity,
  field,
  id,
  lines,
  link,
  operation,
  own,
  relation,
  stages,
  type,
  V,
} from './config-made-up.js';

/** Changes, one after another; one that needs to see the design is a function. */
type Change = Row | ((design: Row) => unknown);
export function rowsDesign(changes: readonly Change[]): Row {
  const base = hireBase();
  let design = base;
  const all: CustomizationPatch[] = [];
  for (const one of changes) {
    const next = typeof one === 'function' ? one(design) : one;
    all.push(...([next].flat() as CustomizationPatch[]));
    const applied = applyCustomizationPatches(base, all);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied).slice(0, 600),
    );
    design = (applied as { authored: Row }).authored;
  }
  return design;
}
export const roleOf = (owner: string, thing: string) =>
  id(`slot.custom_${owner}_${thing}`);
/** This type lends one of those, only while it stands in these stages. */
export const lends =
  (owner: string, thing: string): Change =>
  (design) => {
    const offers = bookableResourceTargets(design as never);
    const resource = draftBookableResource(offers, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(thing) },
    });
    const slot = draftBookingSlot(
      offers,
      bookingOwnerTargets(design as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          ...{ action: 'declare', role: thing, fulfilment: 'tracked' },
          ...{ maxBackdateDays: 1, roleLabel: 'Sled' },
          ...{ ownerEntityId: entity(owner), resourceEntityId: entity(thing) },
        },
      },
      [resource],
    );
    return [resource, slot];
  };
const lendsOnlyIn =
  (
    owner: string,
    thing: string,
    states: readonly string[],
    release: boolean,
  ): Change =>
  (design) =>
    draftBookingStates(bookingStatesTargets(design), {
      kind: 'limitBookingStates',
      bookingStates: {
        ...{ action: 'limit', slotId: roleOf(owner, thing), states },
        ...(release ? { release } : {}),
      },
    });
/** An outing that is planned, agreed and over, and lends a sled in these stages
 * alone; `release`: it leaves them only when none is lent any more. */
export const outing = (
  only: readonly string[] = ['Agreed'],
  release = true,
): Row =>
  rowsDesign([
    ...[type('Sled'), type('Outing')],
    stages('outing', ['Planned', 'Agreed', 'Agree'], ['Agreed', 'Over', 'End']),
    lends('outing', 'sled'),
    lendsOnlyIn('outing', 'sled', only, release),
  ]);

/** An errand with stages and with stops on it, and a clock on each. */
export const errand = (): Row => {
  const clocksOn =
    (one: string): Change =>
    (design) =>
      timeEntriesChange(design as never, { entityId: entity(one) });
  return rowsDesign([
    type('Errand'),
    stages(
      'errand',
      ['Asked', 'Going', 'Begin'],
      ['Going', 'Home', 'Come home'],
    ),
    lines('errand', 'Stops', [{ label: 'Street', type: 'text' }]),
    ...[clocksOn('errand'), clocksOn('errand_lines')],
  ]);
};
/** A company that has all there that bookings and clocks look for. */
export const ALL_SET_UP: CheckInput = {
  companies: [
    { name: 'north', setUp: [BUSINESS_ZONE.id, LINKED_WORKER.id, CALENDAR.id] },
  ],
};

/** A round of windows: its stops become tasks. The street of a stop has a box
 * that may stay empty by its form; `kept`: a check of the company asks for it at
 * every save, so it never does. */
export const windowRound = (kept = true): Row =>
  rowsDesign([
    type('Round'),
    lines('round', 'Stops', [{ label: 'Street', type: 'text' }]),
    ...(kept
      ? [
          check('round_lines', 'street', {
            ...{ ...V, kind: 'required', operand: own('round_lines_street') },
          }),
        ]
      : []),
    type('Task', [{ label: 'Street', type: 'text', required: true }]),
    link('task', 'Round', 'round'),
    {
      ...{ kind: 'declareDocumentGeneration', ...V, label: 'Hand out' },
      source: entity('round'),
      target: {
        ...{ kind: 'create', entity: entity('task'), repeat: 'once' },
        backLink: relation('task_round'),
        perLine: { relation: relation('round_lines_parent') },
        header: [
          { from: field('round_name'), to: field('task_name') },
          { from: field('round_lines_street'), to: field('task_street') },
        ],
      },
    },
  ]);
/** A bench job that may be made without its wood; `asked`: the button for its
 * slip is there only on one that says it. */
export const benchJob = (asked = true): Row =>
  rowsDesign([
    type('Bench', [{ label: 'Wood', type: 'text' }]),
    type('Slip'),
    link('slip', 'Bench', 'bench'),
    {
      ...{ kind: 'declareDocumentGeneration', ...V, label: 'Write it' },
      source: entity('bench'),
      target: {
        ...{ kind: 'create', entity: entity('slip'), repeat: 'once' },
        backLink: relation('slip_bench'),
        header: [{ from: field('bench_name'), to: field('slip_name') }],
      },
    },
    ...(asked
      ? [
          {
            ...{ kind: 'declareDocumentGeneration', ...V, label: 'Write it' },
            source: entity('bench'),
            target: {
              kind: 'condition',
              button: operation('bench_slip_generate'),
              facts: [
                { kind: 'field', field: field('bench_wood'), is: 'filled' },
              ],
            },
          },
        ]
      : []),
  ]);
