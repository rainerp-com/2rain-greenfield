/**
 * CALENDAR-SET-1: an owner sets the time zone of the business and the hour its
 * day begins, behind one entry of the catalogue. No operation carries that
 * right, so THIS HALF ASKS IT of the database, when the button is offered, when
 * it is read and at the yes: a person who is an owner of the business, never an
 * AI or an automation. The function that writes asks it once more (migration
 * `calendar_set`).
 *
 * The page is that of a company; what is set holds for the whole business.
 */
import type { Pool } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import { canonicalZone } from '../../canonical-model/src/date-time-field.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { billingPlansIn } from './billing-quote.js';
import { typeLabel } from './pick-list-read.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAnswers,
  StepChoice,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';

interface Held {
  readonly zone: string;
  /** `HH:MM`. */
  readonly dayBegins: string;
}
interface Standing extends Held {
  readonly today: string;
  /** The newest version there is, also one whose day has not come. */
  readonly version: number;
  readonly ahead: readonly (Held & { readonly from: string })[];
  /** The first and the last day a change can begin on. */
  readonly first: string;
  readonly last: string;
  /** This company has a calendar of its own. */
  readonly own: boolean;
  /** The business has another place with the same calendar. */
  readonly shared: boolean;
}

/** For a signed-in person on the page of one company. The database asks who. */
export class CalendarOfOwner {
  constructor(
    private readonly pool: Pool,
    private readonly person: TrustedRequestContext,
    private readonly companyId: string,
  ) {}

  /** Null: this person is no owner of the business. */
  standing(): Promise<Standing | null> {
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      async (client) =>
        (
          await client.query<{ standing: Standing }>(
            'SELECT platform.business_calendar_standing($1) AS standing',
            [this.companyId],
          )
        ).rows[0]!.standing,
    ).catch((error: unknown) => {
      if (codeOf(error) === '42501') return null;
      throw error;
    });
  }

  async mayChange(): Promise<boolean> {
    return (await this.standing()) !== null;
  }

  /** Whether days follow each other over the change: the moment it begins, and the
   * one just before it, are of its first day or of the one before it by the new
   * calendar too. The database asks it again. */
  async daysFollow(before: Held, next: Held, from: string): Promise<boolean> {
    return withTrustedRequestTransaction(
      this.pool,
      this.person,
      async (client) =>
        (
          await client.query<{ follow: boolean }>(
            `SELECT bool_and(((m.at AT TIME ZONE $4)-$5::time)::date IN ($1::date,$1::date-1)) AS follow
               FROM (SELECT ($1::date+$2::time) AT TIME ZONE $3 AS starts) s
              CROSS JOIN LATERAL (VALUES (s.starts),(s.starts-interval '1 microsecond')) m(at)`,
            [from, before.dayBegins, before.zone, next.zone, next.dayBegins],
          )
        ).rows[0]!.follow,
    );
  }

  /** `form` is the key of the form: the same form twice sets it once. */
  async change(
    form: string,
    { zone, dayBegins }: Held,
    from: string,
    seen: number,
  ): Promise<void> {
    await withTrustedRequestTransaction(this.pool, this.person, (client) =>
      client.query(
        'SELECT platform.business_calendar_change($1,$2,$3,$4::time,$5::date,$6)',
        [this.companyId, form, zone, dayBegins, from, seen],
      ),
    );
  }
}

const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;
const TOO_FAR =
  'This moves the clock by a whole day at once, so a day would be left out or come back. Change the time zone first, and the hour of the day from a later day on.';
const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** What the database says at the yes, as the entry words it. */
const REFUSALS: Readonly<Record<string, StepRefused>> = {
  'calendar.changedSince': refused('changed'),
  'calendar.sameAsBefore': refused('changed'),
  'calendar.companyOwn': refused('ownCalendar'),
  'calendar.sharedPlace': refused('sharedPlace'),
  'calendar.formOther': refused('changed'),
  'calendar.tooFarAtOnce': refused('unavailable', TOO_FAR),
  'calendar.dayNotOffered': refused(
    'unavailable',
    'That day has begun, or is too near or too far. Nothing was changed. Choose the day again.',
  ),
  'calendar.changeNotFutureDayStart': refused(
    'unavailable',
    'The change cannot begin on that day: the clocks are changed at the very hour the day begins. Nothing was changed. Choose another day.',
  ),
  'calendar.timeZoneUnknown': refused(
    'unavailable',
    'The database does not know this time zone. Nothing was changed. Choose a city beside it.',
  ),
};
const inWords = (error: unknown): StepRefused => {
  if (codeOf(error) === '42501') return refused('notAllowed');
  const known =
    codeOf(error) === '22023'
      ? REFUSALS['calendar.timeZoneUnknown']
      : error instanceof Error
        ? REFUSALS[error.message]
        : undefined;
  if (known) return known;
  throw error;
};

const zoneLabel = (zone: string) => zone.replaceAll('_', ' ');
/** Every time zone this program can reckon with, by its one name. */
const ZONES: readonly StepChoice[] = [
  ...new Set(
    [...Intl.supportedValuesOf('timeZone'), 'Etc/UTC'].flatMap(
      (name) => canonicalZone(name) ?? [],
    ),
  ),
]
  .sort()
  .map((id) => ({ id, label: zoneLabel(id) }));
const hourLabel = (at: string) => (at === '00:00' ? '00:00 (midnight)' : at);
/** The full hours from midnight to noon: a day that begins later than that is
 * not told from the day before. */
const HOURS = Array.from(
  { length: 13 },
  (_, hour) => `${String(hour).padStart(2, '0')}:00`,
);
/** What is offered, and what holds now where that is something else. */
const withNow = (
  choices: readonly StepChoice[],
  now: string,
  label: string,
): readonly StepChoice[] =>
  choices.some(({ id }) => id === now)
    ? choices
    : [{ id: now, label }, ...choices];

