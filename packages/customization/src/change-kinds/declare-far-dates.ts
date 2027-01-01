import { z } from 'zod';
import {
  FAR_DATE_DAYS,
  farDatesIn,
  isCompanyRecord,
  MOST_FAR_DATE_DAYS,
  MOST_STOCK_BACK_DAYS,
  stockBackDays,
  STOCK_BACK_DAYS,
  stockBackIn,
} from '../../../canonical-model/src/far-dates.js';
import { applyFarDates, stockDocuments } from '../apply/declare-far-dates.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A record type, and the distance its company named for it. */
export interface FarDatesOffer {
  readonly entityId: string;
  readonly label: string;
  readonly days: number | null;
  /** BILL-FIRST-1: how many days back its goods may be dated, a limit. */
  readonly of?: 'stockBack';
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const FarDatesPatch = z.strictObject({
  kind: z.literal('declareFarDates'),
  entity: draftId,
  /** Left out: a year again; of stock, what counts without this limit. */
  days: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,4})$/u)
    .optional(),
  /** BILL-FIRST-1: not a word about dates ahead, but how many days back goods
   * may be dated; on the company's own record, on every such document. */
  of: z.literal('stockBack').optional(),
});

type Row = Record<string, unknown>;
const entitiesOf = (def: Readonly<Row>) =>
  (def.entities ?? []) as readonly Row[];
export function farDatesOffers(definition: Readonly<Row>): FarDatesOffer[] {
  const named = new Map(
    farDatesIn(definition).map((one) => [one.entityId, one.days]),
  );
  const live = entitiesOf(definition).filter(
    (entity) => entity.lifecycle === 'active',
  );
  const back = new Map(
    stockBackIn(definition).map((one) => [one.entityId, one.days]),
  );
  const documents = stockDocuments(definition as Row);
  return [
    ...live.map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      days: named.get(String(entity.entityId)) ?? null,
    })),
    ...live
      .filter(
        ({ entityId }) =>
          isCompanyRecord(String(entityId)) ||
          documents.includes(String(entityId)),
      )
      .map((entity) => ({
        entityId: String(entity.entityId),
        label: isCompanyRecord(String(entity.entityId))
          ? 'All goods in and back'
          : String(entity.label),
        days: back.get(String(entity.entityId)) ?? null,
        of: 'stockBack' as const,
      })),
  ].sort(
    (left, right) =>
      Number('of' in left) - Number('of' in right) ||
      left.label.localeCompare(right.label),
  );
}

/** What the approver reads for each distance that is named, moved or gone. */
export function farDatesSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const days = (def: Readonly<Row>, id: string) =>
    farDatesIn(def).find((one) => one.entityId === id)?.days;
  const ids = [
    ...new Set([...farDatesIn(from), ...farDatesIn(to)].map((r) => r.entityId)),
  ];
  const limited = [
    ...new Set(
      [...stockBackIn(from), ...stockBackIn(to)].map((r) => r.entityId),
    ),
  ];
  const limit = (def: Readonly<Row>, id: string) =>
    stockBackDays(def, id) ?? STOCK_BACK_DAYS;
  const own = (def: Readonly<Row>, id: string) =>
    stockBackIn(def).find((one) => one.entityId === id)?.days;
  const back = limited
    .filter((id) => own(from, id) !== own(to, id))
    .map((id) => {
      const goods = isCompanyRecord(id)
        ? 'Every document that brings goods in or sends them back, and has no limit of its own,'
        : `“${String(entitiesOf(to).find((e) => e.entityId === id)?.label ?? id)}”`;
      return `${goods} ${backWords(limit(to, id))}; before, it ${backWords(limit(from, id))}. A closed month stays closed, and who may press the button does not change.`;
    });
  return ids
    .filter((id) => days(from, id) !== days(to, id))
    .map((id) => {
      const label = String(
        entitiesOf(to).find((e) => e.entityId === id)?.label ?? id,
      );
      const [was, now] = [days(from, id), days(to, id)];
      const say = (n: number | undefined) =>
        n === undefined
          ? `a year (${String(FAR_DATE_DAYS)} days)`
          : `${String(n)} days`;
      return `A form of “${label}” that asks for a date says so before the yes when the date is more than ${say(now)} ahead; before, after ${say(was)}. It only warns: the person can go on. Nothing that is saved changes.`;
    })
    .concat(back);
}
const backWords = (days: number) =>
  days === 0
    ? 'may be dated on no earlier day'
    : `may be dated up to ${String(days)} ${days === 1 ? 'day' : 'days'} back`;

/** GOING-OUT-1 descriptor: one schema for the form and the drafter. */
export const farDatesKind = defineChangeKind({
  kind: 'declareFarDates',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_FAR_DATES_INVALID',
    repairable: true,
    rules: [
      `declareFarDates names a listed record type and days, a whole number from 1 to ${String(MOST_FAR_DATE_DAYS)} written as text; without days the record type goes back to a year. It is refused when it changes nothing. With of "stockBack", a listed offer that says so, and days from 0 to ${String(MOST_STOCK_BACK_DAYS)}; without days its limit is taken off.`,
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'farDatesOffers', offers: farDatesOffers },
  apply: applyFarDates,
  drafter: {
    input: FarDatesPatch,
    guidance:
      'Warns of dates far off. days says after how many days a form does. Examples: "warn us when somebody books more than 90 days ahead", "our contracts run for five years, do not ask about that". Every form already warns after a year; days names another distance for one record type, and leaving days out goes back to a year. It is a warning that a person can pass, never a refusal: when a date must not be allowed at all, use addValidation. Publishing adds no permissions and changes no record. With of "stockBack" it is a limit and not a warning: how many days back a listed document that brings goods in or sends them back may be dated, or, on the offer “All goods in and back”, every such document that has no limit of its own. Counts, transfers, slips and units handed over keep 7 days. Examples: "our bills come two weeks after the goods, let us enter arrivals up to 30 days back", "arrivals are entered the same day, nothing earlier" (days "0"). Without a limit it is 7 days. A closed month stays closed whatever the limit is, and nobody gets a right by it.',
    examples: [
      {
        kind: 'declareFarDates',
        entity: 'northstar.app:entity.custom_example',
        days: '90',
      },
      {
        kind: 'declareFarDates',
        entity: 'northstar.app:entity.custom_example',
        of: 'stockBack',
        days: '30',
      },
    ],
  },
  builder: {
    // The Customize page asks for the heading without a name.
    reviewLabel: (label) =>
      label ? `Dates far away: “${label}”` : 'Dates far away',
    fields: [
      {
        name: 'days',
        label:
          'How many days (empty: a year ahead; of stock, no limit of its own)',
        control: 'text',
        maxLength: 5,
        now: (offer) => {
          const { days } = offer as FarDatesOffer;
          return days === null ? '' : String(days);
        },
      },
    ],
    offerInput: (offer) => {
      const { entityId, of } = offer as FarDatesOffer;
      return { entity: entityId, ...(of && { of }) };
    },
    offerLabel: (offer) => {
      const { label, days, of } = offer as FarDatesOffer;
      return `${label}${of ? ', how many days back it may be dated' : ', when a form says that a date is far ahead'}${days === null ? '' : ` (${String(days)} days now)`}`;
    },
    listed: true,
  },
});
