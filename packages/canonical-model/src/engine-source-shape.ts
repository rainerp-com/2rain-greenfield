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
  columns: readonly (readonly [local: string, label: string])[],
): readonly ToldColumn[] =>
  columns.map(([local, label]) => ({
    columnId: `${namespace}:column.${local}`,
    label,
  }));

export function sourceOfOneRecord(
  revision: unknown,
  source: Pick<EngineSourceDeclaration, 'sourceId' | 'label' | 'row'> & {
    readonly columns: readonly ToldColumn[];
    /** The record types whose page it can tell of. */
    readonly typeIds: readonly string[];
    /** The types whose reads it rests on, beyond those. */
    readonly restsOn?: readonly string[];
    readonly rows?: number;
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
  const of = `${source.sourceId.split(':')[0]!}:column.of_record`;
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
      narrowedBy: [{ columnId: of }],
      parts: [
        {
          partId: source.sourceId.replace(':source.', ':part.'),
          label: source.label,
          rests: { queryIds, fieldIds: [] },
        },
      ],
      speaksOf: 'now',
      order: [],
      limits: { rows: source.rows ?? 1_000 },
    },
  ];
}
