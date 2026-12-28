import { docgenLineNumberFieldId } from '@north-star/canonical-model';
import { calledByNumber } from '../../../packages/canonical-model/src/called-by-number.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { displayFieldValue, presentedField } from './field-value-format.js';
import { readCompiledSurfaceManifest } from './surface-contract.js';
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
function lineTypesOf(view: RequestRuntimeView): ReadonlyMap<string, LineType> {
  const known = lineTypes.get(view);
  if (known) return known;
  const found = new Map<string, LineType>();
  const typeOf = (queryId: string) =>
    registeredSemanticQueryFromPinnedView(view, queryId)?.sourceEntityId;
  const { surfaces } = readCompiledSurfaceManifest(view);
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
  gateway: Pick<SemanticQueryGateway, 'previewEligibility'>,
  queryId: string,
  company: string | null,
): Promise<readonly LabelJoin[]> {
  const type = registeredSemanticQueryFromPinnedView(view, queryId);
  const link = type && lineTypesOf(view).get(type.sourceEntityId)?.links[0];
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
  record: SemanticRecordDto,
): string | null {
  const line = lineTypesOf(view).get(record.entityId);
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

/** How soon a field is asked to tell two records apart: a number first, then
 * other words, then a day, then the rest. */
function rank(view: RequestRuntimeView, fieldId: string): number {
  if (/_number$/u.test(fieldId)) return 0;
  const field = presentedField(view, fieldId);
  if (!field) return -1;
  const { kind } = field;
  if (kind === 'textFieldType') return 1;
  if (kind === 'dateFieldType' || kind === 'dateTimeFieldType') return 2;
  return 3;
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
  records: readonly SemanticRecordDto[],
  called: (record: SemanticRecordDto) => string | null,
): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const alike = new Map<string, SemanticRecordDto[]>();
  for (const record of records) {
    // The number of the thing a line is about stands behind its item.
    const line = lineWords(view, record);
    const tracked = line
      ? words(
          Object.entries(record.values).find(([id]) =>
            id.endsWith('_tracking_number'),
          )?.[1],
        )
      : '';
    const name =
      (line && [line, tracked].filter(Boolean).join(' · ')) ||
      called(record)?.trim() ||
      'Without a name';
    names.set(record.recordId, name);
    alike.set(name, [...(alike.get(name) ?? []), record]);
  }
  for (const same of alike.values()) {
    if (same.length < 2) continue;
    const shown = (record: SemanticRecordDto, fieldId: string) => {
      const value = record.values[fieldId];
      if (value === null || value === undefined || value === '') return '';
      const said =
        record.displayValues?.[fieldId] ??
        displayFieldValue(view, record, fieldId, value);
      const text = words(said);
      return text === '—' || CODE.test(text) ? '' : text;
    };
    const own = calledByNumber(
      view.projections.query.payload,
      same[0]!.entityId,
    )?.numberFieldId;
    const fields = [
      ...new Set(same.flatMap(({ values }) => Object.keys(values))),
    ]
      .map((id) => ({ id, rank: id === own ? 0 : rank(view, id) }))
      .filter(({ rank: at }) => at >= 0)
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
