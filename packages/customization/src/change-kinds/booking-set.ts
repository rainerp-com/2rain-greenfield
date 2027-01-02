import { declareBookingSet } from '../apply/booking-set.js';
import {
  BOOKING_SET_MAX,
  bookingSetAct,
  BookingSetDraft,
  bookingSetRevision,
  bookingSetSays,
  bookingSetTargets,
  draftBookingSet,
  NEW_SET,
  newBookingSet,
  rolesForSet,
  revisedBookingSet,
  type BookingSetTarget,
} from '../booking-set.js';
import { defineChangeKind } from './descriptor.js';

const rolesOf = (offer: unknown) =>
  rolesForSet(offer as BookingSetTarget).map(({ slotId, roleLabel }) => ({
    value: slotId,
    label: roleLabel,
  }));
const says = (offer: unknown) =>
  offer
    ? [
        ...(rolesOf(offer).length > 1
          ? [{ value: NEW_SET, label: 'A new set: book several together' }]
          : []),
        ...bookingSetSays(offer as BookingSetTarget),
      ]
    : [];
const whenNew = { field: 'say', value: NEW_SET };

/** CHANGE-KIND-SCAFFOLD-1: a booking set (X17-S4 slice 4b.1). */
export const bookingSet = defineChangeKind({
  kind: 'declareBookingSet',
  upgrade: true,
  takenOff: {
    holds: ['stock', 'check'],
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
      'A booking set books 2 to 20 declared scheduled roles of one company-owned record type together, with a resource-row calendar that shows every role. A set name is permanent; a revision only appends roles; a retired set keeps Cancel and cannot be revised. It may say that its times can be changed, and which link of the record names what a role books.',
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
      'Hold, Confirm and Cancel several scheduled roles of one owner record together, all or none (a delivery needs a truck and a technician). Choose 2-20 declared named roles of the same owner, in the order the dispatcher fills them. A role that is handed over and returned (tracked) cannot join a set; book it on its own. The owner needs a resource-row calendar showing those roles; add or revise one earlier in the same change set if needed. Each of Hold, Confirm and Cancel gets its own permission; a person confirms every set action. A set name is permanent; addRoles appends roles at the end and a set never loses a role; retire stops new holds and keeps Cancel. changeTimes (allowed true or false): all that is booked together can be moved to other times at once; its permission is given by name. followLink: a listed role books what a listed link of the record names; mayBeEmpty true leaves the role out while the link is empty; relationId null: chosen by hand again.',
    hidden: ['say', 'owner', 'setName', 'roles'],
    // Two acts of the form need the offers only; the others the design.
    toMembers: ({ input, definitionAfter, prior, local }) => {
      const sets = local().bookingSets ?? [];
      // The form sends one of its choices: another act that is written into it
      // by hand is refused before the design is looked at.
      const { say, owner } = BookingSetDraft.parse(input);
      if (
        say !== undefined &&
        !says(sets.find(({ entityId }) => entityId === owner)).some(
          ({ value }) => value === say,
        )
      )
        throw new Error('Choose one of the listed changes.');
      const design = () =>
        definitionAfter?.(prior) ??
        (() => {
          throw new Error(
            'A booking set is drafted against the published app.',
          );
        })();
      return (
        newBookingSet(design, sets, input) ?? [
          revisedBookingSet(sets, bookingSetAct(input)) ??
            draftBookingSet(design(), input),
        ]
      );
    },
  },
  builder: {
    reviewLabel: () => 'Booking set',
    fields: [
      {
        name: 'say',
        label: 'What to change about what is booked together',
        control: 'select',
        required: true,
        options: says,
      },
      {
        name: 'setName',
        label: 'Name of the new set. It stays',
        control: 'text',
        maxLength: 120,
        when: whenNew,
        shown: (offer) => rolesOf(offer).length > 1,
      },
      {
        name: 'roles',
        label: 'What it books together, in the order a person fills it in',
        control: 'ordered',
        places: BOOKING_SET_MAX,
        asMany: true,
        when: whenNew,
        options: rolesOf,
        shown: (offer) => rolesOf(offer).length > 1,
      },
    ],
    offerInput: (offer) => ({ owner: (offer as BookingSetTarget).entityId }),
    offerNote: (offer) =>
      rolesOf(offer).length > 1
        ? 'A new set is held, confirmed and cancelled as one: all of it or nothing. Where no calendar shows all it books, one of the same name comes with it. Each of the three acts has a right of its own. What was booked before stays as it is.'
        : null,
    fromDesign: true,
    offerLabel: (offer) =>
      `${(offer as BookingSetTarget).ownerLabel}: what it books together`,
    listed: true,
    offered: (offer) => says(offer).length > 0,
  },
});
