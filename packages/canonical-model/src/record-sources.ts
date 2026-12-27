/**
 * BOOKS-REPORT-1: the records of any list of a company, and the lines of a
 * record, as rows of the shared catalogue (RULE ZERO 10): whatever a block can
 * do with what an engine lists it can do with a type a company made this
 * morning. It names no type: the list, its fields and their rights say all.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineSourceName,
  type EngineValue,
} from './engine-sources.js';
import { reportOfferV2 } from './declared-report-v2.js';
import type { ReportCatalogSource } from './declared-report.js';
import { active, rows, target } from './record-fact.js';

export const RECORDS_PROVIDER = 'northstar.records';
const LIST = ':surface.';
const SOURCE = ':source.records_of_';
export const recordSourceId = (listSurfaceId: string) =>
  listSurfaceId.replace(LIST, SOURCE);
export const recordSourceList = (sourceId: string): string | null =>
  sourceId.includes(SOURCE) ? sourceId.replace(SOURCE, LIST) : null;

/** A field of a linked record as one column: its link, then the field. */
const LINKED = ':linked.';
const TO = '.to.';
const local = (id: string) => id.slice(id.indexOf(':') + 1);
export const linkedColumnId = (
  via: readonly string[],
  fieldId: string,
): string =>
  `${fieldId.split(':')[0]!}${LINKED}${via.map(local).join(TO)}${TO}${local(fieldId)}`;
/** The path and the field of a column; the path is empty for its own fields. */
export function recordColumnPath(columnId: string): {
  readonly via: readonly string[];
  readonly fieldId: string;
} {
  const at = columnId.indexOf(LINKED);
  if (at < 0) return { via: [], fieldId: columnId };
  const namespace = columnId.slice(0, at);
  const parts = columnId
    .slice(at + LINKED.length)
    .split(TO)
    .map((one) => `${namespace}:${one}`);
  return { via: parts.slice(0, -1), fieldId: parts.at(-1)! };
}

type Offer = NonNullable<ReturnType<typeof reportOfferV2>>;
type Field = Offer['fields'][number];

function columnOf(field: Field): EngineColumnDeclaration | null {
  const { operand } = field;
  const via = operand.via ?? [];
  const id = (fieldId: string, path: readonly string[]) =>
    path.length ? linkedColumnId(path, fieldId) : fieldId;
  const columnId = id(operand.fieldId, via);
  if (columnId.length > 180) return null;
  const currency = operand.currency;
  const value: EngineValue | null = currency
    ? {
        kind: 'money',
        currency:
          currency.kind === 'fixed'
            ? currency.currencyCode
            : {
                columnId: id(currency.fieldId, [
                  ...via,
                  ...(currency.via ?? []),
                ]),
              },
      }
    : operand.type === 'text'
      ? { kind: 'text' }
      : operand.type === 'choice'
        ? {
            kind: 'choice',
            options: (field.options ?? []).map((o) => ({
              optionId: o.id,
              label: o.label,
            })),
          }
        : operand.type === 'boolean'
          ? { kind: 'yesNo' }
          : operand.type === 'date' || operand.basis
            ? { kind: 'date' }
            : operand.type === 'quantity' ||
                operand.type === 'integer' ||
                operand.type === 'decimal'
              ? { kind: 'quantity', unit: unitWord(operand.unitId) }
              : null;
  if (!value) return null;
  return {
    columnId,
    label: field.label,
    value,
    empty: true,
    // A figure of another record would be added once for each row that links
    // to it, and a number without a unit may be a year or a grade.
    ...(!via.length &&
      (currency || operand.type === 'quantity') && { adds: true as const }),
  };
}
const unitWord = (unitId: string | undefined) =>
  unitId === undefined ? '' : (unitId.split('.').at(-1)?.toUpperCase() ?? '');

