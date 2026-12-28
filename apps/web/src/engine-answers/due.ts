import { SERVICE_BOOKED_SOURCE } from '../../../../packages/canonical-model/src/service-due-source.js';
import type { EngineRecordAt } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { slotBinding } from '../booking-task.js';
import type { LiveBookings } from '../booking-task.js';
import { bookingEndDay } from '../due-again.js';
import type { DueAnswer } from '../../../../packages/canonical-model/src/due-again.js';
import {
  SERVICE_COLUMNS,
  SERVICE_SOURCE,
} from '../../../../packages/canonical-model/src/service-due-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { DUE_REFUSALS } from '../due-again.js';
import { dueWords } from '../../../../packages/canonical-model/src/due-again-words.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, row } from './rows.js';
import { dueAgainOf } from '../../../../packages/canonical-model/src/due-again.js';

const NOTHING_DUE = 'Nothing is due again on this record.';
/** SERVICE-DUE-1: what is due on this record, or about it. */
export function dueAnswer(
  due: DueAnswer,
  own: string,
  source = SERVICE_SOURCE,
): RecordPartAnswer {
  const base = { source, columns: named(SERVICE_COLUMNS), rows: [] };
  if (due.kind !== 'due')
    return {
      ...base,
      say: [
        due.kind === 'unavailable'
          ? 'Not shown: you may not open every list this is worked out from.'
          : DUE_REFUSALS[due.kind],
      ],
    };
  const link = (entityId: string, recordId: string, title: string) => ({
    text: title || 'Open',
    record: { entityId, recordId },
  });
  return {
    ...base,
    ...(due.rows.length && { caption: `Worked out for ${due.today}` }),
    rows: due.rows.map((one, at) => {
      const words = dueWords(one);
      return row(
        SERVICE_COLUMNS,
        `${one.record.id}/${String(at)}`,
        [
          one.label,
          one.record.id === own
            ? null
            : link(one.record.entityId, one.record.id, one.title),
          one.about && one.about.id !== own
            ? link(one.about.entityId, one.about.id, one.about.title)
            : null,
          words.status,
          words.next,
          words.last,
          one.open
            ? link(one.open.entityId, one.open.id, one.open.title)
            : { text: '' },
        ],
        words.notes,
      );
    }),
    say: [
      ...(due.rows.length ? [] : [NOTHING_DUE]),
      ...(due.more
        ? [
            `${String(due.more)} more are not on this page. Finish or narrow what is shown to see them.`,
          ]
        : []),
      ...(due.withheld
        ? [
            `${String(due.withheld)} other kinds of due work are not shown: you may not open every list they are worked out from.`,
          ]
        : []),
    ],
  };
}

async function dueHere(at: EngineRecordAt): Promise<RecordPartAnswer[]> {
  const { view, record, company } = at;
  const { dueAgain } = composed(at);
  if (!company || record.archived || !dueAgain) return [];
  const { rules } = dueAgainOf(view.projections.surface.payload);
  if (
    !rules.some(
      (rule) =>
        rule.entityId === record.entityId ||
        rule.about?.entityId === record.entityId,
    )
  )
    return [];
  const due = await dueAgain.read(view as never, {
    company,
    record: { entityId: record.entityId, id: record.recordId },
  });
  return due.kind === 'undeclared' ? [] : [dueAnswer(due, record.recordId)];
}

/** What falls due on a booked unit before it is back. */
async function dueBooked(at: EngineRecordAt): Promise<RecordPartAnswer[]> {
  const { view, company } = at;
  const { dueAgain } = composed(at);
  const bookings = at.beside.bookings as LiveBookings | undefined;
  if (!company || !dueAgain || bookings?.status !== 'ready') return [];
  const { rules } = dueAgainOf(view.projections.surface.payload);
  const found: RecordPartAnswer[] = [];
  // One at a time: each read takes a database connection of its own.
  for (const [slotId, booking] of bookings.slots) {
    const until = bookingEndDay(booking.agreed.end, bookings.zone);
    const booked = slotBinding(view, slotId)?.resourceEntity;
    if (
      !booking.resourceId ||
      !until ||
      !rules.some(
        (rule) => rule.entityId === booked || rule.about?.entityId === booked,
      )
    )
      continue;
    const due = await dueAgain.read(view as never, {
      company,
      subjects: [booking.resourceId],
      until,
      // With the use not known a day may still fall inside the booking.
      show: ['overdue', 'soon', 'later', 'unknown'],
    });
    // Nothing due says nothing; an answer that is not whole is said.
    if (due.kind === 'due' && !due.rows.length && !due.withheld) continue;
    const unit = bookings.titles.get(booking.bookingId);
    const answer = dueAnswer(due, '', SERVICE_BOOKED_SOURCE);
    found.push({
      ...answer,
      ...(answer.caption && {
        caption: `${unit ? `${unit} is` : 'The booked record is'} booked until ${until}. The booking stands; plan this before, or choose another.`,
      }),
      say: answer.say.filter((one) => one !== NOTHING_DUE),
    });
  }
  const [first] = found;
  return first
    ? [
        {
          ...first,
          caption: found.flatMap(({ caption }) => caption ?? []).join(' '),
          rows: found.flatMap(({ rows }, k) =>
            rows.map((one) => ({ ...one, rowId: `${String(k)}/${one.rowId}` })),
          ),
          say: found.flatMap(({ say }) => say),
        },
      ]
    : [];
}

registerEngineSourceReader({
  provider: 'northstar.service',
  recordSources: [SERVICE_SOURCE, SERVICE_BOOKED_SOURCE],
  record: async (at, wants) => [
    ...(wants(SERVICE_SOURCE) ? await dueHere(at) : []),
    ...(wants(SERVICE_BOOKED_SOURCE) ? await dueBooked(at) : []),
  ],
});
