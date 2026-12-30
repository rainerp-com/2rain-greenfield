/**
 * EXPLAIN-1: "Odd entries", one source over every rule a company made
 * (`odd-rules.ts`). Each rule is a part with the rights of all it goes by, and
 * each of its lists counts whole: whoever is kept to their own records, or may
 * not read one column of it, is told nothing of that rule, and only that
 * something is left out. A list, a report, a card or a workflow shows it like
 * any other source; no page and no source is named here.
 */
import type { Condition } from './condition.js';
import {
  engineSourceIndex,
  registerEngineSourceProvider,
  restsTogether,
  type EngineColumnDeclaration,
  type EngineRests,
  type ProvidedSource,
  type ReadySourceList,
} from './engine-sources.js';
import { listsOf } from './books-sources.js';
import {
  MAX_ODD_RULES,
  MOST_ODD_ROWS,
  oddColumns,
  oddRightProblem,
  oddRuleProblem,
  oddRulesOf,
  type OddRule,
} from './odd-rules.js';
import { sourceTitleFieldId } from './due-again-title.js';
import { rows } from './record-fact.js';
import { ODD, ODD_PROVIDER, ODD_SOURCE } from './odd-names.js';

export * from './odd-names.js';

export const oddPartId = ({ id }: Pick<OddRule, 'id'>) =>
  `${ODD_PROVIDER}:part.${id.split(':')[1]!}`;

/** What the reader needs of the design, kept with the declaration. */
export interface OddDetail {
  readonly rules: readonly OddRule[];
  /** The sources the rules go over, no more of each than its rules use and what
   * opens a row. */
  readonly bases: Readonly<Record<string, ProvidedSource>>;
  /** The list of each type "it is right" is written down on: its right says who
   * is told by whom. */
  readonly rightLists: Readonly<Record<string, string>>;
}

/** The column that names the record a row opens: the one its source names, for
 * itself or for what it came from, else its only one of records. */
export const opensColumn = (
  source: ProvidedSource,
): EngineColumnDeclaration | undefined => {
  const records = source.columns.filter(({ value }) => value.kind === 'record');
  const { columnId: named } = source.standsFor ?? source.cameFrom ?? {};
  return (
    records.find(({ columnId }) => columnId === named) ??
    (records.length === 1 ? records[0] : undefined)
  );
};

/** All its lists as whole: a rule never judges from a part. */
const whole = (all: readonly EngineRests[]): EngineRests => {
  const rests = restsTogether(all);
  return { ...rests, wholeQueryIds: rests.queryIds };
};

let planning = false;
/** The rules that hold together today, each with its source; the others are
 * idle, alone, and Customize says why. While they are worked out this source is
 * none, so that the catalogue never asks itself. */
export function standingOddRules(revision: unknown): readonly {
  readonly rule: OddRule;
  readonly source: ProvidedSource;
}[] {
  const rules = oddRulesOf(revision);
  if (!rules.length || planning) return [];
  planning = true;
  try {
    const index = engineSourceIndex(revision);
    return rules.slice(0, MAX_ODD_RULES).flatMap((rule) => {
      const source = index.of(rule.sourceId);
      return source && oddRuleProblem(revision, rule, source) === null
        ? [{ rule, source }]
        : [];
    });
  } finally {
    planning = false;
  }
}

/** The first rule that the company's own design took something from, or null. */
export function oddRulesStop(
  revision: unknown,
): { readonly id: string; readonly message: string } | null {
  const rules = oddRulesOf(revision);
  if (!rules.length) return null;
  return withoutOddRules(() => {
    const index = engineSourceIndex(revision);
    for (const rule of rules) {
      const message = index.ofCompany(rule.sourceId)
        ? oddRuleProblem(revision, rule, index.of(rule.sourceId))
        : oddRightProblem(revision, rule);
      if (message !== null) return { id: rule.id, message };
    }
    return null;
  });
}

