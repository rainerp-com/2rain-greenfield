import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  createdLists,
  DOCGEN_BACK_LINE_CAP,
  docgenLineNumberFieldId,
  type DocumentGenerationCreateLines as Lines,
  type DocumentGenerationCreateMapping,
  type DocumentGenerationDeclaration,
  type DocumentGenerationFiles,
} from '../../canonical-model/src/document-generation.js';
import { copiedAddress } from './address-storage.js';
import { copiedMoment, dateTimeCheck } from './date-time-storage.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  recordConditionHolds,
  type RecordCondition,
} from '../../canonical-model/src/record-condition.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { LinkedMaking } from './docgen-per-linked.js';
import {
  readFigureOf,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';

/**
 * The lines a Raise button copies, read for one source record or for many.
 *
 * SECTIONS-ONE-BILL-1: one press that makes a record for every linked record
 * copies what the linked record's own button copies, by this same reading, and
 * never goes further than that button: a linked record is left out, and named
 * with the reason, when its own button would copy nothing, would refuse the
 * stage it is in or what it says, or is not this person's to press.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type CreateTarget = Extract<
  DocumentGenerationDeclaration['target'],
  { kind: 'create' }
>;
type Scope = readonly [tenant: string, environment: string];
type Cells = readonly (string | null)[];

export interface CopiedLines {
  /** At most one more than a press copies, so a source over it is named. */
  readonly cells: readonly Cells[];
  /** OUTSIDE-1-A6: the line each of them was read from, in the same order. */
  readonly from: readonly string[];
  /** BUILTIN-LINKS-2: a unit that has no exact place in the new line. */
  readonly problem?: string | undefined;
}

const unbound = () =>
  Object.assign(
    new Error('Raise requires a declared generation and its exact record'),
    { code: 'DOCGEN_TARGET_INVALID' },
  );
const columnOf = (entity: Entity, fieldId: string) => {
  const found =
    entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName ??
    entity.derivedStateFields.find((d) => d.fieldId === fieldId)?.physicalName;
  if (!found) throw unbound();
  return identifier(found);
};

/**
 * OUTSIDE-1-A5: how one copied value is read, for the record and for its lines
 * alike: a date with its time or its day, an address whole, else as it stands.
 */
export function copiedCell(
  storage: StorageTargetPayloadV1,
  from: Entity,
  to: Entity,
  pair: DocumentGenerationCreateMapping,
): string {
  const link = storage.relations.find((r) => r.relationId === pair.from);
  return link
    ? identifier(link.relationColumn.physicalName)
    : (copiedMoment(
        from,
        pair.from,
        dateTimeCheck(to, pair.to) !== undefined,
        identifier,
      ) ??
        copiedAddress(from, pair.from, identifier) ??
        columnOf(from, pair.from));
}

/** What a copied value becomes there: of a choice, the answer's partner.
 * Undefined: an answer that no button knows any more. `made`: the same press
 * again, whose record stands. Its receipt answers, and what the source says
 * since then only has to be an answer there, so it never refuses. */
export const becomes = (
  { options }: DocumentGenerationCreateMapping,
  value: string | null,
  made: boolean,
): string | null | undefined =>
  options && value !== null
    ? (
        options.find((one) => one.from === value) ??
        (made ? options[0] : undefined)
      )?.to
    : value;
export const NO_PARTNER =
  'holds an answer that has none beside it on the new record; choose another answer, or let the button say what it becomes. Nothing was made.';

/** The lines a link holds: their table, their record, and their company. */
function linesOf(storage: StorageTargetPayloadV1, relationId: string) {
  const relation = storage.relations.find((x) => x.relationId === relationId);
  const entity = storage.entities.find(
    (e) => e.entityId === relation?.sourceEntityId,
  );
  if (!relation || !entity?.legalEntity) throw unbound();
  return {
    entity,
    table: fulfillmentTable(entity),
    parent: identifier(relation.relationColumn.physicalName),
    ofCompany: identifier(entity.legalEntity.column),
  };
}

/** Each list of a button, with the tables its lines go into. */
export function madeLists(
  storage: StorageTargetPayloadV1,
  target: Parameters<typeof createdLists>[0],
): readonly Lines[] {
  const lists = createdLists(target);
  if (
    lists.some(
      ({ toRelationId }) =>
        !storage.relations.some((r) => r.relationId === toRelationId),
    )
  )
    throw unbound();
  return lists;
}

