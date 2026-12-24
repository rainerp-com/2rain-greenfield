/**
 * BOOKING-EDGES-1 with UNIT-EXCHANGE-1: two record types that book a unit,
 * exchange it and move it by their own actions, one with stock and one
 * without, made as an owner makes them.
 */
import assert from 'node:assert/strict';

import { NS } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import * as customization from '../../packages/customization/src/index.js';
import { bookingRuleTargets } from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { op, type edgesWorld } from './booking-edges-world.js';
import { composeThreeInOne, TYPES } from './three-in-one-setup.js';

type Patch = customization.CustomizationPatch;
const named = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const UNIT = TYPES.unit;
const entity = (type: string) => `${NS}:entity.${type}`;
export const TRAILER = 'custom_trailers';
/** What each books: a loader, which is stock, or a trailer, which is not. */
export const BOOKS = { custom_hires: UNIT, custom_loans: TRAILER } as const;
export type Hire = keyof typeof BOOKS;
export const HIRES = ['custom_hires', 'custom_loans'] as const;
export const STOPPED = ['out', 'awaiting_check'];

/** Made as an owner makes them: the record, its booking, its exchange, and
 * the steps by which its own actions move the loader. */
export function changes(): Patch[] {
  const { base, changes: own } = composeThreeInOne();
  const more: Patch[] = [];
  const add = (...patches: unknown[]) => more.push(...(patches as Patch[]));
  const now = () => {
    const applied = customization.applyCustomizationPatches(base, [
      ...own.map((change) => change.patch),
      ...more,
    ]);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const states = [
    { label: 'Out', role: 'inProgress' },
    { label: 'Awaiting check', role: 'attention' },
  ];
  const transitions = [
    { label: 'Hand out', from: 'Available', to: 'Out' },
    { label: 'Take back', from: 'Out', to: 'Available' },
    { label: 'Take to check', from: 'Out', to: 'Awaiting check' },
    { label: 'Checked', from: 'Awaiting check', to: 'Available' },
  ];
  add(
    { kind: 'extendLifecycle', entity: entity(UNIT), states, transitions },
    named('Trailers'),
    {
      kind: 'declareLifecycle',
      entity: entity(TRAILER),
      initial: 'Available',
      states: [{ label: 'Available', role: 'success' }, ...states],
      transitions,
    },
  );
  const trailer = customization.draftBookableResource(
    customization.bookableResourceTargets(now()),
    {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    },
  );
  for (const [type, label] of [
    [HIRES[0], 'Hires'],
    [HIRES[1], 'Loans'],
  ] as const)
    add(
      {
        ...named(label),
      },
      {
        kind: 'addLink',
        entity: entity(type),
        label: 'Loader',
        target: entity(BOOKS[type]),
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: entity(type),
        initial: 'Agreed',
        states: ['Agreed', 'On hire', 'Closed', 'Called off'].map((state) => ({
          label: state,
          role: 'inProgress',
        })),
        transitions: [
          { label: 'Start', from: 'Agreed', to: 'On hire' },
          { label: 'End', from: 'On hire', to: 'Closed' },
          { label: 'Call off', from: 'Agreed', to: 'Called off' },
        ],
      },
    );
  for (const type of HIRES) {
    const slot = customization.draftBookingSlot(
      customization.bookableResourceTargets(now()),
      customization.bookingOwnerTargets(now()),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(type),
          resourceEntityId: entity(BOOKS[type]),
          role: 'loader',
          roleLabel: 'Loader',
          fulfilment: 'tracked',
          maxBackdateDays: 2,
        },
      },
      type === HIRES[1] ? [trailer] : [],
    );
    add(...(type === HIRES[1] ? [trailer] : []), slot);
    if (type === HIRES[1])
      add(
        customization.draftResourceBlock(bookingRuleTargets(now()), {
          kind: 'declareResourceBlock',
          resourceBlock: {
            action: 'declare',
            resourceEntity: entity(TRAILER),
            fieldId: `${NS}:derived_state_field.machine.${TRAILER}`,
            values: STOPPED.map((state) => `${NS}:state.${TRAILER}_${state}`),
          },
        }),
      );
    const { slotId } = slot as { slotId: string };
    if (type === HIRES[0])
      add(
        customization.draftSlotStock(customization.slotStockTargets(now()), {
          action: 'linkStock',
          slotId,
          item: `${NS}:relation.${UNIT}_stock_item`,
          location: `${NS}:relation.${UNIT}_kept_at`,
          outLocation: `${NS}:relation.${UNIT}_out_at`,
        })[0],
      );
    add(
      draftSlotExchange(slotExchangeTargets(now()), {
        action: 'allowExchange',
        slotId,
      }),
      ...(
        [
          ['Start', 'hand_out'],
          ['End', 'take_to_check'],
        ] as const
      ).map(([action, move]) => ({
        kind: 'addLinkedStep',
        entity: entity(type),
        action,
        link: `${NS}:relation.${type}_loader`,
        operation: op(`${BOOKS[type]}_action_${move}`),
      })),
    );
  }
  return more;
}

type Edges = Awaited<ReturnType<typeof edgesWorld>>;
/** Units of the type this hire books, the stocked ones with their stock. */
export async function loaders(w: Edges, type: Hire, code: string, count = 2) {
  const units: string[] = [];
  const make = type === HIRES[0] ? await w.setting(code) : undefined;
  for (let i = 1; i <= count; i += 1) {
    const name = `Loader ${code}${String(i)}`;
    units.push(
      (make
        ? await make.unit(name)
        : await w.world.create(TRAILER, { name }, {})
      ).recordId,
    );
  }
  if (make) await openingStock(w.world, make.stock, make.kept, String(count));
  return units;
}
