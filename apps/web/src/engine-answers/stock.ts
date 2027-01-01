import {
  BILLED_BEYOND_COLUMNS,
  BILLED_BEYOND_SOURCE,
  BOOKED_COLUMNS,
  BOOKED_SOURCE,
  CREDIT_EXPECTED_COLUMNS,
  CREDIT_EXPECTED_SOURCE,
  CREDIT_SAID_COLUMNS,
  CREDIT_TO_GIVE_SOURCE,
  DRAFT_CREDIT_WAY,
  SLIP_COLUMNS,
  SLIP_SOURCE,
  TAKEN_COLUMNS,
  TAKEN_SOURCE,
  UNUSED_TIME_SOURCE,
} from '../../../../packages/canonical-model/src/stock-facts-source.js';
import {
  billedBeyondSaid,
  type BilledBeyondPage,
} from '../../../../packages/canonical-model/src/billed-beyond.js';
import type { BookedStock } from '../../../../packages/canonical-model/src/booked-stock.js';
import type { CreditsWaiting } from '../../../../packages/canonical-model/src/credits-waiting.js';
import type { ReturnCreditOffer } from '../../../../packages/canonical-model/src/return-credit.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { bookedStockWords } from '../booked-stock.js';
import {
  linePositionWords,
  returnCreditWords,
  slipPositionWords,
  type LinePositionWords,
} from '../line-position.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, notTold, row, toldOr } from './rows.js';

type Source = Pick<RecordPartAnswer, 'source' | 'columns'>;
/** The stock engine words its tables itself, a column only where it says
 * something; each stands under the column of the catalogue it is. */
function worded(
  { source, columns }: Source,
  tables: readonly LinePositionWords[],
): RecordPartAnswer | null {
  const [first] = tables;
  if (!first) return null;
  if (tables.every(({ status }) => status === 'withheld'))
    return {
      ...notTold(source, 'withheld'),
      title: first.heading,
      say: first.notes,
    };
  return {
    source,
    columns: named(columns),
    ...(tables.length > 1
      ? { caption: tables.map(({ heading }) => heading).join('; ') }
      : { title: first.heading }),
    rows: tables.flatMap((table, t) =>
      table.rows.map(({ line, cells }, k) =>
        row(
          columns,
          `${String(t)}/${String(k)}`,
          columns.map(({ label }) => {
            const at = table.columns.indexOf(label);
            return at < 0 ? null : at === 0 ? line : cells[at - 1];
          }),
        ),
      ),
    ),
    say: tables.flatMap(({ notes }) => notes),
  };
}

/** BOOKED-STOCK-1: what bookings hold of this item. */
function bookedAnswer(stock: BookedStock): RecordPartAnswer | null {
  const words = bookedStockWords(stock);
  if (!words) return null;
  if (words.status !== 'ready')
    return {
      ...notTold(
        BOOKED_SOURCE,
        words.status === 'withheld' ? 'withheld' : 'unread',
      ),
      say: [words.note],
    };
  return {
    source: BOOKED_SOURCE,
    columns: named(BOOKED_COLUMNS),
    rows: words.rows.map((cells, k) => row(BOOKED_COLUMNS, String(k), cells)),
    say: [words.note],
  };
}

/** SUPPLIER-CREDIT-1: billed goods that went back and wait for a credit. */
const creditAnswer = (waiting: CreditsWaiting): RecordPartAnswer => ({
  source: CREDIT_EXPECTED_SOURCE,
  columns: named(CREDIT_EXPECTED_COLUMNS),
  caption: 'Goods the supplier billed that went back and are not credited yet',
  rows: waiting.rows.map((one, k) =>
    row(CREDIT_EXPECTED_COLUMNS, String(k), [
      one.name,
      `${one.quantity} ${one.unit}`,
      `${one.sentBack} ${one.unit}`,
      one.amount,
    ]),
  ),
  say: [
    `Credit expected in all: ${waiting.totals.join(', ')}. Enter the supplier’s credit against the goods sent back, or take the goods in again.`,
  ],
});

/** BILL-TWICE-1: a line of an arrival of which more is billed than is there. */
const beyondAnswer = (page: BilledBeyondPage): RecordPartAnswer => ({
  source: BILLED_BEYOND_SOURCE,
  columns: named(BILLED_BEYOND_COLUMNS),
  rows: page.rows.map((one, k) =>
    row(BILLED_BEYOND_COLUMNS, String(k), [
      one.line,
      one.came,
      one.billed,
      one.bills,
    ]),
  ),
  say: billedBeyondSaid(page),
});

/** RETURN-CREDIT-1: on the page of a return, the way to the button of the record
 * the goods came back from; on that record the button stands with the others.
 * CREDIT-AHEAD-1: and what was billed ahead and not used, on its own page. */