/** What each line of these records has, where that is worked out. */
async function figuresOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  { fromRelationId, shortfall }: Pick<Lines, 'fromRelationId' | 'shortfall'>,
  scope: Scope,
  company: string,
  sourceIds: readonly string[],
): Promise<
  ReadonlyMap<string, ReadonlyMap<string, string | null>> | undefined
> {
  const { entity, table, parent, ofCompany } = linesOf(storage, fromRelationId);
  if (!shortfall || isStored(entity, shortfall.haveFieldId)) return undefined;
  const { rows } = await client.query<{ source: string; id: string }>(
    `SELECT ${parent}::text AS source, record_id::text AS id
       FROM ${table}
      WHERE tenant_id=$1 AND environment_id=$2 AND ${parent} = ANY($3::uuid[])
        AND ${ofCompany}=$4 AND archived_at IS NULL
      ORDER BY record_id`,
    [...scope, [...sourceIds], company],
  );
  const have = await readFigureOf(
    client,
    storage,
    view,
    entity.entityId,
    shortfall.haveFieldId,
    rows.map(({ id }) => id),
    company,
  );
  const found = new Map(
    sourceIds.map((id) => [id, new Map<string, string | null>()]),
  );
  for (const { source, id } of rows)
    found.get(source)!.set(id, have.get(id) ?? null);
  return found;
}
const isStored = (entity: Entity, fieldId: string) =>
  entity.columns.some((c) => c.canonicalFieldId === fieldId);

/**
 * COPY-LEFT-1: whether this person sees, whole, every figure by which these
 * lists leave lines out. What a button copies says what the figure is; and one
 * that counts only the person's own records would copy too much. Asked as the
 * person, through one line of these records; of many linked ones (`linkedId`),
 * of those alone that the person may open, for the press says of the others only
 * that there are some. Not inside a press's transaction.
 */
