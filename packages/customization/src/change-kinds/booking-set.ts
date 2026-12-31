import { declareBookingSet } from '../apply/booking-set.js';
import { bookingSetRevision } from '../booking-set.js';
import {
  BookingSetDraft,
  bookingSetTargets,
  draftBookingSet,
} from '../booking-set.js';
import { defineChangeKind } from './descriptor.js';

/** CHANGE-KIND-SCAFFOLD-1: a booking set (X17-S4 slice 4b.1). */
export const bookingSet = defineChangeKind({
  kind: 'declareBookingSet',
  upgrade: true,
  takenOff: {
    holds: ['stock', 'check'],
    running: ['out', 'held'],
    seal: (patch) =>
      patch.choices
        ? {
            ...patch,
            setRevision: bookingSetRevision(
              patch.setId,
              patch.predecessor,
              patch.choices,
            ),
          }
        : patch,
  },
  replayBlockingId: { expected: (patch) => patch.setRevision },
  refusal: {
    code: 'CUSTOMIZE_BOOKING_SET_CONFLICT',
    repairable: true,
    rules: [
      'A booking set books 2 to 20 declared scheduled roles of one company-owned record type together, with a resource-row calendar that shows every role. A set name is permanent; a revision only appends roles; a retired set keeps Cancel and cannot be revised.',
    ],
  },
  targets: {
    key: 'bookingSets',
    offers: (definition) =>
      bookingSetTargets(
        definition as unknown as Parameters<typeof bookingSetTargets>[0],
      ),
  },
  apply: (authored, patch) => declareBookingSet(authored, patch),
  drafter: {
    input: BookingSetDraft,
    guidance:
      'Hold, Confirm and Cancel several scheduled roles of one owner record together, all or none (a delivery needs a truck and a technician). Choose 2-20 declared named roles of the same owner, in the order the dispatcher fills them. A role that is handed over and returned (tracked) cannot join a set; book it on its own. The owner needs a resource-row calendar showing those roles; add or revise one earlier in the same change set if needed. Each of Hold, Confirm and Cancel gets its own permission; a person confirms every set action. A set name is permanent; addRoles appends roles at the end and a set never loses a role; retire stops new holds and keeps Cancel.',
    toMembers: ({ input, definitionAfter, prior }) => [
      draftBookingSet(
        definitionAfter?.(prior) ??
          (() => {
            throw new Error(
              'A booking set is drafted against the published app.',
            );
          })(),
        input,
      ),
    ],
  },
  builder: { reviewLabel: () => 'Booking set' },
});
