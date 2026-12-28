import { docgenLineNumberFieldId } from '@north-star/canonical-model';
import { calledByNumber } from '../../../packages/canonical-model/src/called-by-number.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { displayInstant, recordZoneText } from './date-time-field.js';
import { nameWithheld } from './withheld-names.js';

/**
 * SMALL-CURES-1 (C): what a person reads of a record in a choice. A line is
 * called by its number and what it is a line of ("Line 3 · Frame"), never by
 * the first text that happens to stand on it; and records that read alike say
 * what tells them apart. For every link to every type: it reads the type's own
 * editor and fields, and names none.
 */
export interface LabelJoin {
  readonly relationId: string;
  readonly fieldId: string;
  readonly queryId: string;
}
/** Of a page: its fields, and the form of its lines. */
interface ChoicePage {
  readonly lifecycle: string;
  readonly fields?:
    | readonly {
        readonly fieldId: string;
        readonly kind: string;
        readonly options?:
          | readonly { readonly optionId: string; readonly label: string }[]
          | undefined;
      }[]
    | undefined;
  readonly documentEditor?:
    | {
        readonly lineQueryId: string;
        readonly lineNumberFieldId: string;
        readonly lineRelations?:
          | readonly {
              readonly fieldId: string;
              readonly reference: {
                readonly labelFieldIds: readonly string[];
                readonly queryId: string;
              };
            }[]
          | undefined;
      }
    | undefined;
}
type Pages = readonly ChoicePage[];
interface LineType {
  readonly numberFieldId: string;
  /** What each line names, in the order of its form. */
  readonly links: readonly LabelJoin[];
}

const lineTypes = new WeakMap<
  RequestRuntimeView,
  ReadonlyMap<string, LineType>
>();
/** The types whose records are lines of another one, by their editor. */
function lineTypesOf(
  view: RequestRuntimeView,
  surfaces: Pages,
): ReadonlyMap<string, LineType> {
  const known = lineTypes.get(view);
  if (known) return known;
  const found = new Map<string, LineType>();
  const typeOf = (queryId: string) =>
    registeredSemanticQueryFromPinnedView(view, queryId)?.sourceEntityId;
  for (const { documentEditor: editor, lifecycle } of surfaces) {
    const type = editor && typeOf(editor.lineQueryId);
    if (!type || lifecycle !== 'active' || found.has(type)) continue;
    found.set(type, {
      numberFieldId: editor.lineNumberFieldId,
      links: (editor.lineRelations ?? []).map(({ fieldId, reference }) => ({
        relationId: fieldId,
        fieldId: reference.labelFieldIds[0]!,
        queryId: reference.queryId,
      })),
    });
  }
  // What a line names is what it is of; another line says nothing by itself.
  const types = new Map(
    [...found].map(([type, line]) => [
      type,
      {
        ...line,
        links: line.links.filter(({ queryId }) => {
          const target = typeOf(queryId);
          return target !== undefined && !found.has(target);
        }),
      },
    ]),
  );
  lineTypes.set(view, types);
  return types;
}

/** The name a choice of these lines is read with; none for other records, and
 * none where the person may not read it. */
export async function lineNameJoins(
  view: RequestRuntimeView,
  surfaces: Pages,
  gateway: Pick<SemanticQueryGateway, 'previewEligibility'>,
  queryId: string,
  company: string | null,
): Promise<readonly LabelJoin[]> {
  const type = registeredSemanticQueryFromPinnedView(view, queryId);
  const link =
    type && lineTypesOf(view, surfaces).get(type.sourceEntityId)?.links[0];
  if (!link) return [];
  return (await nameWithheld(
    view,
    gateway,
    link.queryId,
    company === null ? [] : [company],
    'label',
    [link.fieldId],
  ))
    ? []
    : [link];
}

/** One line read by itself, with the name of what it is of. */
export async function withLineName(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  joins: readonly LabelJoin[],
  read: (
    queryId: string,
    recordId: string,
  ) => Promise<SemanticRecordDto | null>,
): Promise<SemanticRecordDto> {
  const relationLabels = { ...record.relationLabels };
  for (const { relationId, queryId, fieldId } of joins) {
    const recordId = relationLabels[relationId]?.recordId;
    const type = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.sourceEntityId;
    if (!recordId || !type) continue;
    const named = await read(
      `${type.replace(':entity.', ':query.')}_get`,
      recordId,
    ).catch(() => null);
    relationLabels[relationId] = {
      recordId,
      label: words(named?.values[fieldId]) || null,
    };
  }
  return { ...record, relationLabels };
}

const words = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';

/** "Line 3 · Frame", or null for a record that is no line or says neither. */
function lineWords(
  view: RequestRuntimeView,
  surfaces: Pages,
  record: SemanticRecordDto,
): string | null {
  const line = lineTypesOf(view, surfaces).get(record.entityId);
  if (!line) return null;
  const number = words(
    record.values[line.numberFieldId] ??
      record.values[docgenLineNumberFieldId(record.entityId)],
  );
  const item = line.links
    .slice(0, 1)
    .map(({ relationId }) => words(record.relationLabels?.[relationId]?.label))
    .find(Boolean);
  const said = [number && `Line ${number}`, item].filter(Boolean);
  return said.length ? said.join(' · ') : null;
}

