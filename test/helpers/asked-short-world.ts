/**
 * ASKED-SHORT-1: a dance school whose groups ask for a room, and a workshop
 * whose jobs ask for parts. Made with Customize alone; the words are a test case
 * only, and no runtime code knows them.
 */
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from '../../packages/customization/src/index.js';
import { entity, relation, type Json } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const ROOM = 'custom_rooms';
export const EVENING = 'custom_evenings';
export const GROUP = 'custom_groups';
export const HOLD = `${EVENING}_room_hold`;
const named = { label: 'Name', type: 'text', required: true };
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };

export const SCHOOL_STEPS: readonly Step[] = [
  {
    name: 'Rooms, groups and their evenings',
    draft: () =>
      set([
        recordType('Rooms', [named]),
        recordType('Groups', [named]),
        recordType('Evenings', [named, { label: 'Fee', ...cad }]),
        link(entity(EVENING), 'Group', entity(GROUP), false),
      ]),
  },
  {
    name: 'An evening books a room',
    draft: (authored) => {
      const resources = bookableResourceTargets(authored as never);
      const resource = draftBookableResource(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(ROOM) },
      });
      return set([
        resource,
        draftBookingSlot(
          resources,
          bookingOwnerTargets(authored as never),
          {
            kind: 'declareBookingSlot',
            bookingSlot: {
              action: 'declare',
              ownerEntityId: entity(EVENING),
              resourceEntityId: entity(ROOM),
              role: 'room',
              roleLabel: 'Room',
            },
          },
          [resource],
        ),
      ]);
    },
  },
];
export const keepAsks = (
  entityId: string,
  more: Json = {},
  show = true,
): Json => ({
  kind: 'declareChangeHistory',
  entity: entityId,
  show,
  of: 'askedShort',
  ...more,
});
export const KEEP: Step = {
  name: 'What is not to be had is kept',
  draft: () =>
    keepAsks(entity(EVENING), {
      forWhom: relation(`${EVENING}_group`),
      worth: `northstar.app:field.${EVENING}_fee`,
    }),
};
export const ASKED_LIST =
  'northstar.app:surface.custom_asked_for_and_not_to_be_had_list';
