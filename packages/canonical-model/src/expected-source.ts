/**
 * ACCRUE-1: "Expected and not here" as rows of the shared catalogue. One row is
 * one thing that came every month and is not here at a month-end, with its
 * amount, why it is expected, and what was drafted for it. It names no type, no
 * party and no account: the rules of the design (`expected.ts`) say all.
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
  boundExpected,
  EXPECTED_ENGINE,
  expectedRulesOf,
  type BoundExpected,
} from './expected.js';
import type { ExpectedState } from './expected-work.js';
import { EXPECTED_ROWS } from './step-catalog.js';

const P = EXPECTED_ENGINE;
export const EXPECTED_PROVIDER = P;
export const EXPECTED_SOURCE = EXPECTED_ROWS;
/** With more rows, or more papers behind them, nothing is told. */
export const EXPECTED_LIMIT = 2_000;
export const EXPECTED = {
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
export const EXPECTED_STATES: Readonly<Record<ExpectedState, string>> = {
  missing: `${P}:state.s1_missing`,
  both: `${P}:state.s2_both`,
  overtaken: `${P}:state.s3_overtaken`,
  look: `${P}:state.s4_look`,
  here: `${P}:state.s5_here`,
  soon: `${P}:state.s6_soon`,
  drafted: `${P}:state.s7_drafted`,
  stands: `${P}:state.s8_stands`,
  dismissed: `${P}:state.s9_dismissed`,
  came: `${P}:state.t1_came`,
};
export const EXPECTED_STATE_WORDS: Readonly<Record<ExpectedState, string>> = {
  missing: 'Not here',
  both: 'Twice in this month',
  overtaken: 'Drafted, not needed any more',
  look: 'Look first',
  here: 'Here, not posted',
  soon: 'Late in a month that still runs',
  drafted: 'Drafted',
  stands: 'Posted for now',
  dismissed: 'Not expected',
  came: 'Came, look for which month',
};
const local = (id: string) => id.split(':')[1]!.replaceAll('.', '_');
export const expectedPartId = (ruleId: string) => `${P}:part.${local(ruleId)}`;
export const expectedRuleOption = (ruleId: string) =>
  `${P}:rule.${local(ruleId)}`;

/** Everything a rule is worked out from. Every record of each list counts: what
 * a person does not see would be called missing. */
export function restsOfExpected({
  papers,
  books,
  done,
  period,
  counted,
  alsoListIds = [],
}: Omit<BoundExpected, 'id' | 'label' | 'numbers'>): EngineRests {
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
  rule: BoundExpected,
  sources: readonly ProvidedSource[],
): EngineRests {
  const own = restsOfExpected(rule);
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
  value: { kind: 'money', currency: { columnId: EXPECTED.currency } },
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
  ...of: readonly ExpectedState[]
): Condition => ({
  kind: 'all',
  schemaVersion: 'v6',
  terms: of.map((state) => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator,
    left: { kind: 'engine', schemaVersion: 'v6', valueId: EXPECTED.state },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value: EXPECTED_STATES[state] },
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
  provider: P,
  sources: (def): readonly EngineSourceDeclaration[] => {
    const rules = expectedRulesOf(def).flatMap((rule) => {
      const bound = boundExpected(def, rule);
      return typeof bound === 'string' ? [] : [bound];
    });
    if (!rules.length) return [];
    const beside = rules.some(({ counted }) => counted)
      ? sourcesBeside(def, P)
      : [];
    const papers = rules.flatMap((rule) => (rule.counted ? [] : rule.papers));
    const parties = [
      ...new Set(papers.flatMap(({ party }) => party?.entityId ?? [])),
    ].sort();
    const drafts = rules.some(({ books }) => books) ? journalTypeOf(def) : [];
    const shown = [
      EXPECTED.rule,
      ...(parties.length ? [EXPECTED.with] : []),
      ...(drafts.length ? [EXPECTED.account] : []),
      EXPECTED.month,
      EXPECTED.day,
      EXPECTED.state,
      EXPECTED.amount,
      EXPECTED.why,
      EXPECTED.last,
      EXPECTED.note,
    ];
    return [
      {
        sourceId: EXPECTED_SOURCE,
        label: 'Expected and not here',
        row: 'One thing that comes every month and is not here at the end of a month.',
        explains:
          'It is expected when it came in enough of the months that are looked at, by the numbers of your company. The amount is what it came to in the months it came, divided by their number; costs are without the tax you get back. It is owed at the end of every month until it comes, or until somebody says that it will not. What brings goods in is not here: goods received without a bill are in the books already.',
        columns: [
          {
            columnId: EXPECTED.rule,
            label: 'What',
            value: {
              kind: 'choice',
              options: rules.map(({ id, label }) => ({
                optionId: expectedRuleOption(id),
                label,
              })),
            },
          },
          // The list is known by its first text, so none stands here for nothing.
          ...(parties.length ? [text(EXPECTED.with, 'With whom')] : []),
          ...record(
            EXPECTED.withRecord,
            'With whom (record)',
            parties,
            EXPECTED.with,
          ),
          ...(drafts.length ? [text(EXPECTED.account, 'Account')] : []),
          text(EXPECTED.month, 'For the month'),
          {
            columnId: EXPECTED.day,
            label: 'Owed at',
            value: { kind: 'date' },
          },
          {
            columnId: EXPECTED.state,
            label: 'State',
            value: {
              kind: 'choice',
              options: Object.entries(EXPECTED_STATES).map(
                ([state, optionId]) => ({
                  optionId,
                  label: EXPECTED_STATE_WORDS[state as ExpectedState],
                }),
              ),
            },
          },
          money(EXPECTED.amount, 'Amount', true),
          text(EXPECTED.currency, 'Currency'),
          money(EXPECTED.lowest, 'Lowest month'),
          money(EXPECTED.highest, 'Highest month'),
          text(EXPECTED.why, 'Why'),
          text(EXPECTED.last, 'Last one'),
          ...record(
            EXPECTED.lastRecord,
            'Last one (record)',
            [...new Set(papers.map(({ entityId }) => entityId))].sort(),
            EXPECTED.last,
          ),
          text(EXPECTED.draft, 'Entry'),
          ...record(
            EXPECTED.draftRecord,
            'Entry (record)',
            drafts,
            EXPECTED.draft,
          ),
          text(EXPECTED.note, 'Note'),
          {
            columnId: EXPECTED.can,
            label: 'Can be drafted',
            value: { kind: 'yesNo' },
          },
        ],
        parts: rules.map((rule) => ({
          partId: expectedPartId(rule.id),
          label: rule.label,
          rests: restsWith(rule, beside),
        })),
        speaksOf: 'now',
        companies: 'one',
        ownStep: true,
        order: [
          { columnId: EXPECTED.day, direction: 'ascending' },
          { columnId: EXPECTED.state, direction: 'ascending' },
          ...(parties.length
            ? [{ columnId: EXPECTED.with, direction: 'ascending' as const }]
            : []),
        ],
        limits: { rows: EXPECTED_LIMIT },
        ready: [
          {
            label: 'Expected and not here',
            views: [
              {
                label: 'To look at',
                columns: shown,
                sort: [
                  { column: EXPECTED.day, direction: 'ascending' },
                  { column: EXPECTED.state, direction: 'ascending' },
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
                ? [{ label: 'Draft the entry', does: 'draftExpected' }]
                : []),
              { label: 'Say what it is', does: 'answerExpected' },
              { label: 'What is regular', does: 'sayExpected' },
            ],
          },
        ],
      },
    ];
  },
});
