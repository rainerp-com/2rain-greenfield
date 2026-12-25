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
import { CHECK_TYPES, composeReturnedUnit } from './returned-unit-setup.js';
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

/** SERVICE-DUE-1 beside it: a unit is due for a check every 90 days, so the
 * check a return opens is the follow-up of that rule. */
const checkedAgain = (): CustomizationPatch[] =>
  [
    {
      kind: 'addField',
      entity: entity(CHECK_TYPES.check),
      field: { label: 'Checked on', type: 'date' },
    },
    {
      kind: 'declareDue',
      entity: entity(TYPES.unit),
      followUp: `${NS}:relation.${CHECK_TYPES.check}_fleet_unit`,
      label: 'Check due',
      every: '90',
      unit: 'day',
      soonDays: '7',
      doneStates: [`${NS}:state.${CHECK_TYPES.check}_ready`],
      doneDay: `${NS}:field.${CHECK_TYPES.check}_checked_on`,
    },
  ] as unknown as CustomizationPatch[];

export const collectedUnitRelease = (due = false) =>
  edgesRelease(
    [
      ...(due ? checkedAgain() : []),
      exchangeable(),
      ...job(COLLECTION, 'Collections', ['Rental']),
      ...job(SWEEP, 'Sweeps', ['First', 'Second']),
    ],
    undefined,
    undefined,
    composeReturnedUnit(),
  );