/** The columns of one list, worked out when the list is chosen. */
export function recordSource(
  definition: unknown,
  sourceId: string,
): EngineSourceDeclaration | null {
  const listSurfaceId = recordSourceList(sourceId);
  if (listSurfaceId === null) return null;
  const offer = reportOfferV2(definition as ReportCatalogSource, listSurfaceId);
  if (!offer) return null;
  const parent = offer.links.find((l) => l.parent);
  const direct = offer.fields.flatMap((field) => {
    const column = columnOf(field);
    return column
      ? [
          {
            ...column,
            rests: { queryIds: [], fieldIds: [field.operand.fieldId] },
          },
        ]
      : [];
  });
  const linked = offer.links
    .filter(({ link }) => !link.raised && !link.booked)
    .flatMap(({ link, fields }) =>
      fields.flatMap((field) => {
        const column = columnOf(field);
        return column
          ? [
              {
                ...column,
                rests: {
                  queryIds: [link.queryId],
                  fieldIds: [field.operand.fieldId],
                },
              },
            ]
          : [];
      }),
    );
  const columns = [...direct, ...linked];
  const known = new Set(columns.map((c) => c.columnId));
  const typeLabel = String(
    rows(definition, 'entities').find(
      (e) => e.entityId === offer.source.entityId,
    )?.label ?? offer.label,
  );
  return {
    sourceId,
    label: offer.label,
    row:
      offer.grain === 'line'
        ? `one line of “${parent?.label ?? typeLabel}”${offer.voidPapers ? ', void ones left out' : ''}`
        : `one record of “${typeLabel}”${offer.voidPapers ? ', void ones left out' : ''}`,
    // Money whose currency is not offered is not offered either.
    columns: columns.filter(
      ({ value }) =>
        value.kind !== 'money' ||
        typeof value.currency === 'string' ||
        known.has(value.currency.columnId),
    ),
    parts: [
      {
        partId: `${offer.source.entityId.split(':')[0]!}:part.records`,
        label: offer.label,
        rests: {
          queryIds: [
            offer.source.queryId,
            ...(parent ? [parent.link.queryId] : []),
          ],
          fieldIds: [],
        },
      },
    ],
    speaksOf: 'now',
    order: [],
    limits: { rows: 200_000 },
    detail: {
      entityId: offer.source.entityId,
      ...(parent && { parentRelationId: parent.link.via[0] }),
      ...(offer.voidPapers && { voidPapers: offer.voidPapers }),
      // A stored moment that means a day is that day everywhere.
      civilDays: [
        ...offer.fields,
        ...offer.links.flatMap((l) => l.fields),
      ].flatMap(({ operand }) =>
        operand.type === 'instant' && operand.basis === 'civilDate'
          ? [operand.fieldId]
          : [],
      ),
    } satisfies RecordSourceDetail,
  };
}
/** What the reader of a list needs of its design. */
export interface RecordSourceDetail {
  readonly entityId: string;
  /** The link of a line to the record it stands on. */
  readonly parentRelationId?: string | undefined;
  /** Papers in this state are no rows; for a line, its paper's state. */
  readonly voidPapers?: {
    readonly fieldId: string;
    readonly stateId: string;
  };
  readonly civilDays: readonly string[];
}

/** The lists there are, by name: nothing of them is worked out yet. */
export const recordSourceNames = (
  definition: unknown,
): readonly EngineSourceName[] => {
  const lists = new Map(
    rows(definition, 'queries')
      .filter(
        (q) =>
          active(q) &&
          q.queryType === 'list' &&
          q.tier === 'q0' &&
          q.readModel === undefined,
      )
      .map((q) => [String(q.queryId), target(q.sourceEntity)]),
  );
  return rows(definition, 'surfaces').flatMap((s) => {
    const typeId = lists.get(target(s.dataSource));
    return active(s) &&
      s.archetype === 'list' &&
      typeId !== undefined &&
      [
        'report',
        'measure',
        'openItemAccount',
        'map',
        'board',
        'calendar',
        'calendarResourceRows',
      ].every((key) => s[key] === undefined)
      ? [
          {
            sourceId: recordSourceId(String(s.surfaceId)),
            label: String(s.label),
            row: `the records or lines of “${String(s.label)}”`,
          },
        ]
      : [];
  });
};

registerEngineSourceProvider({
  provider: RECORDS_PROVIDER,
  names: recordSourceNames,
  named: recordSource,
});
