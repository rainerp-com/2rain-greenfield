import { freeQuestions } from './booking-free-question.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, type Json } from './record-fact.js';

/** KIND-COUNT-1 as others may list it: bookings by kind that can no longer be
 * served. */
export const SHORT_OF_KIND_SOURCE = 'northstar.booking:source.short_of_kind';
export const SHORT_OF_KIND_COLUMNS = toldColumns('northstar.booking', [
  ['record', 'Booked for'],
  ['said', 'In words'],
  ['kind', 'Kind'],
  ['from', 'From'],
  ['until', 'Until'],
  ['asked', 'Asked for'],
  ['missing', 'Missing'],
]);

registerEngineSourceProvider({
  provider: 'northstar.booking',
  questions: freeQuestions,
  sources: (revision) =>
    sourceOfOneRecord(revision, {
      sourceId: SHORT_OF_KIND_SOURCE,
      label: 'More is asked for than there is',
      row: 'One booking by kind of which something is missing.',
      stays:
        'It stays on this page: when a unit is lost or taken out of use after it was promised, nothing else tells it here.',
      columns: SHORT_OF_KIND_COLUMNS,
      typeIds: rows(revision, 'operations').flatMap((one) => {
        const booking = one.booking as Json | undefined;
        return active(one) && booking?.kind === 'class'
          ? [String(booking.resourceEntity), String(booking.ownerEntity)]
          : [];
      }),
    }),
});