type Field = NonNullable<ChoicePage['fields']>[number];
const fieldsByPages = new WeakMap<Pages, ReadonlyMap<string, Field>>();
function fieldsOf(surfaces: Pages): ReadonlyMap<string, Field> {
  let fields = fieldsByPages.get(surfaces);
  if (!fields) {
    fields = new Map(
      surfaces.flatMap((page) =>
        (page.fields ?? []).map((field) => [field.fieldId, field] as const),
      ),
    );
    fieldsByPages.set(surfaces, fields);
  }
  return fields;
}
/** How soon a kind of field is asked to tell two records apart, after a number:
 * other words, a day, a choice, an amount. Any other kind says nothing. */
const KINDS: Readonly<Record<string, number>> = {
  textFieldType: 1,
  dateFieldType: 2,
  dateTimeFieldType: 2,
  enumFieldType: 3,
  exactDecimalFieldType: 4,
  integerFieldType: 4,
  moneyFieldType: 4,
  quantityFieldType: 4,
};
function saidOf(field: Field | undefined, value: unknown): string {
  if (field?.kind === 'enumFieldType')
    return (
      field.options?.find(({ optionId }) => optionId === value)?.label ?? ''
    );
  if (field?.kind === 'dateTimeFieldType')
    return (
      recordZoneText(value as never) ??
      (typeof value === 'string' && value
        ? `${displayInstant(value, 'UTC')} UTC`
        : '')
    );
  if (KINDS[field?.kind ?? ''] === 4)
    return words(value).replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1');
  return words(value);
}
const MOST_SAID = 2;
/** A record's own ID, or the name of a part of the program: never said. */
const CODE = /^[0-9a-f]{8}-[0-9a-f-]{27}$|^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*:/iu;

/**
 * What each of these records is called, by its ID. `called`: what the choice
 * calls it today; null where it has no words at all.
 */
export function choiceNames(
  view: RequestRuntimeView,
  surfaces: Pages,
  records: readonly SemanticRecordDto[],
  called: (record: SemanticRecordDto) => string | null,
): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const alike = new Map<string, SemanticRecordDto[]>();
  for (const record of records) {
    // The number of the thing a line is about stands behind its item.
    const line = lineWords(view, surfaces, record);
    const ending = (end: string) =>
      words(
        Object.entries(record.values).find(([id]) => id.endsWith(end))?.[1],
      );
    const own = called(record)?.trim() ?? '';
    const name = line
      ? [
          line,
          ending('_tracking_number'),
          // Its own words, where they say more than its item and its unit.
          line.endsWith(own) || own === ending('_unit') ? '' : own,
        ]
          .filter(Boolean)
          .join(' · ')
      : own || 'Without a name';
    names.set(record.recordId, name);
    alike.set(name, [...(alike.get(name) ?? []), record]);
  }
  for (const same of alike.values()) {
    if (same.length < 2) continue;
    const known = fieldsOf(surfaces);
    const shown = (record: SemanticRecordDto, fieldId: string) => {
      const said =
        words(record.displayValues?.[fieldId]) ||
        saidOf(known.get(fieldId), record.values[fieldId]);
      return CODE.test(said) ? '' : said;
    };
    const own = calledByNumber(
      view.projections.query.payload,
      same[0]!.entityId,
    )?.numberFieldId;
    const fields = [
      ...new Set(same.flatMap(({ values }) => Object.keys(values))),
    ]
      .flatMap((id) => {
        const rank =
          id === own || id.endsWith('_number')
            ? 0
            : KINDS[known.get(id)?.kind ?? ''];
        return rank === undefined ? [] : [{ id, rank }];
      })
      .sort((a, b) => a.rank - b.rank);
    const added = new Map(
      same.map(({ recordId }) => [recordId, [] as string[]]),
    );
    let apart = 1;
    for (let said = 0; said < MOST_SAID && apart < same.length; said += 1) {
      // The one that tells most of them apart, the sooner one among equals.
      let best: { readonly id: string; readonly apart: number } | undefined;
      for (const { id } of fields) {
        const kinds = new Set(
          same.map((record) =>
            JSON.stringify([...added.get(record.recordId)!, shown(record, id)]),
          ),
        ).size;
        if (kinds > (best?.apart ?? apart)) best = { id, apart: kinds };
      }
      if (!best) break;
      apart = best.apart;
      for (const record of same)
        added.get(record.recordId)!.push(shown(record, best.id));
    }
    for (const { recordId } of same)
      names.set(
        recordId,
        [names.get(recordId)!, ...added.get(recordId)!.filter(Boolean)].join(
          ' · ',
        ),
      );
  }
  return names;
}
