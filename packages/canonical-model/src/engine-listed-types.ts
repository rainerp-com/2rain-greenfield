/**
 * SOURCES-MORE-1: what an engine whose rows stand on records needs to say of
 * their types: their label, the list whose right they rest on, and the fields
 * that name one. Lines are record types too, with a list of their own.
 */
import type {
  EngineColumnDeclaration,
  EngineRests,
  EngineSourceDeclaration,
} from './engine-sources.js';
import { companyListOf, titlesOf } from './company-lists.js';

export interface ListedType {
  readonly entityId: string;
  readonly label: string;
  readonly queryId: string;
  readonly titleFieldIds: readonly string[];
}

type Row = Readonly<Record<string, unknown>>;
export const designRows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
export const designTarget = (value: unknown): string =>
  String((value as Row | null | undefined)?.targetId);

/** The types of these that belong to a company and have a list, in the order of
 * their IDs. A type that every company shares has no company's list. */
export const listedTypes = (
  revision: unknown,
  entityIds: Iterable<string>,
): readonly ListedType[] =>
  [...new Set(entityIds)].sort().flatMap((entityId) => {
    const queryId = companyListOf(revision, entityId, true);
    if (queryId === undefined) return [];
    const entity = designRows(revision, 'entities').find(
      (one) => one.entityId === entityId,
    );
    return [
      {
        entityId,
        label: String(entity?.label ?? entityId),
        queryId,
        titleFieldIds: titlesOf(revision, entityId, queryId),
      },
    ];
  });

/** A type as the end of an ID. */
export const localType = (entityId: string): string =>
  entityId.split(':entity.')[1] ?? 'type';

/** What every row that stands on a record of these types says of it. */
export const recordColumns = (
  types: readonly ListedType[],
  ids: {
    readonly record: string;
    readonly title: string;
    readonly type: string;
  },
): EngineColumnDeclaration[] => [
  {
    columnId: ids.record,
    label: 'Opens',
    value: {
      kind: 'record',
      typeIds: types.map(({ entityId }) => entityId),
      title: { columnId: ids.title },
    },
  },
  {
    columnId: ids.title,
    label: 'Record',
    value: { kind: 'text' },
    empty: true,
  },
  {
    columnId: ids.type,
    label: 'Kind',
    value: {
      kind: 'choice',
      options: types.map(({ entityId, label }) => ({
        optionId: entityId,
        label,
      })),
    },
  },
];

/** One part for each type: its own list, and what more its rows rest on. */
export const typeParts = (
  provider: string,
  types: readonly ListedType[],
  more: (type: ListedType) => Partial<EngineRests> = () => ({}),
): EngineSourceDeclaration['parts'] =>
  types.map((type) => ({
    partId: typePartId(provider, type.entityId),
    label: type.label,
    rests: {
      queryIds: [type.queryId],
      fieldIds: [],
      nameFieldIds: type.titleFieldIds,
      ...more(type),
    },
  }));
export const typePartId = (provider: string, entityId: string): string =>
  `${provider}:part.${localType(entityId)}`;
