/**
 * BOOKS-REPORT-1: the records of any list of a company, and the lines of a
 * record, as rows of the shared catalogue (RULE ZERO 10): whatever a block can
 * do with what an engine lists it can do with a type a company made this
 * morning. It names no type: the list, its fields and their rights say all.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
  type EngineSourceName,
  type EngineValue,
} from './engine-sources.js';
import { reportOfferV2 } from './declared-report-v2.js';
import {
  baseReportOffer,
  type ReportCatalogSource,
} from './declared-report.js';
import { active, rows } from './record-fact.js';
import type { SurfaceList } from './schemas.js';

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
  `${fieldId.split(':')[0]!}${LINKED}${[...via, fieldId].map(local).join(TO)}`;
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

/** YEAR-SLIPS-1: the record itself, or the one a link names, as one column: two
 * of one name stay two, and its page opens from it. No field is called so. */
export const recordColumnId = (
  namespace: string,
  via: readonly string[],
): string => linkedColumnId(via, `${namespace}:record`);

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
            // Its own list as well: a tick that opens the list shows only some of
            // its fields, and never one the company added.
            rests: {
              ...wholeLists([offer.source.queryId]),
              fieldIds: [field.operand.fieldId],
            },
          },
        ]
      : [];
  });
  /** The lists a field of a linked record is named by: every link on the way,
   * for who may not see the customer may not learn whose salesperson it is. */
  const onTheWay = (via: readonly string[]) =>
    via.map((_, i) => {
      const path = via.slice(0, i + 1).join(' ');
      return offer.links.find(({ link }) => link.via.join(' ') === path)?.link
        .queryId;
    });
  const followed = offer.links
    .filter(({ link }) => !link.raised && !link.booked)
    .flatMap((one) => {
      const { via } = one.link;
      const lists = onTheWay(via).filter((id) => id !== undefined);
      // A link nobody lists cannot be asked for, so nothing beyond it is told.
      if (lists.length < via.length) return [];
      const rests: EngineRests = {
        ...wholeLists([...new Set([...lists, offer.source.queryId])]),
        links: via.map((relationId, i) => ({
          queryId: i === 0 ? offer.source.queryId : lists[i - 1]!,
          relationId,
        })),
      };
      return [{ ...one, rests }];
    });
  const linked = followed.flatMap(({ fields, rests }) =>
    fields.flatMap((field) => {
      const column = columnOf(field);
      return column
        ? [
            {
              ...column,
              rests: { ...rests, fieldIds: [field.operand.fieldId] },
            },
          ]
        : [];
    }),
  );
  const columns = [...direct, ...linked];
  const known = new Set(columns.map((c) => c.columnId));
  const texts = new Set(
    columns.flatMap((c) => (c.value.kind === 'text' ? [c.columnId] : [])),
  );
  /** A record as a column, called by the title of its list. */
  const recordColumn = (
    via: readonly string[],
    typeId: string,
    label: string,
    titleFieldId: string | undefined,
    rests: EngineRests,
  ): readonly EngineColumnDeclaration[] => {
    const columnId = recordColumnId(offer.source.entityId.split(':')[0]!, via);
    const title =
      titleFieldId !== undefined && via.length
        ? linkedColumnId(via, titleFieldId)
        : titleFieldId;
    return columnId.length > 180
      ? []
      : [
          {
            columnId,
            label,
            empty: true,
            value: {
              kind: 'record',
              typeIds: [typeId],
              ...(title !== undefined &&
                texts.has(title) && { title: { columnId: title } }),
            },
            rests,
          },
        ];
  };
  const shown = rows(definition, 'surfaces').find(
    (one) => one.surfaceId === listSurfaceId,
  )?.list as SurfaceList | undefined;
  const records = [
    ...recordColumn(
      [],
      offer.source.entityId,
      'The record itself',
      shown?.columns.find((one) => one.role === 'title' && !one.reference)
        ?.field,
      wholeLists([offer.source.queryId]),
    ),
    ...followed.flatMap(({ link, label, titleFieldId, rests }) =>
      recordColumn(
        link.via,
        link.entityId,
        `${label} › the record itself`,
        titleFieldId,
        rests,
      ),
    ),
  ];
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
    columns: [...columns, ...records].filter(
      ({ value }) =>
        value.kind !== 'money' ||
        typeof value.currency === 'string' ||
        known.has(value.currency.columnId),
    ),
    parts: [
      {
        partId: `${offer.source.entityId.split(':')[0]!}:part.records`,
        label: offer.label,
        rests: wholeLists([
          offer.source.queryId,
          ...(parent ? [parent.link.queryId] : []),
        ]),
      },
    ],
    companies: 'one',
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

/** The lists a report can read, by name: their columns are not worked out yet. */
export const recordSourceNames = (
  definition: unknown,
): readonly EngineSourceName[] =>
  rows(definition, 'surfaces').flatMap((s) => {
    const listSurfaceId = String(s.surfaceId);
    const offer =
      s.archetype === 'list' && active(s)
        ? baseReportOffer(
            definition as ReportCatalogSource,
            listSurfaceId,
            true,
          )
        : null;
    // Lines are rows only with the record they stand on.
    return offer?.fields.length &&
      (!offer.parentRelationId ||
        reportOfferV2(definition as ReportCatalogSource, listSurfaceId))
      ? [
          {
            sourceId: recordSourceId(listSurfaceId),
            label: offer.label,
            row: offer.parentRelationId
              ? 'one line of a record'
              : 'one record of this list',
          },
        ]
      : [];
  });

registerEngineSourceProvider({
  provider: RECORDS_PROVIDER,
  names: recordSourceNames,
  named: recordSource,
  ofCompany: (sourceId) => recordSourceList(sourceId) !== null,
});
