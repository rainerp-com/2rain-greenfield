/**
 * ACCRUE-1: "Expected and not here" as rows of the shared catalogue. One row is
 * one thing that came every month and is not here at a month-end, with its
 * amount, why it is expected, and what was drafted for it. It names no type, no
 * party and no account: the rules of the design (`no-bill-yet.ts`) say all.
 */
import {
  registerEngineSourceProvider,
  restsTogether,
  sourcesBeside,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
  type ProvidedSource,
} from './engine-sources.js';
import type { Condition } from './condition.js';
import {
  boundNoBillYet,
  NO_BILL_YET_ENGINE,
  noBillYetRulesOf,
  type BoundNoBillYet,
} from './no-bill-yet.js';
import type { NoBillYetState } from './no-bill-yet-work.js';
import { NO_BILL_YET_ROWS } from './step-catalog.js';

export const NO_BILL_YET_PROVIDER = NO_BILL_YET_ENGINE;
/** What its IDs begin with: the grammar of an ID has no “_” before the colon. */
const P = 'northstar.nobillyet';
export const NO_BILL_YET_SOURCE = NO_BILL_YET_ROWS;
/** With more rows, or more papers behind them, nothing is told. */
export const NO_BILL_YET_LIMIT = 2_000;
export const NO_BILL_YET = {
  rule: `${P}:column.rule`,
  with: `${P}:column.with`,
  withRecord: `${P}:column.with_record`,
  account: `${P}:column.account`,
  month: `${P}:column.month`,
  day: `${P}:column.owed_at`,
  state: `${P}:column.state`,
  amount: `${P}:column.amount`,
  currency: `${P}:column.currency`,
  lowest: `${P}:column.lowest`,
  highest: `${P}:column.highest`,
  why: `${P}:column.why`,
  last: `${P}:column.last_name`,
  lastRecord: `${P}:column.last_one`,
  draft: `${P}:column.draft_name`,
  draftRecord: `${P}:column.draft`,
  note: `${P}:column.note`,
  can: `${P}:column.can_be_drafted`,
} as const;
/** Numbered, because a choice stands in the order of its IDs. */
export const NO_BILL_YET_STATES: Readonly<Record<NoBillYetState, string>> = {
  missing: `${P}:state.s1_missing`,
  both: `${P}:state.s2_both`,
  overtaken: `${P}:state.s3_overtaken`,
  look: `${P}:state.s4_look`,
  asks: `${P}:state.s5_asks`,
  here: `${P}:state.s6_here`,
  soon: `${P}:state.s7_soon`,
  drafted: `${P}:state.s8_drafted`,
  stands: `${P}:state.s9_stands`,
  dismissed: `${P}:state.t1_dismissed`,
  came: `${P}:state.t2_came`,
};
export const NO_BILL_YET_STATE_WORDS: Readonly<Record<NoBillYetState, string>> =
  {
    missing: 'Not here',
    both: 'Twice in this month',
    overtaken: 'Drafted, not needed any more',
    look: 'Look first',
    asks: 'Posted, and something is asked',
    here: 'Here, not posted',
    soon: 'Late in a month that still runs',
    drafted: 'Drafted',
    stands: 'Posted for now',
    dismissed: 'Not expected',
    came: 'Came, look for which month',
  };
const local = (id: string) => id.split(':')[1]!.replaceAll('.', '_');
export const noBillYetPartId = (ruleId: string) => `${P}:part.${local(ruleId)}`;
export const noBillYetRuleOption = (ruleId: string) =>
  `${P}:rule.${local(ruleId)}`;

/** Everything a rule is worked out from. Every record of each list counts: what
 * a person does not see would be called missing. */
