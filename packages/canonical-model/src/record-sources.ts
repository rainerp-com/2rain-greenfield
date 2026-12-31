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
  type EngineSourceDeclaration,
  type EngineSourceName,
  type EngineValue,
} from './engine-sources.js';
import { logicalUnitId } from './logical-field.js';
import { reportOfferV2 } from './declared-report-v2.js';
import {
  baseReportOffer,
  type ReportCatalogSource,
} from './declared-report.js';
import { active, rows } from './record-fact.js';
import { nameFieldsOf } from './record-name-fields.js';
import { titlesOf } from './step-deadline.js';
import { recordSourceId, recordSourceList } from './record-source-id.js';

export const RECORDS_PROVIDER = 'northstar.records';
export { recordSourceId, recordSourceList };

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

/** REPORT-TWO-1: a record itself as one column: that of the row, or the one a
 * link of it leads to. Two lists meet by it, whatever the record is called. */
const ITSELF = ':itself.';
const LED_TO = ':led_to.';
const itselfId = (entityId: string) =>
  `${entityId.split(':')[0]!}${ITSELF}${local(entityId)}`;
const ledToId = (via: readonly string[]) =>
  `${via[0]!.split(':')[0]!}${LED_TO}${via.map(local).join(TO)}`;
/** The record a list is of, or the one its links lead to, as one column: two of
 * one name stay two. */
export const recordColumnId = (
  entityId: string,
  via: readonly string[] = [],
): string => (via.length ? ledToId(via) : itselfId(entityId));
/** The links a column of a record goes by; null for every other column. */
export function recordColumnLinks(columnId: string): readonly string[] | null {
  if (columnId.includes(ITSELF)) return [];
  const at = columnId.indexOf(LED_TO);
  return at < 0
    ? null
    : columnId
        .slice(at + LED_TO.length)
        .split(TO)
        .map((one) => `${columnId.slice(0, at)}:${one}`);
}

/**
 * RECORD-TREE-1: the link itself, as it is stored. A record is named by its row,
 * and one that is archived names nothing; the link to it stays, and a list goes
 * by that. Every other column is itself.
 */
const STORED = ':link_to.';
export function storedLinkColumn<T extends { readonly columnId: string }>(
  column: T,
): T {
  const { columnId } = column;
  return columnId.includes(LED_TO)
    ? { ...column, columnId: columnId.replace(LED_TO, STORED) }
    : column;
}
/** The links such a column goes by; null for every other column. */
export const storedLinksOf = (columnId: string): readonly string[] | null =>
  columnId.includes(STORED)
    ? recordColumnLinks(columnId.replace(STORED, LED_TO))
    : null;

type Offer = NonNullable<ReturnType<typeof reportOfferV2>>;
type Field = Offer['fields'][number];

function columnOf(
  definition: unknown,
  field: Field,
): EngineColumnDeclaration | null {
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
              ? { kind: 'quantity', unit: unitWord(definition, operand.unitId) }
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
/** A unit as the company wrote it, and one of ours by the end of its ID. */
export const unitWord = (
  definition: unknown,
  unitId: string | undefined,
): string => {
  if (unitId === undefined) return '';
  const written = rows(definition, 'logicalFields').find(
    ({ logicalType, unitLabel }) =>
      logicalType === 'quantity' &&
      logicalUnitId(unitId.split(':')[0]!, String(unitLabel)) === unitId,
  );
  return written
    ? String(written.unitLabel).trim()
    : (unitId.split('.').at(-1)?.toUpperCase() ?? '');
};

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
    const column = columnOf(definition, field);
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
  const linked = offer.links
    .filter(({ link }) => !link.raised && !link.booked)
    .flatMap(({ link, fields }) => {
      const lists = onTheWay(link.via).filter((one) => one !== undefined);
      // A link nobody lists cannot be asked for, so nothing beyond it is told.
      if (lists.length < link.via.length) return [];
      return fields.flatMap((field) => {
        const column = columnOf(definition, field);
        return column
          ? [
              {
                ...column,
                rests: {
                  ...wholeLists([...new Set([...lists, offer.source.queryId])]),
                  fieldIds: [field.operand.fieldId],
                  links: link.via.map((relationId, i) => ({
                    queryId: i === 0 ? offer.source.queryId : lists[i - 1]!,
                    relationId,
                  })),
                },
              },
            ]
          : [];
      });
    });
  /** A record is told with its name: what may not be named is not told. */
  const recordOf = (
    columnId: string,
    label: string,
    entityId: string,
    queryId: string,
    via: readonly string[],
  ): EngineColumnDeclaration[] => {
    const title = titlesOf(definition, entityId, queryId)
      .map((id) => (via.length ? linkedColumnId(via, id) : id))
      .flatMap((id) =>
        [...direct, ...linked].filter(
          (c) => c.columnId === id && c.value.kind === 'text',
        ),
      )[0];
    const called = (fieldId: string | undefined) => {
      const id =
        fieldId !== undefined && via.length
          ? linkedColumnId(via, fieldId)
          : fieldId;
      return [...direct, ...linked].find(
        (c) => c.columnId === id && c.value.kind === 'text',
      )?.columnId;
    };
    const code = called(nameFieldsOf(definition, entityId).code);
    return title && columnId.length <= 180
      ? [
          {
            columnId,
            label,
            value: {
              kind: 'record',
              typeIds: [entityId],
              title: { columnId: title.columnId },
              ...(code !== undefined &&
                code !== title.columnId && { code: { columnId: code } }),
            },
            ...(via.length > 0 && { empty: true as const }),
            rests: title.rests,
          },
        ]
      : [];
  };
  const itself = recordOf(
    itselfId(offer.source.entityId),
    'The record itself',
    offer.source.entityId,
    offer.source.queryId,
    [],
  );
  const columns = [
    ...direct,
    ...linked,
    ...itself,
    ...offer.links
      .filter(({ link }) => !link.raised && !link.booked)
      .flatMap(({ link, label }) =>
        recordOf(
          ledToId(link.via),
          `${label}, the record`,
          link.entityId,
          link.queryId,
          link.via,
        ),
      ),
  ];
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
    rowOf: offer.source.entityId,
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
        rests: wholeLists([
          offer.source.queryId,
          ...(parent ? [parent.link.queryId] : []),
        ]),
      },
    ],
    ...(itself[0] && { standsFor: { columnId: itself[0].columnId } }),
    companies: 'one',
    speaksOf: 'now',
    order: [],
    limits: { rows: 200_000 },
    // BANK-RULES-1: a record is itself, whichever of its lists shows it.
    carries: {
      thing: offer.source.entityId,
      called: offer.grain === 'line' ? 'line' : typeLabel,
    },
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
