import {
  HOW_FOLLOWED_SOURCE,
  KEPT_ON_HOLD_SOURCE,
  LOT_DAYS_WAY,
  MARKED_PLACE_SOURCE,
  NUMBER_MOVES_COLUMNS,
  NUMBER_MOVES_SOURCE,
  NUMBER_SAID_COLUMNS,
} from '../../../../packages/canonical-model/src/numbers-source.js';
import {
  partLook,
  type PartCell,
  type RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { STOCK_PART } from '../../../../packages/canonical-model/src/stock-part-ids.js';
import {
  type EngineRecordAt,
  registerEngineSourceReader,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import type {
  StockNumberTrace,
  TracedRecord,
} from '../../../../packages/postgres-provider/src/stock-number-trace.js';
import { lotExpiryWith } from '../daily-stock.js';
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

/** SHOP-STOCK-1: the way to the days of its lots, only where it leads somewhere
 * for this reader. */
async function lotDays(at: EngineRecordAt) {
  const { view, record, company } = at;
  const shown = await composed(at)
    .dailyStock?.shown(view as never)
    .catch(() => undefined);
  const dates = shown?.added.find(
    (one) =>
      one.item === record.recordId && (!company || one.company === company),
  );
  return shown?.lotExpiry && (shown.owner || dates)
    ? [
        {
          wayId: LOT_DAYS_WAY,
          label: 'Expiry dates of its lots',
          opens: 'thisPage' as const,
          with: lotExpiryWith(dates?.company ?? company, record.recordId),
        },
      ]
    : [];
}

registerEngineSourceReader({
  provider: 'northstar.numbers',
  recordSources: [
    HOW_FOLLOWED_SOURCE,
    NUMBER_MOVES_SOURCE,
    MARKED_PLACE_SOURCE,
    KEPT_ON_HOLD_SOURCE,
  ],
  record: async (at, wants) => {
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
    const source = thing ? HOW_FOLLOWED_SOURCE : MARKED_PLACE_SOURCE;
    // Said once, for what this record is, and not for each part of the engine.
    const note = await stockTracking
      ?.itemNote(view, record)
      .catch(() => 'unread' as const);
    if (!note) return [];
    if (note === 'unread') return [notTold(source, note)];
    if (place) return [said(MARKED_PLACE_SOURCE, note)];
    const followed = Object.entries(record.values).flatMap(([field, value]) =>
      field.endsWith(':field.item_tracking')
        ? (/:option\.item_tracking_(batch|unit)$/u.exec(String(value))?.[1] ??
          [])
        : [],
    )[0];
    const trace = stockNumbers?.trace;
    const answers = await Promise.all([
      wants(HOW_FOLLOWED_SOURCE)
        ? // A serial number has no date.
          (followed === 'batch' ? lotDays(at) : Promise.resolve([])).then(
            (ways) => ({ ...said(HOW_FOLLOWED_SOURCE, note), ways }),
          )
        : null,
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
  },
});
