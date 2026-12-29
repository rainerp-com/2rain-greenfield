/**
 * ROUTES-3B: what goes out books what goes along, for the made-up type of
 * place-plan-fixture: three roles, a set over them, and two of them book what a
 * link names. Customize members only; no runtime code knows these words.
 */
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingSetTargets,
  customizationTargets,
  draftBookableResource,
  draftBookingSet,
  draftBookingSlot,
  draftResourceRowsRevision,
  bookingSetIds,
} from '../../packages/customization/src/index.js';
import {
  draftSlotDates,
  slotDatesTargets,
} from '../../packages/customization/src/booking-slot-dates.js';
import { draftBookingStates } from '../../packages/customization/src/booking-states.js';
import { at, local, MADE_UP, names } from './place-plan-fixture.js';

type Row = Record<string, unknown>;
export const FLIM = names(MADE_UP).tripType;
/** Who goes along: chosen by hand, and named by no link. */
export const NORPS = 'Norps';
export const [QUAX, DRELL, NORP] = ['quax', 'drell', 'norp'].map((role) =>
  at('slot', `${local(MADE_UP.trip)}_${role}`),
) as [string, string, string];
export const SET = bookingSetIds(FLIM, 'whole', true);

const bookable = (label: string) => (authored: Row) =>
  draftBookableResource(bookableResourceTargets(authored as never), {
    kind: 'declareBookableResource',
    bookableResource: {
      action: 'declare',
      entityId: at('entity', local(label)),
    },
  } as never);
const role =
  (key: string, roleLabel: string, books: string) => (authored: Row) =>
    draftBookingSlot(
      bookableResourceTargets(authored as never),
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: FLIM,
          resourceEntityId: at('entity', local(books)),
          role: key,
          roleLabel,
          fulfilment: 'scheduled',
        },
      } as never,
    );
export const setAct = (bookingSet: unknown) => (authored: Row) =>
  draftBookingSet(authored, { kind: 'declareBookingSet', bookingSet });
export const changeTimes = (allowed: boolean) =>
  setAct({ action: 'changeTimes', setId: SET.setId, allowed });
export const followLink = (
  slotId: string,
  relationId: string | null,
  mayBeEmpty = false,
) =>
  setAct({
    action: 'followLink',
    setId: SET.setId,
    slotId,
    relationId,
    mayBeEmpty,
  });
export const link = (label: string) => names(MADE_UP).carrier(label);
/** Its two dates follow what is booked in a role. */
export const datesFollow = (slotId: string) => (authored: Row) =>
  draftSlotDates(slotDatesTargets(authored), {
    action: 'allowDates',
    slotId,
    start: names(MADE_UP).trip('Leaves'),
    end: names(MADE_UP).trip('Home by'),
  });
/** Booked and moved in this stage alone. */
export const onlyWhile = (slotId: string, state: string) => (authored: Row) => {
  const patches = draftBookingStates(
    customizationTargets(authored as never).bookingStates!,
    {
      kind: 'limitBookingStates',
      bookingStates: { action: 'limit', slotId, states: [state] },
    } as never,
  );
  return patches.length === 1 ? patches[0] : { kind: 'changeSet', patches };
};

/** Three roles of what goes out, and all three as one set. */
export const bookedSet: readonly unknown[] = [
  {
    kind: 'addRecordType',
    label: NORPS,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  bookable(`${MADE_UP.trip} things`),
  bookable(NORPS),
  role('quax', 'Quax', `${MADE_UP.trip} things`),
  role('drell', 'Drell', `${MADE_UP.trip} things`),
  role('norp', 'Norp', NORPS),
  (authored: Row) =>
    draftResourceRowsRevision(authored, {
      kind: 'addCalendarResourceRowsRevision',
      label: 'Who has what',
      entity: FLIM,
    }),
  setAct({
    action: 'declare',
    ownerEntityId: FLIM,
    setKey: 'whole',
    setLabel: 'Whole flim',
    slotIds: [QUAX, DRELL, NORP],
  }),
];
export const setNow = (authored: Row) =>
  bookingSetTargets(authored as never)
    .find(({ entityId }) => entityId === FLIM)!
    .sets.find(({ setId }) => setId === SET.setId)!;