export async function seesWhatIsLeft(
  pool: Pool,
  context: TrustedRequestContext,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  lists: readonly Lines[],
  company: string,
  sourceIds: readonly string[],
  linkedId?: string,
): Promise<boolean> {
  let opened = sourceIds;
  if (linkedId !== undefined && lists.some(({ shortfall }) => shortfall)) {
    const labels = await readRecordLabels(
      queries,
      view,
      linkedId,
      sourceIds,
      company,
    );
    opened = sourceIds.filter(
      (one) => (labels.get(one) ?? UNOPENABLE_RECORD) !== UNOPENABLE_RECORD,
    );
  }
  for (const { fromRelationId, shortfall } of lists) {
    const { entity, table, parent, ofCompany } = linesOf(
      storage,
      fromRelationId,
    );
    if (!shortfall || isStored(entity, shortfall.haveFieldId)) continue;
    const line = await withTrustedRequestTransaction(pool, context, (client) =>
      withModuleRuntimeRole(client, () =>
        client.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${table}
            WHERE tenant_id=$1 AND environment_id=$2 AND ${parent} = ANY($3::uuid[])
              AND ${ofCompany}=$4 AND archived_at IS NULL LIMIT 1`,
          [context.tenantId, context.environmentId, [...opened], company],
        ),
      ),
    );
    const id = line.rows[0]?.id;
    if (id === undefined) continue;
    const query = pinnedRecordReadQuery(view, entity.entityId);
    const row =
      query && (await readAsPerson(queries, view, query, id, company));
    if (
      !row ||
      !Object.hasOwn(row.values, shortfall.haveFieldId) ||
      row.withheldFieldIds?.includes(shortfall.haveFieldId) ||
      row.ownTotalFieldIds?.includes(shortfall.haveFieldId)
    )
      return false;
  }
  return true;
}
export const LEFT_UNSEEN =
  'what is left goes by a figure of each line, and you may not see all that it counts. Ask somebody who may. Nothing was made.';
/** One record as this person reads it; none where it may not be read. */
async function readAsPerson(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  query: NonNullable<ReturnType<typeof pinnedRecordReadQuery>>,
  recordId: string,
  company: string,
) {
  const scope = query.legalEntityScope;
  try {
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        ...(scope && { [scope.operand.parameterId]: company }),
      },
    });
    return read.records.find((one) => one.recordId === recordId);
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return undefined;
    throw error;
  }
}

/**
 * OUTSIDE-1-A5: how all lines of these lists stand now, in one text for each
 * source record. The press reads it before the lines and once more under its
 * lock: a line changed, added or gone in between is never copied half, nor
 * into two lists. COPY-LEFT-1: with what each has, where that is worked out: two
 * presses at once never both take the rest. Runs under the module role.
 */
export async function linesAsTheyStand(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  lists: readonly Pick<Lines, 'fromRelationId' | 'shortfall'>[],
  scope: Scope,
  company: string,
  sourceIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>(sourceIds.map((id) => [id, '']));
  for (const id of new Set(lists.map((one) => one.fromRelationId))) {
    const { table, parent, ofCompany } = linesOf(storage, id);
    const { rows } = await client.query<{ source: string; stand: string }>(
      `SELECT ${parent}::text AS source,
              md5(string_agg(record_id::text || ':' || revision::text, ',' ORDER BY record_id)) AS stand
         FROM ${table}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${parent} = ANY($3::uuid[])
          AND ${ofCompany}=$4 AND archived_at IS NULL
        GROUP BY ${parent}`,
      [...scope, [...sourceIds], company],
    );
    const at = new Map(rows.map((row) => [row.source, row.stand]));
    for (const source of sourceIds)
      found.set(source, `${found.get(source)!}|${at.get(source) ?? ''}`);
  }
  for (const list of lists) {
    const have = await figuresOf(
      client,
      storage,
      view,
      list,
      scope,
      company,
      sourceIds,
    );
    for (const [source, lines] of have ?? [])
      found.set(source, `${found.get(source)!}|${JSON.stringify([...lines])}`);
  }
  return found;
}

/** How many lines of each record no list took: their answer is in none. */
export async function linesLeft(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  lists: readonly Lines[],
  scope: Scope,
  company: string,
  sourceIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const left = new Map<string, number>();
  for (const id of new Set(lists.map((one) => one.fromRelationId))) {
    const mine = lists.filter((one) => one.fromRelationId === id);
    if (mine.some(({ only }) => !only)) continue;
    const { entity, table, parent, ofCompany } = linesOf(storage, id);
    const { rows } = await client.query<{ source: string; n: number }>(
      `SELECT ${parent}::text AS source, count(*)::int AS n
         FROM ${table}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${parent} = ANY($3::uuid[])
          AND ${ofCompany}=$4 AND archived_at IS NULL
          AND coalesce(${columnOf(entity, mine[0]!.only!.fieldId)}::text, '') <> ALL($5::text[])
        GROUP BY ${parent}`,
      [
        ...scope,
        [...sourceIds],
        company,
        mine.flatMap(({ only }) => [...only!.optionIds]),
      ],
    );
    for (const { source, n } of rows)
      left.set(source, (left.get(source) ?? 0) + n);
  }
  return left;
}

/**
 * FACTS-OF-DATES-1: whether what an owner asked of a record for its button
 * holds, for each of these records as they are now. The one reading for a press
 * on the record itself and for a press that makes one for many. Runs under the
 * module role; a record that is not there is not in the answer.
 */
export async function conditionHolds(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: Entity,
  condition: RecordCondition,
  scope: Scope,
  company: string,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, boolean>> {
  const ids = [
    ...new Set(
      condition.facts.map((fact) =>
        fact.kind === 'link' ? fact.link : fact.field,
      ),
    ),
  ];
  const cells = ids.map((id) => {
    const link = storage.relations.find((r) => r.relationId === id);
    return link
      ? identifier(link.relationColumn.physicalName)
      : columnOf(entity, id);
  });
  const { rows } = await client.query<{
    id: string;
    values: (string | null)[];
  }>(
    `SELECT record_id::text AS id, ARRAY[${cells.map((c) => `${c}::text`).join(',')}]::text[] AS values
       FROM ${fulfillmentTable(entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
        AND ${identifier(entity.legalEntity!.column)}=$4 AND archived_at IS NULL`,
    [...scope, [...recordIds], company],
  );
  return new Map(
    rows.map(({ id, values }) => [
      id,
      recordConditionHolds(
        condition,
        (one) => values[ids.indexOf(one)] ?? null,
      ) === true,
    ]),
  );
}

/** Where each copied cell goes, in the order `copiedLines` reads them. */
export const copiedInto = (lines: Lines): readonly string[] => [
  ...lines.map.map(({ to }) => to),
  ...(lines.shortfall ? [lines.shortfall.toFieldId] : []),
  ...(lines.backLinkRelationId ? [lines.backLinkRelationId] : []),
];

/** One read line as it goes into its table. */
export const lineOf = (
  lines: Lines,
  cells: Cells,
  from: string | undefined,
): CopiedLine => ({
  from,
  fromRelationId: lines.fromRelationId,
  toRelationId: lines.toRelationId,
  cells: copiedInto(lines).map((to, k) => [to, cells[k] ?? null] as const),
});

/**
 * BUILTIN-LINKS-2 (review S1, owner ruling 1): a copied line quantity keeps
 * its unit. The target line counts in the item's own unit, so each copied
 * line's unit must convert to its item's base unit exactly. A built-in item
 * holds one unit and no conversion table, so the only exact conversion is the
 * base unit itself; any other unit refuses the press, naming the line, before
 * anything is created. The items are read in the same transaction and tenant
 * (and company, when the item is company-owned) as the lines.
 */
async function unitProblem(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: Scope,
  company: string,
  baseUnitFieldId: string,
  lines: readonly {
    unit: string | null;
    item: string | null;
    number: string;
  }[],
): Promise<string | undefined> {
  const item = storage.entities.find((e) =>
    e.columns.some((c) => c.canonicalFieldId === baseUnitFieldId),
  );
  if (!item) throw unbound();
  const ids = [
    ...new Set(lines.flatMap((x) => (x.item === null ? [] : [x.item]))),
  ];
  const bases = new Map(
    (
      await client.query<{ id: string; base: string | null }>(
        `SELECT record_id::text AS id, ${columnOf(item, baseUnitFieldId)}::text AS base
           FROM ${fulfillmentTable(item)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND record_id::text = ANY($3::text[])
            ${item.legalEntity ? `AND ${identifier(item.legalEntity.column)}=$4` : ''}`,
        item.legalEntity ? [...scope, ids, company] : [...scope, ids],
      )
    ).rows.map((x) => [x.id, x.base] as const),
  );
  for (const line of lines) {
    const base = line.item === null ? undefined : bases.get(line.item);
    if (base === undefined || base === null)
      return `Line ${line.number}'s item was not found, so its unit cannot be checked; nothing was raised.`;
    if (line.unit !== base)
      return `Line ${line.number} is in ${line.unit ?? 'no unit'}; the line it raises is counted in the item's own unit, ${base}, and ${line.unit ?? 'no unit'} has no exact conversion to ${base}. Nothing was raised.`;
  }
  return undefined;
}

/** By source record, in line order. Runs under the module role. */
export async function copiedLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  lines: Lines,
  scope: Scope,
  company: string,
  sourceIds: readonly string[],
  /** False for a press that was made: neither units nor answers are asked. */
  asks: boolean,
): Promise<ReadonlyMap<string, CopiedLines>> {
  const { entity, table, parent, ofCompany } = linesOf(
    storage,
    lines.fromRelationId,
  );
  const into = storage.entities.find(
    (e) =>
      e.entityId ===
      storage.relations.find((x) => x.relationId === lines.toRelationId)
        ?.sourceEntityId,
  );
  if (!into) throw unbound();
  const cells = lines.map.map((pair) =>
    copiedCell(storage, entity, into, pair),
  );
  // DOCUMENT-FROM-SOURCE-1: only the lines needing more than they have, each
  // copied with the difference (an empty cell is 0).
  const short = lines.shortfall;
  const needed = short && columnOf(entity, short.neededFieldId);
  // COPY-LEFT-1: or what it has, worked out now from what links to it.
  const figures = await figuresOf(
    client,
    storage,
    view,
    lines,
    scope,
    company,
    sourceIds,
  );
  const { only } = lines;
  const workedOut = `($${only ? 6 : 5}::jsonb ->> record_id::text)::numeric`;
  const have =
    short && (figures ? workedOut : columnOf(entity, short.haveFieldId));
  if (needed && have)
    cells.push(`(COALESCE(${needed},0) - COALESCE(${have},0))`);
  // SUPPLIER-CREDIT-1: the new line's link to the line it came from.
  if (lines.backLinkRelationId) cells.push('record_id');
  const numberField = docgenLineNumberFieldId(entity.entityId);
  const number = entity.columns.some((c) => c.canonicalFieldId === numberField)
    ? columnOf(entity, numberField)
    : undefined;
  // BUILTIN-LINKS-2 (review S1): the line's unit, its item and its number
  // ride after the copied cells, for the unit check.
  const unit = asks ? lines.unit : undefined;
  const copied = cells.length;
  if (unit)
    cells.push(
      columnOf(entity, unit.fromFieldId),
      columnOf(entity, unit.itemFieldId),
      number ?? 'NULL',
    );
  const known = cells.length;
  if (figures) cells.push(workedOut);
  // The largest cap plus one of each, so a source over its cap is named, not cut.
  const { rows } = await client.query<{
    source: string;
    spoken: string;
    id: string;
    values: (string | null)[];
  }>(
    `SELECT source, id, values, coalesce(line, place::text) AS spoken FROM (
       SELECT ${parent}::text AS source, record_id::text AS id,
              ARRAY[${cells.map((c) => `${c}::text`).join(',')}]::text[] AS values,
              ${number ? `${number}::text` : 'NULL::text'} AS line,
              row_number() OVER (PARTITION BY ${parent} ORDER BY ${number ? `${number}, ` : ''}record_id) AS place
         FROM ${table}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${parent} = ANY($3::uuid[])
          AND ${ofCompany}=$4
          AND archived_at IS NULL
          ${only ? `AND ${columnOf(entity, only.fieldId)}::text = ANY($5::text[])` : ''}
          ${needed && have ? `AND COALESCE(${needed},0) > COALESCE(${have},0)` : ''}) l
      WHERE place <= ${String(DOCGEN_BACK_LINE_CAP + 1)} ORDER BY source, place`,
    [
      ...scope,
      [...sourceIds],
      company,
      ...(only ? [[...only.optionIds]] : []),
      ...(figures
        ? [
            JSON.stringify(
              Object.fromEntries([...figures.values()].flatMap((m) => [...m])),
            ),
          ]
        : []),
    ],
  );
  const bySource = new Map<string, (string | null)[][]>();
  const from = new Map<string, string[]>();
  const strange = new Map<string, string>();
  for (const { source, id, values, spoken } of rows) {
    const mine = bySource.get(source) ?? [];
    bySource.set(source, mine);
    from.set(source, [...(from.get(source) ?? []), id]);
    // Never taken for nothing: it would copy more than is left.
    if (figures && asks && values[known] === null && !strange.has(source))
      strange.set(
        source,
        `Line ${spoken}: what it has cannot be worked out: the figure has no value now. Nothing was made.`,
      );
    lines.map.forEach((pair, k) => {
      const value = becomes(pair, values[k] ?? null, !asks);
      if (value === undefined && !strange.has(source))
        strange.set(source, `Line ${spoken} ${NO_PARTNER}`);
      values[k] = value ?? null;
    });
    mine.push(values);
  }
  const found = new Map<string, CopiedLines>();
  for (const [source, mine] of bySource)
    found.set(source, {
      cells: mine.map((x) => x.slice(0, copied)),
      from: from.get(source)!,
      problem:
        strange.get(source) ??
        (unit &&
          (await unitProblem(
            client,
            storage,
            scope,
            company,
            unit.baseUnitFieldId,
            mine.map((x, k) => ({
              unit: x[copied] ?? null,
              item: x[copied + 1] ?? null,
              number: x[copied + 2] ?? String(k + 1),
            })),
          ))),
    });
  return found;
}

/** What the linked record's own buttons add to one press for all of them. */
export interface OwnButton {
  /** The linked record type the buttons stand on. */
  readonly entity: Entity;
  /** Header values the press does not map itself. */
  readonly header: CreateTarget['header'];
  /** One for each own button that copies into the same line table. */
  readonly buttons: readonly {
    readonly label: string;
    readonly permissionId: string;
    readonly targetEntityId: string;
    /** The stages it works in; undefined for every stage. */
    readonly stateIds?: readonly string[] | undefined;
    /** FACTS-OF-DATES-1: what must hold of the linked record itself. */
    readonly when?: RecordCondition | undefined;
    readonly lines: Lines;
  }[];
  /** OUTSIDE-1-A6: the files those buttons take along. */
  readonly files: readonly DocumentGenerationFiles[];
  /** Own buttons that copy into another line table: said, never dropped. */
  readonly notCopied: readonly string[];
}

/**
 * The buttons of the linked record's own type that make this same type and
 * copy lines into it. None: a press makes the bare record, as before.
 */
export function ownButton(
  view: Pick<RequestRuntimeView, 'projections'>,
  generations: readonly DocumentGenerationDeclaration[],
  { entity }: Pick<LinkedMaking, 'entity'>,
  target: CreateTarget,
): OwnButton | undefined {
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const own = generations.flatMap(({ target: made, ...one }) =>
    one.sourceEntityId === entity.entityId &&
    made.kind === 'create' &&
    made.entityId === target.entityId &&
    !made.perLine &&
    !made.perLinked
      ? createdLists(made).map((lines, k) => ({
          ...one,
          made,
          lines,
          first: k === 0,
        }))
      : [],
  );
  const [first] = own;
  if (!first) return undefined;
  // OUTSIDE-1-A5: every list of a button that shares the first one's table.
  const beside = new Set(
    own
      .filter(({ lines }) => lines.toRelationId === first.lines.toRelationId)
      .map(({ operationId }) => operationId),
  );
  const same = own.filter(({ operationId }) => beside.has(operationId));
  const mapped = new Set<string>(target.header.map(({ to }) => to));
  return {
    entity,
    header: same
      .filter((one) => one.first)
      .flatMap(({ made }) => made.header)
      .filter(({ to }) => !mapped.has(to) && mapped.add(to)),
    buttons: same.map(
      ({ label, operationId, gateStateIds, gateWhen, lines }) => {
        const operation = operations.find((o) => o.operationId === operationId);
        if (!operation) throw unbound();
        return {
          label,
          permissionId: operation.permissionId,
          targetEntityId: target.entityId,
          ...(gateStateIds?.length && { stateIds: gateStateIds }),
          ...(gateWhen && { when: gateWhen }),
          lines,
        };
      },
    ),
    files: same.flatMap(({ first, made }) =>
      first && made.files ? [made.files] : [],
    ),
    notCopied: own
      .filter((one) => one.first && !same.includes(one))
      .map((x) => x.label),
  };
}

/** One new line: its table, and where each cell goes. */
export interface CopiedLine {
  readonly toRelationId: string;
  /** OUTSIDE-1-A6: the line it was read from; none of a line that is made from
   * the record itself. */
  readonly from?: string | undefined;
  readonly fromRelationId?: string | undefined;
  readonly cells: readonly (readonly [to: string, value: string | null])[];
}

export interface Copies {
  /** The new record's lines. */
  readonly copies: readonly CopiedLine[];
  /** Why nothing is made for it, as words behind its name; undefined when its
   * own button would make it for this person now. */
  readonly leftOut?: string | undefined;
  readonly problem?: string | undefined;
}

export const NO_LINES = 'there are no lines to copy';
/** The linked records with what their own button would copy of each. */
export async function withCopies<
  Row extends { readonly id: string; readonly state?: string | null },
>(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  own: OwnButton | undefined,
  scope: Scope,
  company: string,
  rows: readonly Row[],
): Promise<(Row & Copies)[]> {
  const read: (readonly [Lines, ReadonlyMap<string, CopiedLines>])[] = [];
  const refused = new Set<string>();
  const unmet: (readonly [string, ReadonlyMap<string, boolean>])[] = [];
  for (const {
    label,
    permissionId,
    targetEntityId,
    lines,
    when,
  } of own?.buttons ?? []) {
    if (when)
      unmet.push([
        when.message.replace(/\.$/u, ''),
        await withModuleRuntimeRole(client, () =>
          conditionHolds(
            client,
            storage,
            own!.entity,
            when,
            scope,
            company,
            rows.map(({ id }) => id),
          ),
        ),
      ]);
    // Read from the policy as it is now, as the button itself is asked.
    const { rows: allowed } = await client.query<{ allowed: boolean }>(
      'SELECT platform.docgen_target_permitted($1,$2,$3) AS allowed',
      [company, permissionId, targetEntityId],
    );
    if (allowed[0]?.allowed !== true) refused.add(label);
    read.push([
      lines,
      await withModuleRuntimeRole(client, () =>
        copiedLines(
          client,
          storage,
          view,
          lines,
          scope,
          company,
          rows.map(({ id }) => id),
          true,
        ),
      ),
    ]);
  }
  return rows.map((row) => {
    const mine = read.map(([lines, by]) => [lines, by.get(row.id)] as const);
    const copies = mine.flatMap(([lines, found]) =>
      (found?.cells ?? []).map((cells, at) =>
        lineOf(lines, cells, found!.from[at]),
      ),
    );
    const stopped = own?.buttons.find(
      ({ stateIds }) => stateIds && !stateIds.includes(row.state ?? ''),
    );
    const asked = unmet.find(([, holds]) => holds.get(row.id) !== true);
    return {
      ...row,
      copies,
      leftOut: refused.size
        ? `you may not press ${[...refused].map((one) => `“${one}”`).join(' and ')}, which makes it with its lines`
        : stopped
          ? `“${stopped.label}” is not available in the stage it is in`
          : asked
            ? asked[0]
            : own && !copies.length
              ? NO_LINES
              : undefined,
      problem: mine.find(([, found]) => found?.problem)?.[1]?.problem,
    };
  });
}
