import { ASKED_RECORD } from './engine-sources.js';
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
  EngineValue,
} from './engine-sources.js';
import { recordGetOf } from './record-fact.js';

/**
 * How an engine that tells of ONE record writes its declaration in
 * `engine-sources.ts`, so that each engine states only what is its own: the
 * types it speaks for, its columns, and what it rests on.
 */
export interface ToldColumn {
  readonly columnId: string;
  readonly label: string;
  readonly value?: EngineValue;
}
export const toldColumns = (
  namespace: string,
  /** `money`: an amount in the currency that stands in the column `currency`;
   * a day and a moment as such; the rest is said in words. */
  columns: readonly (readonly [
    local: string,
    label: string,
    kind?: 'money' | 'date' | 'instant',
  ])[],
): readonly ToldColumn[] =>
  columns.map(([local, label, kind]) => ({
    columnId: `${namespace}:column.${local}`,
    label,
    ...(kind && {
      value:
        kind === 'money'
          ? { kind, currency: { columnId: `${namespace}:column.currency` } }
          : { kind },
    }),
  }));
/** The column of a currency an amount goes with, for an answer about one. */
export const currencyOf = ({ value }: ToldColumn): { currency?: string } =>
  value?.kind === 'money' && typeof value.currency === 'object'
    ? { currency: value.currency.columnId }
    : {};

export function sourceOfOneRecord(
  revision: unknown,
  source: Pick<EngineSourceDeclaration, 'sourceId' | 'label' | 'row'> & {
    readonly columns: readonly ToldColumn[];
    /** The record types whose page it can tell of. */
    readonly typeIds: readonly string[];
    /** The types whose reads it rests on, beyond those. */
    readonly restsOn?: readonly string[];
    readonly rows?: number;
    readonly ways?: EngineSourceDeclaration['ways'];
    readonly form?: EngineSourceDeclaration['form'];
    readonly stays?: string;
  },
): readonly EngineSourceDeclaration[] {
  const typeIds = [...new Set(source.typeIds)].sort();
  const queryIds = [...new Set([...typeIds, ...(source.restsOn ?? [])])]
    .flatMap((typeId) => {
      const get = recordGetOf(revision, typeId);
      return get ? [String(get.queryId)] : [];
    })
    .sort();
  if (!typeIds.length || !queryIds.length) return [];
  const of = `${source.sourceId.split(':')[0]!}${ASKED_RECORD}`;
  return [
    {
      sourceId: source.sourceId,
      label: source.label,
      row: source.row,
      columns: [
        {
          columnId: of,
          label: 'Record',
          value: { kind: 'record', typeIds },
        },
        ...source.columns.map(
          ({ columnId, label, value }): EngineColumnDeclaration => ({
            columnId,
            label,
            value: value ?? { kind: 'text' },
            empty: true,
          }),
        ),
      ],
      narrowedBy: [of],
      companies: 'one',
      judged: true,
      ofOneRecord: true,
      parts: [
        {
          partId: source.sourceId.replace(':source.', ':part.'),
          label: source.label,
          rests: { queryIds, fieldIds: [] },
        },
      ],
      speaksOf: 'now',
      order: [],
      ...(source.ways && { ways: source.ways }),
      ...(source.form && { form: source.form }),
      ...(source.stays && { stays: source.stays }),
      limits: { rows: source.rows ?? 1_000 },
    },
  ];
}