export function restsOfNoBillYet({
  papers,
  books,
  done,
  period,
  counted,
  alsoListIds = [],
}: Omit<BoundNoBillYet, 'id' | 'label' | 'numbers'>): EngineRests {
  const queryIds = [
    ...new Set([
      ...(books ? [books.statementQueryId, ...books.journalListIds] : []),
      ...alsoListIds,
      ...(done ? [done.bill.party.listQueryId] : []),
      ...papers.flatMap(({ listQueryId, party }) => [
        listQueryId,
        ...(party ? [party.listQueryId] : []),
      ]),
    ]),
  ].sort();
  const links = [
    // A line leads to its party by its own link, or by the record it is of.
    ...papers.flatMap(({ listQueryId, party, parent }) =>
      party
        ? [
            ...(parent
              ? [{ queryId: listQueryId, relationId: parent.relationId }]
              : []),
            {
              queryId:
                party.onParent && parent ? parent.listQueryId : listQueryId,
              relationId: party.relationId,
            },
          ]
        : [],
    ),
    ...(done
      ? [
          {
            queryId: done.bill.listQueryId,
            relationId: done.bill.relationId,
          },
          {
            queryId: done.bill.party.paperQueryId,
            relationId: done.bill.party.relationId,
          },
        ]
      : []),
  ];
  return {
    queryIds,
    wholeQueryIds: queryIds,
    fieldIds: [
      ...new Set(
        papers.flatMap(({ dayFieldId, amount }) => [
          dayFieldId,
          ...(period ? [period.fromFieldId, period.toFieldId] : []),
          ...(counted?.paid ? [counted.paid.onFieldId] : []),
          ...(done
            ? [
                ...(done.quantityFieldId ? [done.quantityFieldId] : []),
                done.bill.dayFieldId,
                done.bill.amountFieldId,
                done.bill.currencyFieldId,
                done.bill.stageFieldId,
                ...(done.bill.quantityFieldId
                  ? [done.bill.quantityFieldId]
                  : []),
              ]
            : []),
          ...(amount
            ? [
                amount.fieldId,
                ...('fieldId' in amount.currency
                  ? [amount.currency.fieldId]
                  : []),
              ]
            : []),
        ]),
      ),
    ].sort(),
    ...(links.length && { links }),
  };
}

/** With a list of another engine: everything that rests on, every part of it. */
export function restsWith(
  rule: BoundNoBillYet,
  sources: readonly ProvidedSource[],
): EngineRests {
  const own = restsOfNoBillYet(rule);
  const source = sources.find(
    ({ sourceId }) => sourceId === rule.counted?.sourceId,
  );
  if (!source) return own;
  const all = restsTogether([
    own,
    ...source.parts.map(({ rests }) => rests),
    ...source.columns.flatMap(({ columnId, rests }) =>
      rests &&
      [rule.counted!.dayColumnId, rule.counted!.quantityColumnId].includes(
        columnId,
      )
        ? [rests]
        : [],
    ),
  ]);
  // Of a part of it nobody can say how much is owed.
  return { ...all, wholeQueryIds: all.queryIds };
}

const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  empty: true,
});
const money = (
  columnId: string,
  label: string,
  adds = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: NO_BILL_YET.currency } },
  empty: true,
  ...(adds && { adds: true as const }),
});
const record = (
  columnId: string,
  label: string,
  typeIds: readonly string[],
  title: string,
): readonly EngineColumnDeclaration[] =>
  typeIds.length
    ? [
        {
          columnId,
          label,
          value: { kind: 'record', typeIds, title: { columnId: title } },
          empty: true,
        },
      ]
    : [];
const states = (
  operator: 'equal' | 'notEqual',
  ...of: readonly NoBillYetState[]
): Condition => ({
  kind: 'all',
  schemaVersion: 'v6',
  terms: of.map((state) => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator,
    left: { kind: 'engine', schemaVersion: 'v6', valueId: NO_BILL_YET.state },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: NO_BILL_YET_STATES[state] },
    },
  })),
});

/** The type of the journal a draft is, from the design. */
export const journalTypeOf = (def: unknown): readonly string[] => {
  const found = (
    ((def as { operations?: unknown } | null)?.operations ?? []) as readonly {
      lifecycle?: string;
      documentPosting?: { engine?: string; header?: { entity?: string } };
    }[]
  ).find(
    ({ lifecycle, documentPosting }) =>
      lifecycle !== 'retired' &&
      documentPosting?.engine === 'northstar.ledger:capability.general_ledger',
  );
  const entityId = found?.documentPosting?.header?.entity;
  return entityId ? [entityId] : [];
};

