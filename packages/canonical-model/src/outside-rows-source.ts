/**
 * BANK-LINK-1: what a connection brings, as rows any list can show: the connections
 * themselves, and every row they brought with what became of it. No service and no
 * source that is filled has a name here. Who is told is the database's to say
 * (0414): for the lines of an account whoever may match them, for a source without a
 * taker of its own the owner of the company.
 */
import { listsOf } from './books-sources.js';
import {
  registerEngineSourceProvider,
  registerTellingSource,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import {
  OUTSIDE_FEEDS_SOURCE,
  OUTSIDE_PROVIDER,
  OUTSIDE_ROWS_SOURCE,
  rowsTakers,
} from './outside-source-ids.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows, type Json } from './record-fact.js';

const P = OUTSIDE_PROVIDER;
const FEED_COLUMNS = {
  label: 'feed_name',
  service: 'feed_service',
  there: 'feed_account_there',
  fills: 'feed_fills',
  from: 'feed_from',
  good: 'feed_last_good',
  stands: 'feed_stands',
  why: 'feed_why',
  since: 'feed_broken_since',
  missing: 'feed_missing_days',
  firstMissing: 'feed_first_missing',
  lacks: 'feed_balance_lacks',
  waits: 'feed_waits',
  waitsAmount: 'feed_waits_amount',
  notShown: 'feed_not_shown',
  currency: 'feed_currency',
  key: 'feed_key_left',
  by: 'feed_made_by',
  mine: 'feed_mine',
} as const;
const ROW_COLUMNS = {
  feed: 'row_connection',
  day: 'row_day',
  words: 'row_words',
  amount: 'row_amount',
  currency: 'row_currency',
  quantity: 'row_quantity',
  unit: 'row_unit',
  state: 'row_state',
  became: 'row_became',
  hereDay: 'row_here_day',
  hereAmount: 'row_here_amount',
  hereWords: 'row_here_words',
  shown: 'row_not_shown',
  by: 'row_left_by',
  changed: 'row_changed_on',
} as const;
const ids = <K extends string>(of: Readonly<Record<K, string>>) =>
  Object.fromEntries(
    Object.entries<string>(of).map(([key, id]) => [key, `${P}:column.${id}`]),
  ) as Readonly<Record<K, string>>;
export const OUTSIDE_FEEDS = ids(FEED_COLUMNS);
export const OUTSIDE_ROWS = ids(ROW_COLUMNS);

export const OUTSIDE_FEED_STANDS = {
  works: 'It brings rows',
  first: 'It was not asked yet',
  passkey: 'It waits for the owner’s passkey',
  broken: 'It brings nothing now',
  paused: 'Paused: it is not asked',
  stopped: 'Stopped: it is not asked. End it to connect the account again',
  ended: 'Ended',
} as const;
/** Why a connection brings nothing, and what to do. A statement can be brought in
 * by file meanwhile, whichever it is. */
export const OUTSIDE_FEED_WHY = {
  keyRefused: 'The service does not take the key any more. Give a new one.',
  lapsed: 'The leave to read ran out at the service. Give a new key.',
  notReached: 'The service was not reached for a day. It is tried again.',
  busy: 'The service was too busy for a day. It is tried again.',
  contract:
    'The service sent something that cannot be used. Nothing of it was kept. It is tried again once a day.',
  otherAccount:
    'The service answered for another account. Nothing of it was kept.',
  otherCurrency:
    'The service answered in another currency. Nothing of it was kept.',
  personLeft:
    'The person who made it is no longer the owner, or may not match lines any more. End it and make it again.',
  accountTakesNone: 'The account it fills takes no more lines.',
  companyEnded: 'The company it fills is no longer active. It is not asked.',
  endless:
    'The service went on for a day and never came to an end, so nothing became a line. It is asked again once a day.',
} as const;
export const OUTSIDE_ROW_STATES = {
  pending: 'Pending',
  settled: 'Settled',
  gone: 'Taken back by the service',
} as const;
/** What became of a row: how it stands, and where it waits, why. */
export const OUTSIDE_ROW_BECAME = {
  stands: 'It is a line',
  kept: 'Kept here',
  pending: 'Not a line before it is settled',
  gone: 'Gone',
  early: 'Before the first day that was wanted',
  none: 'Nothing moved, so it is no line',
  left: 'Left as it is, by a person',
  waits_new: 'More of it is still to come',
  waits_ahead: 'Its day is still ahead',
  waits_alike: 'Is it the line that is here?',
  waits_changed: 'Is it the line that is here, changed?',
  waits_held:
    'It differs from the line, which is matched or on a reconciliation',
  waits_closed: 'It differs from the line, and the days are closed',
  waits_many:
    'It differs from the line; more than 20 changed in a day, so a person looks',
  waits_file: 'It differs from the line, which came by a file',
  waits_gone: 'The line it was is gone',
} as const;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const column = (
  columnId: string,
  label: string,
  value: EngineValue,
  empty = true,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value,
  ...(empty && { empty: true as const }),
});
const TEXT = { kind: 'text' } as const;
const DATE = { kind: 'date' } as const;
const money = (columnId: string): EngineValue => ({
  kind: 'money',
  currency: { columnId },
});
const count = (unit: string): EngineValue => ({ kind: 'count', unit });

// A break is told once, to who made the connection: one row for as long as it lasts.
registerTellingSource(OUTSIDE_FEEDS_SOURCE);