export function creditAnswers(
  offers: readonly ReturnCreditOffer[],
  entityId: string,
): readonly RecordPartAnswer[] {
  const columns = CREDIT_SAID_COLUMNS;
  const said = (offer: ReturnCreditOffer, at: number) =>
    returnCreditWords(offer).map((words, k) =>
      row(columns, `${String(at)}/${String(k)}`, [words]),
    );
  const back = offers.filter(
    (one) => one.takeOperationId !== undefined && one.entityId !== entityId,
  );
  const unused = offers.filter((one) => one.takeOperationId === undefined);
  return [
    ...(back.length
      ? [
          {
            source: CREDIT_TO_GIVE_SOURCE,
            columns: named(columns),
            rows: back.flatMap((offer, at) => [
              ...said(offer, at),
              row(columns, `${String(at)}/of`, [
                'This covers everything that came back of',
                {
                  text: offer.recordName,
                  record: {
                    entityId: offer.entityId,
                    recordId: offer.recordId,
                  },
                },
              ]),
            ]),
            say: [],
            ways: back
              .filter(({ offered }) => offered)
              .map((offer) => ({
                wayId: DRAFT_CREDIT_WAY,
                label: offer.label,
                ...(back.length > 1 && { to: offer.recordName }),
                opens: {
                  record: {
                    entityId: offer.entityId,
                    recordId: offer.recordId,
                  },
                },
                sends: {
                  compositionAction: offer.operationId.replace(
                    ':operation.',
                    ':action.',
                  ),
                },
              })),
          },
        ]
      : []),
    ...(unused.length
      ? [
          {
            source: UNUSED_TIME_SOURCE,
            columns: named(columns),
            rows: unused.flatMap(said),
            say: [],
          },
        ]
      : []),
  ];
}

registerEngineSourceReader({
  provider: 'northstar.outstanding',
  recordSources: [
    TAKEN_SOURCE,
    SLIP_SOURCE,
    BOOKED_SOURCE,
    CREDIT_EXPECTED_SOURCE,
    CREDIT_TO_GIVE_SOURCE,
    UNUSED_TIME_SOURCE,
    BILLED_BEYOND_SOURCE,
  ],
  record: async (at, wants) => {
    const { view, record, company, companies, working } = at;
    const engines = composed(at);
    const read = (
      source: string,
      told: () => Promise<RecordPartAnswer | null>,
    ) => (wants(source) ? toldOr(source, told) : null);
    // A supplier belongs to every company, so its page asks for the one
    // company chosen; with several chosen there is none to answer for.
    const owing =
      company ?? (companies.length > 1 ? null : (companies[0] ?? working));
    const answers = await Promise.all([
      read(TAKEN_SOURCE, async () => {
        const figures =
          (company &&
            (await engines.lineStockPosition?.(view, company, record))) ||
          [];
        const credits = at.beside.returnCredits as Parameters<
          typeof linePositionWords
        >[1];
        return worded(
          { source: TAKEN_SOURCE, columns: TAKEN_COLUMNS },
          figures.flatMap((one) => linePositionWords(one, credits) ?? []),
        );
      }),
      read(SLIP_SOURCE, async () => {
        const slip =
          company && (await engines.slipStockPosition?.(view, company, record));
        const words = slipPositionWords(slip || null);
        return worded(
          { source: SLIP_SOURCE, columns: SLIP_COLUMNS },
          words ? [words] : [],
        );
      }),
      read(BOOKED_SOURCE, async () => {
        const stock =
          company && record.entityId.endsWith(':entity.item')
            ? await engines.bookedStock?.(view, company, record.recordId)
            : null;
        return stock ? bookedAnswer(stock) : null;
      }),
      read(CREDIT_EXPECTED_SOURCE, async () => {
        const waiting =
          owing && !record.archived
            ? await engines.creditsWaiting?.(
                view,
                owing,
                record,
                at.placed.has(CREDIT_EXPECTED_SOURCE),
              )
            : null;
        return waiting === 'withheld'
          ? notTold(CREDIT_EXPECTED_SOURCE, 'withheld')
          : waiting
            ? creditAnswer(waiting)
            : null;
      }),
      read(BILLED_BEYOND_SOURCE, async () => {
        const beyond =
          company && !record.archived
            ? await engines.billedBeyond?.(view, company, record)
            : null;
        return beyond === 'withheld'
          ? notTold(BILLED_BEYOND_SOURCE, 'withheld')
          : beyond
            ? beyondAnswer(beyond)
            : null;
      }),
    ]);
    return [
      ...answers.flatMap((one) => one ?? []),
      ...creditAnswers(
        (at.beside.returnCredits as readonly ReturnCreditOffer[] | undefined) ??
          [],
        record.entityId,
      ),
    ];
  },
});