/** The price rules that count their days in another zone than this one, each by
 * the kind of record it charges. */
const rulesElsewhere = (view: RequestRuntimeView, zone: string) => {
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly sourceEntityId: string;
    }[];
  };
  return billingPlansIn(view.projections.surface.payload).flatMap(
    ({ bindings }) => {
      const its = bindings?.agreedInterval?.zone;
      const charged = queries.find(
        ({ queryId }) => queryId === bindings?.evidenceQueryId,
      );
      return its && its !== zone && charged
        ? [{ label: typeLabel(view, charged.sourceEntityId), zone: its }]
        : [];
    },
  );
};

export function calendarEngine(
  calendarOf: (view: RequestRuntimeView, companyId: string) => CalendarOfOwner,
): StepEngine {
  const of = (view: RequestRuntimeView, thing: StepThing) =>
    calendarOf(view, thing.recordId!);
  const wrong = (
    { zone, dayBegins, from }: StepAnswers,
    zones: readonly StepChoice[],
    hours: readonly StepChoice[],
    standing: Standing,
    before: Held,
  ): string | null =>
    !zones.some(({ id }) => id === zone)
      ? 'Choose a time zone from the list.'
      : !hours.some(({ id }) => id === dayBegins)
        ? 'Choose when the day begins from the list.'
        : !from || from < standing.first || from > standing.last
          ? `Choose a day from ${dayText(standing.first)} to ${dayText(standing.last)}.`
          : zone === before.zone && dayBegins === before.dayBegins
            ? 'This is how it is already. Choose another time zone or another hour.'
            : null;

  return {
    kind: 'setCalendar',
    may: async (view, thing) =>
      thing.recordId !== null && (await of(view, thing).mayChange()),
    read: async (view, thing, answers, { filled }) => {
      const standing = thing.recordId ? await of(view, thing).standing() : null;
      if (!standing) return refused('notAllowed');
      if (standing.own) return refused('ownCalendar');
      if (standing.shared) return refused('sharedPlace');
      // A change goes on top of the last one, also where its day is to come.
      const before: Held = standing.ahead.at(-1) ?? standing;
      const zones = withNow(ZONES, before.zone, zoneLabel(before.zone));
      const hours = withNow(
        HOURS.map((id) => ({ id, label: hourLabel(id) })),
        before.dayBegins,
        before.dayBegins,
      );
      const now = {
        kind: 'facts' as const,
        rows: [
          { label: 'Time zone now', value: zoneLabel(standing.zone) },
          {
            label: 'The day begins now at',
            value: hourLabel(standing.dayBegins),
          },
          ...standing.ahead.map(({ zone, dayBegins, from }) => ({
            label: `From ${dayText(from)}`,
            value: `${zoneLabel(zone)}, ${hourLabel(dayBegins)}`,
          })),
        ],
      };
      const mistyped = filled
        ? wrong(answers, zones, hours, standing, before)
        : null;
      const follows =
        !filled ||
        mistyped !== null ||
        (await of(view, thing)
          .daysFollow(
            before,
            { zone: answers.zone!, dayBegins: answers.dayBegins! },
            answers.from!,
          )
          .catch(inWords));
      if (typeof follows === 'object') return follows;
      const problem = mistyped ?? (follows ? null : TOO_FAR);
      if (!filled || problem !== null)
        return {
          kind: 'ask',
          parts: [now],
          starts: {
            zone: before.zone,
            dayBegins: before.dayBegins,
            from: standing.first,
          },
          choices: { zone: zones, dayBegins: hours },
          hints: [
            'It holds for every company of the business.',
            'A place that works past midnight lets its day begin later: with 04:00, what is done at two at night still counts for the day before.',
          ],
          problem,
        };
      const next: Held = {
        zone: answers.zone!,
        dayBegins: answers.dayBegins!,
      };
      const from = answers.from!;
      const rules = rulesElsewhere(view, next.zone);
      return {
        kind: 'review',
        parts: [
          ...(standing.ahead.length ? [now] : []),
          {
            kind: 'changes',
            rows: [
              {
                label: 'Time zone',
                now: zoneLabel(before.zone),
                becomes: zoneLabel(next.zone),
              },
              {
                label: 'The day begins at',
                now: hourLabel(before.dayBegins),
                becomes: hourLabel(next.dayBegins),
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              `It holds for every company of the business, from the start of ${dayText(from)} on.`,
              'What is dated already keeps its day: entries, stock, hours and invoices. No figure of a day that has begun moves.',
              'A booking that was made keeps its times and the time zone it was made in.',
              'What waits for a time that is set already, such as the next run of something that repeats, comes at that time. The one after it goes by the new time zone.',
              ...rules.map(
                ({ label, zone }) =>
                  `The price rule of “${label}” counts its days in ${zoneLabel(zone)}, and goes on doing so until it is changed in Customize. It may refuse to work out a charge for dates that are typed in the new time zone.`,
              ),
              'It cannot be taken back, only set again from a later day on.',
            ],
          },
        ],
        agreed: {
          version: standing.version,
          before: { zone: before.zone, dayBegins: before.dayBegins },
          next: { ...next },
          from,
          rules,
        },
        locks: null,
        run: ({ requestKey }) =>
          of(view, thing)
            .change(requestKey, next, from, standing.version)
            .then(
              () => ({
                kind: 'done' as const,
                says: [
                  `From ${dayText(from)} on the business lives by ${zoneLabel(next.zone)}, and its day begins at ${hourLabel(next.dayBegins)}.`,
                ],
              }),
              inWords,
            ),
      };
    },
  };
}
