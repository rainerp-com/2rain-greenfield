/**
 * PAY-FILE-1: the files that were made of the saved views of a company which
 * keep them, as rows it lists: one file a row, also those taken back. A file is
 * read under the right to the records it holds; what it says is stored nowhere.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
} from './engine-sources.js';

const P = 'northstar.files';
export const FILES_PROVIDER = P;
export const FILES_SOURCE = `${P}:source.made`;
export const FILES_LIMIT = 5_000;
export const FILES = {
  name: `${P}:column.name`,
  number: `${P}:column.number`,
  view: `${P}:column.view`,
  day: `${P}:column.day`,
  records: `${P}:column.records`,
  sums: `${P}:column.sums`,
  made: `${P}:column.made`,
  by: `${P}:column.made_by`,
  counts: `${P}:column.counts`,
  back: `${P}:column.taken_back`,
  backBy: `${P}:column.taken_back_by`,
  reason: `${P}:column.reason`,
} as const;

type Json = Readonly<Record<string, unknown>>;
const rowsOf = (value: unknown): readonly Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];

/** A record type of which some view keeps its files, and the list to read it. */
export interface FiledType {
  readonly partId: string;
  readonly entityId: string;
  readonly label: string;
  readonly listQueryId: string;
  /** Every field a file of it can add up: its sum is told to who sees it. */
  readonly fieldIds: readonly string[];
}
/** The part of a record type; the reader finds the type by it. */
export const filesPartOf = (entityId: string): string =>
  `${P}:part.${entityId.split(':entity.')[1] ?? entityId}`;
export function filedTypes(revision: unknown): readonly FiledType[] {
  const of = revision as Json | null;
  const found = new Map<string, FiledType>();
  for (const surface of rowsOf(of?.surfaces)) {
    const list = surface.list as Json | undefined;
    if (
      surface.lifecycle === 'retired' ||
      list?.source !== undefined ||
      !rowsOf(list?.views).some(
        ({ file }) => (file as Json | undefined)?.once === true,
      )
    )
      continue;
    const listQueryId = String((surface.dataSource as Json).targetId);
    const entityId = String(
      (
        rowsOf(of?.queries).find((one) => one.queryId === listQueryId)
          ?.sourceEntity as Json | undefined
      )?.targetId ?? '',
    );
    const entity = rowsOf(of?.entities).find(
      (one) => one.entityId === entityId,
    );
    const fieldIds = rowsOf(list?.columns).flatMap(({ field, figure }) =>
      typeof field === 'string' && figure !== true ? [field] : [],
    );
    const known = found.get(entityId);
    if (known)
      found.set(entityId, {
        ...known,
        fieldIds: [...new Set([...known.fieldIds, ...fieldIds])],
      });
    else if (entity)
      found.set(entityId, {
        partId: filesPartOf(entityId),
        entityId,
        label: String(entity.label),
        listQueryId,
        fieldIds,
      });
  }
  return [...found.values()];
}

const column = (
  columnId: string,
  label: string,
  value: EngineColumnDeclaration['value'] = { kind: 'text' },
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value,
  ...(empty && { empty: true as const }),
});

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = filedTypes(revision);
    if (!types.length) return [];
    return [
      {
        sourceId: FILES_SOURCE,
        label: 'Files made for other programs',
        row: 'One file that was made of a list, also one that was taken back.',
        columns: [
          column(FILES.name, 'File'),
          column(FILES.view, 'Made from'),
          column(FILES.number, 'Number', { kind: 'count', unit: 'files' }),
          column(FILES.day, 'Day of the file', { kind: 'date' }),
          column(FILES.records, 'Records', { kind: 'count', unit: 'records' }),
          column(FILES.sums, 'Adds up to', { kind: 'text' }, true),
          column(FILES.made, 'Made', { kind: 'instant' }),
          column(FILES.by, 'Made by', { kind: 'text' }, true),
          column(FILES.counts, 'Counts', { kind: 'yesNo' }),
          column(FILES.back, 'Taken back', { kind: 'instant' }, true),
          column(FILES.backBy, 'Taken back by', { kind: 'text' }, true),
          column(FILES.reason, 'Why', { kind: 'text' }, true),
        ],
        parts: types.map(({ partId, label, listQueryId, fieldIds }) => ({
          partId,
          label,
          // Who sees only their own of these is told of no file.
          rests: { ...wholeLists([listQueryId]), nameFieldIds: fieldIds },
        })),
        speaksOf: 'now',
        companies: 'one',
        order: [{ columnId: FILES.made, direction: 'descending' }],
        limits: { rows: FILES_LIMIT },
        ready: [
          {
            label: 'Files made',
            views: [
              {
                label: 'All files',
                columns: [
                  FILES.name,
                  FILES.day,
                  FILES.records,
                  FILES.sums,
                  FILES.made,
                  FILES.by,
                  FILES.back,
                  FILES.reason,
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});
