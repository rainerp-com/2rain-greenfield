/**
 * DELIVER-UNIT-1: the returned-unit company, whose Return opens a check, with
 * two record types more: a Collection whose Done also returns the unit of the
 * rental it links to, and a Sweep whose Done returns those of two rentals.
 */
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { edgesRelease, op } from './booking-edges-world.js';
import { composeReturnedUnit } from './returned-unit-setup.js';
import { entity, TYPES } from './three-in-one-setup.js';

const NS = 'northstar.app';
export const COLLECTION = 'custom_collections';
export const SWEEP = 'custom_sweeps';
export const doneOf = (type: string) => op(`${type}_action_done`);
export const RETURN_UNIT = op(`${TYPES.rental}_unit_return`);

const job = (
  type: string,
  label: string,
  links: readonly string[],
): CustomizationPatch[] =>
  [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    ...links.map((link) => ({
      kind: 'addLink',
      entity: entity(type),
      label: link,
      target: entity(TYPES.rental),
    })),
    {
      kind: 'declareLifecycle',
      entity: entity(type),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Finished', role: 'success' }],
      transitions: [{ from: 'Open', to: 'Finished', label: 'Done' }],
    },
    ...links.map((link) => ({
      kind: 'addLinkedStep',
      entity: entity(type),
      action: 'Done',
      link: `${NS}:relation.${type}_${link.toLowerCase()}`,
      operation: RETURN_UNIT,
    })),
  ] as CustomizationPatch[];

/** The unit of a rental may be exchanged while it is out. */
export const EXCHANGE_UNIT = `${TYPES.rental}_unit_exchange`;
const exchangeable = () =>
  draftSlotExchange(
    slotExchangeTargets(composeReturnedUnit().authored as never),
    { action: 'allowExchange', slotId: `${NS}:slot.${TYPES.rental}_unit` },
  ) as CustomizationPatch;

export const collectedUnitRelease = () =>
  edgesRelease(
    [
      exchangeable(),
      ...job(COLLECTION, 'Collections', ['Rental']),
      ...job(SWEEP, 'Sweeps', ['First', 'Second']),
    ],
    undefined,
    undefined,
    composeReturnedUnit(),
  );
