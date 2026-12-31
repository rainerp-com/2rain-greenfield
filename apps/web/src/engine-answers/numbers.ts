import {
  EXPIRED_ALLOWED_COLUMNS,
  EXPIRED_ALLOWED_SOURCE,
  HOW_FOLLOWED_SOURCE,
  KEPT_ON_HOLD_SOURCE,
  LOT_DAYS_COLUMNS,
  LOT_DAYS_SOURCE,
  LOTS_COLUMNS,
  LOTS_SOURCE,
  MARKED_PLACE_SOURCE,
  NUMBER_MOVES_COLUMNS,
  NUMBER_MOVES_SOURCE,
  NUMBER_SAID_COLUMNS,
  TAKES_FROM_STOCK_COLUMNS,
  TAKES_FROM_STOCK_SOURCE,
} from '../../../../packages/canonical-model/src/numbers-source.js';
import {
  partLook,
  type PartCell,
  type RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { isCompanyEntity } from '../../../../packages/canonical-model/src/role-choices.js';
import { STOCK_PART } from '../../../../packages/canonical-model/src/stock-part-ids.js';
import {
  type EngineRecordAt,
  registerEngineSourceReader,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { pickSourceWords } from '../../../../packages/postgres-provider/src/pick-source-action.js';
import type {
  StockNumberTrace,
  TracedRecord,
} from '../../../../packages/postgres-provider/src/stock-number-trace.js';
import { companyMomentWords } from '../../../../packages/runtime/src/company-time.js';
import type { LotExpiryView } from '../daily-stock.js';
import { composed } from './composed.js';
import { named, notTold, row, toldOr } from './rows.js';

const said = (source: string, words: string): RecordPartAnswer => ({
  source,
  columns: named(NUMBER_SAID_COLUMNS),
  rows: [row(NUMBER_SAID_COLUMNS, 'said', [words])],
  say: [],
});

/** LOT-SERIAL-2: every movement of one lot or serial number of an item. The
 * reader's own rights decided every row and every name before it came here. */
export function numberMovesAnswer(
  asked: string,
  trace: StockNumberTrace | 'unread' | null,
  companies: ReadonlyMap<string, string>,
  query: URLSearchParams = new URLSearchParams(),
): RecordPartAnswer {
  const name = partLook(NUMBER_MOVES_SOURCE);
  const look = {
    name,
    label: 'Lot or serial number',
    value: asked,
    beside: [...query].filter(([one]) => one !== name),
  };
  const base = {
    source: NUMBER_MOVES_SOURCE,
    columns: named(NUMBER_MOVES_COLUMNS),
    look,
  };
  if (trace === 'unread')
    return { ...base, state: 'unread', rows: [], say: [] };
  if (!trace) return { ...base, rows: [], say: [] };
  const several = companies.size > 1;
  const called = (id: string) => companies.get(id) ?? 'a company';
  const cell = (
    record: TracedRecord | null,
    companyId: string,
  ): PartCell | null =>
    record && {
      text: record.label,
      ...(record.open && {
        record: {
          entityId: record.entityId,
          recordId: record.recordId,
          companyId,
        },
      }),
    };
  return {
    ...base,
    ...(trace.found[0] && {
      caption: `Every movement of ${trace.found[0].number}`,
    }),
    rows: trace.found.flatMap((one) =>
      one.movements.map((m, at) =>
        row(NUMBER_MOVES_COLUMNS, `${one.company}/${String(at)}`, [
          { text: m.day, value: m.day },
          several ? called(one.company) : null,
          m.what,
          m.quantity.startsWith('-') ? m.quantity : `+${m.quantity}`,
          m.place,
          cell(m.document, one.company),
          cell(m.about, one.company),
          cell(m.party, one.company),
        ]),
      ),
    ),
    say: [
      ...(trace.more
        ? [
            'Only the first 500 movements are listed, so what is on hand now is not worked out.',
          ]
        : trace.found.map(
            ({ company, onHand }) =>
              `${several ? `${called(company)}: ` : ''}${
                onHand.length
                  ? `On hand now: ${onHand.map(({ place, quantity }) => `${quantity} at ${place}`).join(', ')}.`
                  : 'None of it is on hand now.'
              }`,
          )),
      ...(trace.withheld.length
        ? [
            `You may not see the stock movements of ${trace.withheld.map(called).join(', ')}.`,
          ]
        : []),
      ...(trace.found.length || trace.withheld.length === companies.size
        ? []
        : [`No stock ever moved under ${asked} for this item.`]),
    ],
  };
}

type LotsPage = LotExpiryView;
const MAY_NOT_SEE = (company: string) =>
  `You may not see the stock movements of ${company}, so its lots are not shown to you.`;
const NOBODY = 'A person without a name here';
/** SHOP-STOCK-1: the lots of one item in each company that gives them a day, and
 * what was entered and allowed there, also where that was turned off since. */
export function lotAnswers(
  every: readonly {
    readonly company: string;
    readonly zone: string | null;
    /** Its lots have a day there now. */
    readonly on: boolean;
    readonly page: LotsPage | 'withheld';
  }[],
  /** The companies by name; one alone is not named. */
  companies: ReadonlyMap<string, string>,
): readonly RecordPartAnswer[] {
  const pages = every.filter(
    ({ on, page }) =>
      on ||
      page === 'withheld' ||
      page.item?.dates.length ||
      page.item?.yeses.length,
  );
  const several = pages.length > 1;
  const called = (id: string) => companies.get(id) ?? 'a company';
  const of = (id: string) => (several ? called(id) : null);
  const at = (instant: string, zone: string | null) => ({
    text: companyMomentWords(instant, zone),
    value: instant,
  });
  const told = pages.flatMap((one) =>
    one.page === 'withheld' ? [] : [{ ...one, page: one.page }],
  );
  const now = told.filter(({ on }) => on);
  const hidden = pages.filter(({ page }) => page === 'withheld');
  /** What was written down: where some of it is hidden, that is said, whether
   * there is something or not. */
  const written = (
    source: string,
    columns: typeof LOT_DAYS_COLUMNS,
    rows: RecordPartAnswer['rows'],
    folded?: string,
  ): readonly RecordPartAnswer[] =>
    rows.length
      ? [
          {
            source,
            columns: named(columns),
            ...(folded && { folded }),
            rows,
            say: hidden.map(({ company }) => MAY_NOT_SEE(called(company))),
          },
        ]
      : hidden.length
        ? [notTold(source, 'withheld')]
        : [];
  const lots = now.flatMap(({ company, page }) =>
    [...Map.groupBy(page.lots, ({ lot }) => lot)].map(([lot, rows]) =>
      row(LOTS_COLUMNS, `${company}/${lot}`, [
        of(company),
        lot,
        rows.map(({ quantity, place }) => `${quantity} at ${place}`).join(', '),
        rows[0]!.expires
          ? { text: rows[0]!.expires, value: rows[0]!.expires }
          : 'No date',
        rows[0]!.expires ? (rows[0]!.expired ? 'Expired' : 'Good') : null,
      ]),
    ),
  );
  const expired = now.filter(({ page }) =>
    page.lots.some((lot) => lot.expired),
  );
  const allowed = told.flatMap(({ company, zone, page }) =>
    (page.item?.yeses ?? []).map((yes, k) =>
      row(EXPIRED_ALLOWED_COLUMNS, `${company}/${String(k)}`, [
        of(company),
        yes.lot,
        { text: yes.expires, value: yes.expires },
        yes.quantity,
        yes.by ?? NOBODY,
        at(yes.at, zone),
        yes.reason,
        yes.taken ? `${yes.taken} on ${yes.takenOn!}` : 'Not used',
      ]),
    ),
  );
  const days = told.flatMap(({ company, zone, page }) =>
    (page.item?.dates ?? []).map((one, k) =>
      row(LOT_DAYS_COLUMNS, `${company}/${String(k)}`, [
        of(company),
        one.lot,
        one.expires ?? 'Taken off',
        one.by ?? NOBODY,
        at(one.at, zone),
        one.reason,
      ]),
    ),
  );
  const here = pages.filter(({ on }) => on);
  const none = now.filter(({ page }) => !page.lots.length);
  return [
    ...(here.length
      ? [
          {
            source: LOTS_SOURCE,
            columns: named(LOTS_COLUMNS),
            rows: lots,
            say: [
              ...here.flatMap(({ company, page }) =>
                page === 'withheld' ? [MAY_NOT_SEE(called(company))] : [],
              ),
              ...none.map(
                ({ company }) =>
                  `No lot of this item is on hand${several ? ` in ${called(company)}` : ''}.`,
              ),
              ...(now.length ? ['A lot is good to the end of its day.'] : []),
              ...expired.map(
                ({ company, page }) =>
                  `${several ? `${called(company)}: ` : ''}${
                    page.rule.refuse
                      ? 'This company does not let an expired lot go out.'
                      : 'An expired lot is not shipped or taken without a yes, for one shipment or slip of the same person within a day.'
                  }`,
              ),
            ],
          },
        ]
      : []),
    ...written(EXPIRED_ALLOWED_SOURCE, EXPIRED_ALLOWED_COLUMNS, allowed),
    ...written(
      LOT_DAYS_SOURCE,
      LOT_DAYS_COLUMNS,
      days,
      `Show ${days.length === 1 ? '1 entry' : `${String(days.length)} entries`}`,
    ),
  ];
}

/** `batch` or `unit`; an item off the shelf has neither. */
const followedBy = (values: Readonly<Record<string, unknown>>) =>
  Object.entries(values).flatMap(([field, value]) =>
    field.endsWith(':field.item_tracking')
      ? (/:option\.item_tracking_(batch|unit)$/u.exec(String(value))?.[1] ?? [])
      : [],
  )[0];
/** The lots on hand of the companies where this item has days; and what was
 * entered and allowed in every company that has days for some item, for an owner
 * in each: turned off, that stays to be read. */
async function lotsOf(
  at: EngineRecordAt,
  wants: (...sources: string[]) => boolean,
): Promise<readonly RecordPartAnswer[]> {
  const { view, record, company, page } = at;
  const { dailyStock, pressTold } = composed(at);
  const shown = await dailyStock?.shown(view as never);
  if (!dailyStock || !shown?.lotExpiry) return [];
  const dating = shown.added.filter(({ part }) => part === 'lotExpiry');
  const on = new Set(
    dating.flatMap((one) => (one.item === record.recordId ? one.company : [])),
  );
  if (!on.size && !shown.owner && !dating.length) return [];
  const past = wants(EXPIRED_ALLOWED_SOURCE, LOT_DAYS_SOURCE);
  const names = new Map(
    (await page.companies()).map(
      ({ companyId, label }) => [companyId, label] as const,
    ),
  );
  const here = [
    ...new Set([
      ...on,
      // Only what is followed by lot ever had a day, and that never changes once
      // stock of it moved.
      ...(past && followedBy(record.values) === 'batch'
        ? [
            ...dating.map((one) => one.company),
            ...(shown.owner ? names.keys() : []),
          ]
        : []),
    ]),
  ].filter((one) => !company || one === company);
  const answers = lotAnswers(
    await Promise.all(
      here.map(async (one) => ({
        company: one,
        on: on.has(one),
        zone: (await pressTold?.zoneOf(view, one)) ?? null,
        page: await dailyStock.page(view as never, one, {
          itemId: record.recordId,
        }),
      })),
    ),
    names,
  );
  // An owner works in one company at least: none means they could not be read.
  return shown.owner && !names.size && past
    ? [
        ...answers.filter(({ source }) => source === LOTS_SOURCE),
        ...[EXPIRED_ALLOWED_SOURCE, LOT_DAYS_SOURCE]
          .filter((one) => wants(one))
          .map((one) => notTold(one, 'unread')),
      ]
    : answers;
}

/** How it is followed and where a number went, or what a place or a held record
 * says of itself. */
async function notesOf(
  at: EngineRecordAt,
  wants: (...sources: string[]) => boolean,
): Promise<readonly RecordPartAnswer[]> {
  const { view, record, company, query, page } = at;
  const { stockTracking, stockNumbers } = composed(at);
  const thing = STOCK_PART.thing.is(record.entityId);
  const place = STOCK_PART.place.is(record.entityId);
  if (!thing && !place)
    return wants(KEPT_ON_HOLD_SOURCE)
      ? [
          await toldOr(KEPT_ON_HOLD_SOURCE, async () => {
            const held =
              company &&
              (await stockNumbers?.heldFor?.(view, company, record.entityId, [
                record.recordId,
              ]));
            const words = held && held.get(record.recordId)?.long;
            return words ? said(KEPT_ON_HOLD_SOURCE, words) : null;
          }),
        ].flatMap((one) => one ?? [])
      : [];
  if (
    thing
      ? !wants(HOW_FOLLOWED_SOURCE, NUMBER_MOVES_SOURCE)
      : !wants(MARKED_PLACE_SOURCE)
  )
    return [];
  const source = !thing
    ? MARKED_PLACE_SOURCE
    : wants(HOW_FOLLOWED_SOURCE)
      ? HOW_FOLLOWED_SOURCE
      : NUMBER_MOVES_SOURCE;
  // Said once, by a part that was asked for, and not by each of the engine.
  const note = await stockTracking
    ?.itemNote(view, record)
    .catch(() => 'unread' as const);
  if (!note) return [];
  if (note === 'unread') return [notTold(source, note)];
  if (place) return [said(MARKED_PLACE_SOURCE, note)];
  const followed = followedBy(record.values);
  const trace = stockNumbers?.trace;
  const answers = await Promise.all([
    wants(HOW_FOLLOWED_SOURCE) ? said(HOW_FOLLOWED_SOURCE, note) : null,
    followed && trace && wants(NUMBER_MOVES_SOURCE)
      ? toldOr(NUMBER_MOVES_SOURCE, async () => {
          const asked = (query.get(partLook(NUMBER_MOVES_SOURCE)) ?? '')
            .trim()
            .slice(0, 80);
          const companies = new Map(
            asked
              ? (await page.companies()).map(
                  ({ companyId, label }) => [companyId, label] as const,
                )
              : [],
          );
          return numberMovesAnswer(
            asked,
            // No company at all: they could not be read, which is not "none".
            asked && !companies.size
              ? 'unread'
              : asked
                ? await trace(view, {
                    number: asked,
                    itemId: record.recordId,
                    companies: [...companies.keys()],
                  }).catch(() => 'unread' as const)
                : null,
            companies,
            query,
          );
        })
      : null,
  ]);
  return answers.flatMap((one) => one ?? []);
}

const LOT_SOURCES = [LOTS_SOURCE, EXPIRED_ALLOWED_SOURCE, LOT_DAYS_SOURCE];

/** For an owner alone, as the button that changes it. */
async function takesFromStock(
  at: EngineRecordAt,
): Promise<RecordPartAnswer | null> {
  const { dailyStock } = composed(at);
  const view = at.view as never;
  const shown = await dailyStock?.shown(view);
  if (!dailyStock || !shown?.pickList || !shown.owner) return null;
  const [chosen, offers] = await Promise.all([
    dailyStock.sheet.sources(view, at.record.recordId),
    dailyStock.sheet.offers(view, at.record.recordId),
  ]);
  return {
    source: TAKES_FROM_STOCK_SOURCE,
    columns: named(TAKES_FROM_STOCK_COLUMNS),
    rows: chosen.map((one) => {
      const words = pickSourceWords(
        at.view,
        one,
        offers.find(({ entityId }) => entityId === one.entityId),
      );
      return row(TAKES_FROM_STOCK_COLUMNS, one.entityId, [
        words.kind,
        words.stages,
        words.by,
        words.units,
      ]);
    }),
    say: chosen.length
      ? []
      : ['No kind of record takes goods from the stock of this company yet.'],
  };
}

registerEngineSourceReader({
  provider: 'northstar.numbers',
  recordSources: [
    HOW_FOLLOWED_SOURCE,
    NUMBER_MOVES_SOURCE,
    MARKED_PLACE_SOURCE,
    KEPT_ON_HOLD_SOURCE,
    ...LOT_SOURCES,
    TAKES_FROM_STOCK_SOURCE,
  ],
  record: async (at, wants) => {
    if (isCompanyEntity(at.record.entityId)) {
      const told = wants(TAKES_FROM_STOCK_SOURCE)
        ? await toldOr(TAKES_FROM_STOCK_SOURCE, () => takesFromStock(at))
        : null;
      return told ? [told] : [];
    }
    return (
      await Promise.all([
        notesOf(at, wants),
        // A serial number has no date; an item off the shelf still has its history.
        STOCK_PART.thing.is(at.record.entityId) && wants(...LOT_SOURCES)
          ? lotsOf(at, wants).catch(() =>
              LOT_SOURCES.filter((one) => wants(one)).map((one) =>
                notTold(one, 'unread'),
              ),
            )
          : [],
      ])
    ).flat();
  },
});