registerEngineSourceProvider({
  provider: NO_BILL_YET_PROVIDER,
  sources: (def): readonly EngineSourceDeclaration[] => {
    const rules = noBillYetRulesOf(def).flatMap((rule) => {
      const bound = boundNoBillYet(def, rule);
      return typeof bound === 'string' ? [] : [bound];
    });
    if (!rules.length) return [];
    const beside = rules.some(({ counted }) => counted)
      ? sourcesBeside(def, NO_BILL_YET_PROVIDER)
      : [];
    const papers = rules.flatMap((rule) => (rule.counted ? [] : rule.papers));
    const parties = [
      ...new Set(papers.flatMap(({ party }) => party?.entityId ?? [])),
    ].sort();
    const drafts = rules.some(({ books }) => books) ? journalTypeOf(def) : [];
    const shown = [
      NO_BILL_YET.rule,
      ...(parties.length ? [NO_BILL_YET.with] : []),
      ...(drafts.length ? [NO_BILL_YET.account] : []),
      NO_BILL_YET.month,
      NO_BILL_YET.day,
      NO_BILL_YET.state,
      NO_BILL_YET.amount,
      NO_BILL_YET.why,
      NO_BILL_YET.last,
      NO_BILL_YET.note,
    ];
    return [
      {
        sourceId: NO_BILL_YET_SOURCE,
        label: 'Expected and not here',
        row: 'One thing that comes every month and is not here at the end of a month.',
        explains:
          'It is expected when it came in enough of the months that are looked at, by the numbers of your company. The amount is what it came to in the months it came, divided by their number; costs are without the tax you get back. It is owed at the end of every month until it comes, or until somebody says that it will not. What brings goods in is not here: goods received without a bill are in the books already.',
        columns: [
          {
            columnId: NO_BILL_YET.rule,
            label: 'What',
            value: {
              kind: 'choice',
              options: rules.map(({ id, label }) => ({
                optionId: noBillYetRuleOption(id),
                label,
              })),
            },
          },
          // The list is known by its first text, so none stands here for nothing.
          ...(parties.length ? [text(NO_BILL_YET.with, 'With whom')] : []),
          ...record(
            NO_BILL_YET.withRecord,
            'With whom (record)',
            parties,
            NO_BILL_YET.with,
          ),
          ...(drafts.length ? [text(NO_BILL_YET.account, 'Account')] : []),
          text(NO_BILL_YET.month, 'For the month'),
          {
            columnId: NO_BILL_YET.day,
            label: 'Owed at',
            value: { kind: 'date' },
          },
          {
            columnId: NO_BILL_YET.state,
            label: 'State',
            value: {
              kind: 'choice',
              options: Object.entries(NO_BILL_YET_STATES).map(
                ([state, optionId]) => ({
                  optionId,
                  label: NO_BILL_YET_STATE_WORDS[state as NoBillYetState],
                }),
              ),
            },
          },
          money(NO_BILL_YET.amount, 'Amount', true),
          text(NO_BILL_YET.currency, 'Currency'),
          money(NO_BILL_YET.lowest, 'Lowest month'),
          money(NO_BILL_YET.highest, 'Highest month'),
          text(NO_BILL_YET.why, 'Why'),
          text(NO_BILL_YET.last, 'Last one'),
          ...record(
            NO_BILL_YET.lastRecord,
            'Last one (record)',
            [...new Set(papers.map(({ entityId }) => entityId))].sort(),
            NO_BILL_YET.last,
          ),
          text(NO_BILL_YET.draft, 'Entry'),
          ...record(
            NO_BILL_YET.draftRecord,
            'Entry (record)',
            drafts,
            NO_BILL_YET.draft,
          ),
          text(NO_BILL_YET.note, 'Note'),
          {
            columnId: NO_BILL_YET.can,
            label: 'Can be drafted',
            value: { kind: 'yesNo' },
          },
        ],
        parts: rules.map((rule) => ({
          partId: noBillYetPartId(rule.id),
          label: rule.label,
          rests: restsWith(rule, beside),
        })),
        speaksOf: 'now',
        companies: 'one',
        ownStep: true,
        order: [
          { columnId: NO_BILL_YET.day, direction: 'ascending' },
          { columnId: NO_BILL_YET.state, direction: 'ascending' },
          ...(parties.length
            ? [{ columnId: NO_BILL_YET.with, direction: 'ascending' as const }]
            : []),
        ],
        limits: { rows: NO_BILL_YET_LIMIT },
        ready: [
          {
            label: 'Expected and not here',
            views: [
              {
                label: 'To look at',
                columns: shown,
                sort: [
                  { column: NO_BILL_YET.day, direction: 'ascending' },
                  { column: NO_BILL_YET.state, direction: 'ascending' },
                ],
                conditions: states('notEqual', 'stands', 'dismissed'),
              },
              {
                label: 'Posted for now',
                columns: shown,
                conditions: states('equal', 'stands'),
              },
              { label: 'Everything', columns: shown },
            ],
            buttons: [
              ...(drafts.length
                ? [{ label: 'Draft the entry', does: 'draftNoBillYet' }]
                : []),
              { label: 'Say what it is', does: 'answerNoBillYet' },
              { label: 'What is regular', does: 'sayNoBillYet' },
            ],
          },
        ],
      },
    ];
  },
});