/** The catalogue as a rule may go over it: without the odd entries. */
export const withoutOddRules = <T>(work: () => T): T => {
  const before = planning;
  planning = true;
  try {
    return work();
  } finally {
    planning = before;
  }
};

const says = (value: 'yes' | 'no'): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId: ODD.right },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'boolean', value: value === 'yes' },
  },
});
function ready(
  columnIds: ReadonlySet<string>,
  marks: boolean,
): ReadySourceList {
  const shown = [
    ODD.title,
    ODD.rule,
    ODD.day,
    ODD.amount,
    ODD.quantity,
    ODD.about,
    ODD.beside,
  ].filter((id) => columnIds.has(id));
  const sort = [{ column: ODD.day, direction: 'descending' as const }];
  return {
    label: 'Odd entries',
    views: [
      { label: 'Worth a look', columns: shown, sort, conditions: says('no') },
      ...(marks
        ? [
            {
              label: 'Said to be right',
              columns: [...shown, ODD.saidBy, ODD.saidOn, ODD.saidWhy].filter(
                (id) => columnIds.has(id),
              ),
              sort,
              conditions: says('yes'),
            },
          ]
        : []),
    ],
    ...(marks && {
      buttons: [{ label: 'It is right', does: 'sayRight' }],
    }),
  };
}