registerEngineSourceProvider({
  provider: P,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    // A page over it stands on a list that is kept for each company: that of the
    // journals where there is one, as the lines of the bank have it, else the first.
    const journals = rows(definition, 'operations').flatMap((one) => {
      const binding = one.documentPosting as Json | undefined;
      return active(one) && binding?.engine === JOURNAL_ENGINE
        ? [String((binding.header as Json).entity)]
        : [];
    });
    const every = rows(definition, 'entities').flatMap((one) =>
      active(one) ? [String(one.entityId)] : [],
    );
    const host = [
      ...listsOf(definition, journals),
      ...listsOf(definition, every),
    ].find((id) =>
      rows(definition, 'queries').some(
        (query) =>
          query.queryId === id &&
          (query.legalEntityScope as Json | undefined)?.cardinality ===
            'exactlyOne',
      ),
    );
    if (!host) return [];
    const F = OUTSIDE_FEEDS;
    const R = OUTSIDE_ROWS;
    const base = {
      parts: [
        {
          partId: `${P}:part.own`,
          label: 'Connections',
          // Who is told is the engine's to say, beyond that.
          rests: { queryIds: [host], fieldIds: [] },
        },
      ],
      speaksOf: 'now',
      companies: 'one',
      judged: true,
    } as const;
    return [
      {
        ...base,
        sourceId: OUTSIDE_FEEDS_SOURCE,
        label: 'Connections that bring rows',
        row: 'One connection to an outside service that brings rows by itself, or did.',
        explains:
          'It only reads. What is missing is said and never made up. While one brings nothing, a file does it. Where nothing stands under its balance, there was none, or nothing yet to compare it with.',
        limits: { rows: 1_000 },
        columns: [
          column(F.label, 'Connection', TEXT, false),
          column(F.service, 'Service', TEXT, false),
          column(F.there, 'Account there', TEXT, false),
          column(F.fills, 'It fills', TEXT),
          column(F.from, 'From', DATE, false),
          column(F.good, 'Last answered', DATE),
          column(F.stands, 'How it stands', choice(OUTSIDE_FEED_STANDS), false),
          column(F.why, 'Why', TEXT),
          column(F.since, 'Since', { kind: 'instant' }),
          column(F.missing, 'Days not shown whole', count('days')),
          column(F.firstMissing, 'The first of them', DATE),
          column(F.lacks, 'Missing to its balance', money(F.currency)),
          column(F.waits, 'Rows that wait for a person', count('rows')),
          column(F.waitsAmount, 'They come to', money(F.currency)),
          column(F.notShown, 'Rows it shows no more', count('rows')),
          column(F.currency, 'Currency', TEXT),
          column(F.key, 'Key not yet taken away there', TEXT),
          column(F.by, 'Made by', TEXT),
          column(F.mine, 'Yours', {
            kind: 'choice',
            options: [
              { optionId: 'yes', label: 'Yes', ofViewer: true },
              { optionId: 'no', label: 'No' },
            ],
          }),
        ],
        order: [{ columnId: F.label, direction: 'ascending' }],
        ready: [
          {
            label: 'Connections that bring rows',
            views: [
              {
                label: 'All',
                columns: [
                  F.label,
                  F.fills,
                  F.stands,
                  F.good,
                  F.why,
                  F.missing,
                  F.lacks,
                  F.waits,
                  F.key,
                ],
              },
            ],
            buttons: [
              { label: 'Connect a service', does: 'connectRows' },
              { label: 'Ask now', does: 'askRowsNow' },
              { label: 'New key', does: 'renewRowsKey' },
              { label: 'End', does: 'endRows' },
              { label: 'Key is taken away', does: 'rowsKeyGone' },
            ],
          },
        ],
      },
      {
        ...base,
        sourceId: OUTSIDE_ROWS_SOURCE,
        label: 'Rows from outside',
        row: 'One row as the service said it last, and what became of it here.',
        explains:
          'A pending row is no line yet. Where a row and the line here differ, both are shown, and a person says which counts.',
        limits: { rows: 100_000 },
        columns: [
          column(R.feed, 'Connection', TEXT, false),
          column(R.day, 'Day', DATE, false),
          column(R.words, 'Words', TEXT),
          column(R.amount, 'Amount', money(R.currency)),
          column(R.currency, 'Currency', TEXT),
          column(R.quantity, 'Quantity', {
            kind: 'quantity',
            unit: { columnId: R.unit },
          }),
          column(R.unit, 'Unit', TEXT),
          column(R.state, 'At the service', choice(OUTSIDE_ROW_STATES), false),
          column(
            R.became,
            'What became of it',
            choice(OUTSIDE_ROW_BECAME),
            false,
          ),
          column(R.hereDay, 'Day of the line here', DATE),
          column(R.hereAmount, 'Amount of the line here', money(R.currency)),
          column(R.hereWords, 'Words of the line here', TEXT),
          column(R.shown, 'The service shows it no more', TEXT),
          column(R.by, 'Left by', TEXT),
          column(R.changed, 'Last changed', DATE, false),
        ],
        order: [{ columnId: R.day, direction: 'descending' }],
        ready: [
          {
            label: 'Rows from outside',
            views: [
              {
                label: 'All',
                columns: [
                  R.feed,
                  R.day,
                  R.words,
                  R.amount,
                  R.quantity,
                  R.state,
                  R.became,
                  R.hereAmount,
                  R.hereWords,
                ],
              },
            ],
            buttons: rowsTakers().map(({ answer }) => answer),
          },
        ],
      },
    ];
  },
});