registerEngineSourceProvider({
  provider: ODD_PROVIDER,
  sources(revision) {
    const standing = standingOddRules(revision);
    if (!standing.length) return [];
    const text = (
      columnId: string,
      label: string,
      more: Partial<EngineColumnDeclaration> = {},
    ): EngineColumnDeclaration => ({
      columnId,
      label,
      value: { kind: 'text' },
      empty: true,
      ...more,
    });
    const figures = standing.map(
      ({ rule, source }) =>
        source.columns.find((c) => c.columnId === rule.figure)!.value.kind,
    );
    // What names or opens a record is told with the right to that name alone; a
    // rule is told without it.
    const openTypes = new Set<string>();
    const openRests: EngineRests[] = [];
    const fields = rows(revision, 'fields');
    const bases = new Map<string, ProvidedSource>();
    for (const { source } of standing) {
      if (bases.has(source.sourceId)) continue;
      const opens = opensColumn(source);
      const used = new Set(
        standing
          .filter((one) => one.source === source)
          .flatMap(({ rule }) => [...oddColumns(rule, source)]),
      );
      if (source.rowOf !== undefined) {
        openTypes.add(source.rowOf);
        const title = sourceTitleFieldId(fields, source.rowOf);
        openRests.push({
          queryIds: [],
          fieldIds: title === undefined ? [] : [title],
        });
      } else if (opens?.value.kind === 'record') {
        opens.value.typeIds.forEach((id) => openTypes.add(id));
        used.add(opens.columnId);
        if (opens.value.title) used.add(opens.value.title.columnId);
        openRests.push(
          ...source.columns.flatMap(({ columnId, rests }) =>
            rests &&
            (columnId === opens.columnId ||
              (opens.value.kind === 'record' &&
                columnId === opens.value.title?.columnId))
              ? [rests]
              : [],
          ),
        );
      }
      bases.set(source.sourceId, {
        ...source,
        columns: source.columns.filter(({ columnId }) => used.has(columnId)),
      });
    }
    const names = openRests.length ? { rests: whole(openRests) } : {};
    const types = [
      ...new Set(standing.flatMap(({ rule }) => rule.right?.entityId ?? [])),
    ];
    const reasons = standing.flatMap(
      ({ rule }) => rule.right?.whyFieldId ?? [],
    );
    const said = {
      rests: {
        ...whole([{ queryIds: listsOf(revision, types), fieldIds: [] }]),
        fieldIds: [...new Set(reasons)],
      },
    };
    const twice = standing.some(({ rule }) => rule.is.kind === 'twice');
    const columns: EngineColumnDeclaration[] = [
      ...(openTypes.size
        ? [
            {
              columnId: ODD.record,
              label: 'Opens',
              value: {
                kind: 'record' as const,
                typeIds: [...openTypes].sort(),
                title: { columnId: ODD.title },
              },
              empty: true as const,
              ...names,
            },
          ]
        : []),
      text(ODD.title, 'Entry', names),
      {
        columnId: ODD.rule,
        label: 'Rule',
        value: {
          kind: 'choice',
          options: standing.map(({ rule }) => ({
            optionId: rule.id,
            label: rule.label,
          })),
        },
      },
      { columnId: ODD.day, label: 'Day', value: { kind: 'date' } },
      ...(figures.includes('money')
        ? [
            {
              columnId: ODD.amount,
              label: 'Amount',
              value: {
                kind: 'money' as const,
                currency: { columnId: ODD.currency },
              },
              empty: true as const,
            },
            text(ODD.currency, 'Currency'),
          ]
        : []),
      ...(figures.some((kind) => kind !== 'money')
        ? [
            {
              columnId: ODD.quantity,
              label: 'Quantity',
              value: {
                kind: 'quantity' as const,
                unit: { columnId: ODD.unit },
              },
              empty: true as const,
            },
            text(ODD.unit, 'Unit'),
          ]
        : []),
      text(ODD.about, 'What it is'),
      text(ODD.lines, 'All its lines that are odd'),
      text(ODD.beside, 'Compared with'),
      ...(twice && openTypes.size
        ? [
            text(ODD.otherTitle, 'The other one', names),
            {
              columnId: ODD.other,
              label: 'The other one (record)',
              value: {
                kind: 'record' as const,
                typeIds: [...openTypes].sort(),
                title: { columnId: ODD.otherTitle },
              },
              empty: true as const,
              ...names,
            },
          ]
        : []),
      {
        columnId: ODD.right,
        label: 'Said to be right',
        value: { kind: 'yesNo' },
      },
      ...(types.length
        ? [
            text(ODD.saidBy, 'Said by', said),
            {
              columnId: ODD.saidOn,
              label: 'Said on',
              value: { kind: 'instant' as const },
              empty: true as const,
              ...said,
            },
            ...(reasons.length
              ? [text(ODD.saidWhy, 'Why it is right', said)]
              : []),
          ]
        : []),
    ];
    const ids = new Set(columns.map(({ columnId }) => columnId));
    return [
      {
        sourceId: ODD_SOURCE,
        label: 'Odd entries',
        row: 'One entry that a rule of the company calls worth a look, with what it was compared with.',
        explains:
          'Fixed rules find these; none of them says that something is wrong. What was taken back, and what takes something back, is left out; so is every figure of 0, and every row whose day is not among the days you look at.',
        columns,
        ...(openTypes.size && { standsFor: { columnId: ODD.record } }),
        parts: standing.map(({ rule, source }) => {
          const used = oddColumns(rule, source);
          return {
            partId: oddPartId(rule),
            label: rule.label,
            rests: whole([
              ...source.parts.map(({ rests }) => rests),
              ...source.columns.flatMap(({ columnId, rests }) =>
                rests && used.has(columnId) ? [rests] : [],
              ),
            ]),
          };
        }),
        speaksOf: 'now',
        companies: 'one',
        reaches: { column: { columnId: ODD.day }, days: 62, most: 1_830 },
        order: [
          { columnId: ODD.day, direction: 'descending' },
          { columnId: ODD.rule, direction: 'ascending' },
        ],
        limits: { rows: MOST_ODD_ROWS * MAX_ODD_RULES },
        ready: [ready(ids, types.length > 0)],
        detail: {
          rules: standing.map(({ rule }) => rule),
          bases: Object.fromEntries(bases),
          rightLists: Object.fromEntries(
            types.flatMap((typeId) =>
              listsOf(revision, [typeId]).map((queryId) => [typeId, queryId]),
            ),
          ),
        } satisfies OddDetail,
      },
    ];
  },
});
