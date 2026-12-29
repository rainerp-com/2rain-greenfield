/**
 * TOTALS-RULE-1: a limit on what other records take from a record: "this total
 * of the records that name it is at most this number, or this other total, of
 * the record itself". Every writer of a stored value asks it here, on both
 * sides: when a record that is counted is written, and when the record that is
 * taken from is. It names no record type, no page and no engine.
 *
 * One order of locks, the one a list of steps has (`lockStepRecords`): the
 * counted record itself, then the records it belongs to and takes from
 * together, the deepest type first, then type, then record ID; before any value
 * of the write is worked out, because that reads the same records under a
 * weaker lock. A writer that would have to wait against that order does not
 * wait and is refused, so among limits nobody waits in a circle. The total is
 * read after the lock is held, in a statement of its own, so it sees what the
 * writer before saved.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type {
  BoundFormulaValidation,
  BoundValidationAggregate,
} from '../../canonical-model/src/formula-validation-bindings.js';
import { takenLimitSides } from '../../canonical-model/src/formula-validation-bindings.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  MALFORMED_TAKEN_TOTAL,
  ModuleRuntimeInterpreterError,
  TAKEN_RECORD,
  takenTotalSql,
} from './module-runtime-interpreter.js';
import { approvalCompanyPredicate } from './move-approval.js';
import { connectionOf } from './request-context.js';
import { heightOf, type StepLockRecord } from './step-locks.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type StorageRelation = StorageTargetPayloadV1['relations'][number];
type Scoped = { readonly view: RequestRuntimeView } & {
  readonly storage: StorageTargetPayloadV1;
};

/** One limit, as a release states it. */
interface Limit {
  readonly binding: BoundFormulaValidation;
  readonly names: { readonly total: string; readonly limit: string };
  /** The record type that is taken from. */
  readonly entityId: string;
  readonly total: BoundValidationAggregate;
  /** What it may not go above: a field of the record, or another total. */
  readonly limitField: string;
  readonly limitTotal: BoundValidationAggregate | undefined;
}

/** A record that is taken from. */
interface Source {
  readonly entity: StorageEntity;
  readonly recordId: string;
  readonly company: string | null;
}

interface Figures {
  readonly total: bigint;
  readonly limit: bigint | null;
}

interface Asked {
  readonly limit: Limit;
  readonly source: Source;
  readonly before: Figures;
  /** Whose figure this act writes, and where its sentence stands. */
  side: 'takes' | 'takenFrom';
  anchors: readonly string[];
}

/** The name of the record that is taken from ('' when it has none), for a
 * person who may be told the figures of a limit; null for anybody else. */
export type TakenTeller = (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  limit: {
    readonly entityId: string;
    readonly limitField: string;
    readonly totals: readonly BoundValidationAggregate[];
  },
  source: { readonly recordId: string; readonly company: string | null },
) => Promise<string | null>;

interface Act {
  /** The release check writes made-up records, which no limit is for. */
  verifying: boolean;
  /** Of the person whose press it is; a list learns it with its first step. */
  tells: TakenTeller | null;
  /** Asked again when all is written: a rule that read a total before. */
  readonly later: Map<string, () => Promise<void>>;
  readonly held: Set<string>;
  last: string;
  readonly asked: Map<string, Asked>;
  storage: StorageTargetPayloadV1 | undefined;
}

const acts = new WeakMap<PoolClient, Act>();
const actOf = (client: PoolClient) => acts.get(connectionOf(client));
const known = new WeakMap<object, readonly Limit[]>();
const none = async () => undefined;

export const TAKEN_BUSY = 'MODULE_TAKEN_BUSY';
export const TAKEN_BUSY_SENTENCE =
  'Somebody else is changing the same record at this moment. Nothing was changed; do it again.';

const PLACES = 36;
const units = (value: string): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match || (match[3] ?? '').length > PLACES)
    throw new Error('a taken figure is not a plain number');
  return BigInt(
    `${match[1]!}${match[2]!}${(match[3] ?? '').padEnd(PLACES, '0')}`,
  );
};
const roomOf = ({ total, limit }: Figures): bigint | null =>
  limit === null ? null : limit - total;

/** 480, 1.5, or 1,250.00 CAD: as a person writes it. */
export function takenFigure(value: bigint, currency: string | null): string {
  const sign = value < 0n ? '-' : '';
  const digits = String(value < 0n ? -value : value).padStart(PLACES + 1, '0');
  const whole = digits.slice(0, -PLACES).replace(/\B(?=(\d{3})+$)/gu, ',');
  const fraction = digits.slice(-PLACES).replace(/0+$/u, '');
  return currency === null
    ? `${sign}${whole}${fraction && `.${fraction}`}`
    : `${sign}${whole}.${fraction.padEnd(2, '0')} ${currency}`;
}

function limitsOf(view: RequestRuntimeView): readonly Limit[] {
  const payload = view.projections.formulaRule?.payload;
  if (typeof payload !== 'object' || payload === null) return [];
  let limits = known.get(payload);
  if (!limits) {
    limits = parseFormulaValidationBindings(payload).flatMap((binding) => {
      if (!binding.taken) return [];
      const sides = takenLimitSides(binding.rule);
      const totalOf = (id: string | undefined) =>
        binding.aggregates?.find(({ fieldId }) => fieldId === id);
      const total = totalOf(sides?.total);
      if (!sides || !total)
        throw new ModuleRuntimeInterpreterError(
          'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED',
          'a limit on what is taken names no total',
          binding.rule.ruleId,
        );
      return [
        {
          binding,
          names: binding.taken,
          entityId: binding.rule.targetId,
          total,
          limitField: sides.limit,
          limitTotal: totalOf(sides.limit),
        },
      ];
    });
    known.set(payload, limits);
  }
  return limits;
}

const totalsOf = ({ total, limitTotal }: Limit) => [
  total,
  ...(limitTotal ? [limitTotal] : []),
];

/** The links by which records of this type count towards a limit. */
function countedLinks(
  { view, storage }: Scoped,
  entityId: string,
): { readonly limit: Limit; readonly relation: StorageRelation }[] {
  return limitsOf(view).flatMap((limit) =>
    totalsOf(limit).flatMap(({ childEntityId, relationId }) => {
      if (childEntityId !== entityId) return [];
      const relation = storage.relations.find(
        (one) =>
          one.relationId === relationId && one.sourceEntityId === entityId,
      );
      if (!relation)
        throw new ModuleRuntimeInterpreterError(
          'MODULE_STORAGE_TARGET_MALFORMED',
          'a limit counts by a link that is not stored',
          relationId,
        );
      return [{ limit, relation }];
    }),
  );
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const HERE = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;

const entityOf = (storage: StorageTargetPayloadV1, entityId: string) => {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (!entity)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_STORAGE_TARGET_MALFORMED',
      'a limit names a record type that is not stored',
      entityId,
    );
  return entity;
};

/** The record that is taken from, looked up in the company its link carries. */
async function sourceAt(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  relation: StorageRelation,
  recordId: string,
  company: string | null,
): Promise<Source | null> {
  const entity = entityOf(storage, relation.targetEntityId);
  const owner = entity.legalEntity?.column;
  if (!owner) return { entity, recordId, company: null };
  if (
    company !== null &&
    relation.foreignKey.sourceColumns.includes(owner) &&
    relation.foreignKey.targetColumns.includes(owner)
  )
    return { entity, recordId, company };
  const { rows } = await client.query<{ company: string }>(
    `SELECT ${quoted(owner)}::text AS company
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE ${HERE} AND ${quoted(entity.recordIdentity.column)} = $1
      LIMIT 2`,
    [recordId],
  );
  // None: the write itself refuses a link that leads nowhere.
  if (!rows[0]) return null;
  if (rows.length > 1)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_RECORD_NOT_FOUND',
      'module record was not found',
    );
  return { entity, recordId, company: rows[0].company };
}

const heights = new WeakMap<object, Map<string, number>>();
/** Where a record stands in the one order: the deepest type first. */
export function lockPlace(
  storage: StorageTargetPayloadV1,
  { entity, recordId, company }: Source,
): string {
  let known_ = heights.get(storage);
  if (!known_) heights.set(storage, (known_ = new Map()));
  let height = known_.get(entity.entityId);
  if (height === undefined)
    known_.set(entity.entityId, (height = heightOf(storage, entity.entityId)));
  return `${String(99 - height).padStart(2, '0')} ${entity.entityId} ${recordId.toLowerCase()} ${company ?? ''}`;
}
const keyOf = ({ entity, recordId, company }: Source) =>
  `${entity.entityId} ${recordId.toLowerCase()} ${company ?? ''}`;

/** A press waits this long for a record somebody else holds, and no longer: a
 * few people on one record behind one slow press must not stop the others. */
const WAIT = '4000ms';

/** Holds the records that are taken from until the act is done, in order. */
async function hold(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  sources: readonly Source[],
) {
  const act = actOf(client);
  const wanted = [
    ...new Map(sources.map((one) => [lockPlace(storage, one), one])),
  ]
    .filter(([place]) => !act?.held.has(place))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!wanted.length) return;
  const { rows } = await client.query<{ was: string }>(
    `SELECT was, set_config('lock_timeout', $1, true)
       FROM (SELECT current_setting('lock_timeout') AS was OFFSET 0) AS now`,
    [WAIT],
  );
  for (const [place, { entity, recordId, company }] of wanted) {
    const values: unknown[] = [recordId];
    await client
      .query(
        `SELECT 1 FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE ${HERE} AND ${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values)}
          FOR NO KEY UPDATE${act && place < act.last ? ' NOWAIT' : ''}`,
        values,
      )
      .catch((error: unknown) => {
        // The transaction is over: nothing was changed and it is done again.
        if ((error as { code?: unknown } | null)?.code !== '55P03') throw error;
        throw new ModuleRuntimeInterpreterError(
          TAKEN_BUSY,
          TAKEN_BUSY_SENTENCE,
          entity.entityId,
        );
      });
    if (!act) continue;
    act.held.add(place);
    if (place > act.last) act.last = place;
  }
  await client.query("SELECT set_config('lock_timeout', $1, true)", [
    rows[0]!.was,
  ]);
}

/** What is taken and what may be, as stored now, under the lock. */
async function figuresOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  limit: Limit,
  { entity, recordId, company }: Source,
): Promise<Figures | null> {
  const values: unknown[] = [];
  const total = takenTotalSql(storage, entity, limit.total, values);
  const column = entity.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === limit.limitField,
  );
  if (!limit.limitTotal && !column)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_STORAGE_TARGET_MALFORMED',
      'a limit reads a field that is not stored',
      limit.limitField,
    );
  const most = limit.limitTotal
    ? takenTotalSql(storage, entity, limit.limitTotal, values)
    : `${TAKEN_RECORD}.${quoted(column!.physicalName)}::text`;
  const id = values.push(recordId);
  const { rows } = await client.query<{
    isolation: string;
    total: string;
    most: string | null;
  }>(
    `SELECT current_setting('transaction_isolation') AS isolation, ${total} AS total, ${most} AS most
       FROM north_star_module.${quoted(entity.physicalTableName)} AS ${TAKEN_RECORD}
      WHERE ${TAKEN_RECORD}.tenant_id = north_star_internal.trusted_tenant_id()
        AND ${TAKEN_RECORD}.environment_id = north_star_internal.trusted_environment_id()
        AND ${TAKEN_RECORD}.${quoted(entity.recordIdentity.column)} = $${String(id)}${approvalCompanyPredicate(entity, company, values, `${TAKEN_RECORD}.`)}`,
    values,
  );
  const row = rows[0];
  if (!row) return null;
  // A snapshot from before the lock would not see what was just taken.
  if (row.isolation !== 'read committed')
    throw new ModuleRuntimeInterpreterError(
      'MODULE_TAKEN_ISOLATION',
      'a limit on what is taken needs READ COMMITTED isolation',
      limit.binding.rule.ruleId,
    );
  if (row.total === MALFORMED_TAKEN_TOTAL || row.most === MALFORMED_TAKEN_TOTAL)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_VALIDATION_OPERAND_MALFORMED',
      limit.binding.rule.message,
      limit.binding.rule.ruleId,
    );
  return {
    total: units(row.total),
    limit: row.most === null ? null : units(row.most),
  };
}

/** Nobody is stopped who takes no more than before (the limit came later). */
async function judge(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { anchors, before, limit, side, source }: Asked,
): Promise<void> {
  const now = await figuresOf(client, storage, limit, source);
  const room = now && roomOf(now);
  if (!now || room === null || room >= 0n) return;
  const was = roomOf(before);
  if (was !== null && room >= was) return;
  const act = actOf(client);
  const { rule } = limit.binding;
  let said = rule.message.trim();
  const title = act?.tells
    ? await act.tells(
        client,
        storage,
        {
          entityId: limit.entityId,
          limitField: limit.limitField,
          totals: totalsOf(limit),
        },
        source,
      )
    : null;
  if (title !== null) {
    const { valueType } = limit.total;
    const figure = (value: bigint) =>
      takenFigure(
        value,
        valueType.kind === 'decimal' ? valueType.currency : null,
      );
    const { limit: most, total } = limit.names;
    const figures =
      side === 'takenFrom'
        ? now.total === before.total
          ? `“${total}” is ${figure(now.total)} already, more than “${most}” would then allow.`
          : `“${total}” would be ${figure(now.total)}, and “${most}” is ${figure(now.limit!)}.`
        : `${was !== null && was > 0n ? `${figure(was)} is left` : 'Nothing is left'}: “${most}” is ${figure(now.limit!)} and “${total}” is ${figure(before.total)} already.`;
    said = `${said}${/[.!?]$/u.test(said) ? '' : '.'} ${title ? `${title}: ` : ''}${title && figures.startsWith('N') ? `n${figures.slice(1)}` : figures}`;
  }
  throw new ModuleRuntimeInterpreterError(
    'MODULE_VALIDATION_REFUSED',
    said,
    rule.ruleId,
    { fieldAnchors: JSON.stringify(anchors) },
  );
}

/**
 * One act of a person or of an automation: whatever it writes is asked once,
 * at its end, of what it leaves. A writer outside an act asks at once.
 */
export async function takenInOneAct<T>(
  client: PoolClient,
  how: Pick<Act, 'verifying' | 'tells'>,
  underModule: <R>(run: () => Promise<R>) => Promise<R>,
  run: () => Promise<T>,
): Promise<T> {
  const outer = actOf(client);
  if (outer) {
    // A list that is kept or thrown away whole is one act.
    Object.assign(outer, how);
    return run();
  }
  const act: Act = {
    ...how,
    later: new Map(),
    held: new Set(),
    last: '',
    asked: new Map(),
    storage: undefined,
  };
  const connection = connectionOf(client);
  acts.set(connection, act);
  try {
    const done = await run();
    if (act.asked.size || act.later.size)
      await underModule(async () => {
        for (const [, ask] of act.later) await ask();
        for (const [, one] of [...act.asked].sort(([a], [b]) =>
          a < b ? -1 : 1,
        ))
          await judge(client, act.storage!, one);
      });
    return done;
  } finally {
    acts.delete(connection);
  }
}

/** A rule that read a total before the write is asked again when the whole act
 * is written: a step or a fill may have added what it counts. */
export function askWhenAllIsWritten(
  client: PoolClient,
  key: string,
  ask: () => Promise<void>,
): void {
  const act = actOf(client);
  if (act && !act.verifying) act.later.set(key, ask);
}

export interface TakenWrite {
  readonly recordId: string;
  /** The company the record is written in; absent: read from its row. */
  readonly company?: string | null | undefined;
  readonly creating?: boolean;
  /** Its links as this write leaves them, by relation ID: only the ones that
   * are written. A new record has no others. */
  readonly links?: Readonly<Record<string, string | null | undefined>>;
}

/** New records, or more links of them, of one type. */
export interface TakenWrites {
  readonly entityId: string;
  readonly links: readonly NonNullable<TakenWrite['links']>[];
}

/**
 * Locks, together and in order, what records will take from and the records
 * they belong to, before any value of them is worked out. `own`: a saved record
 * that is written, whose own row comes first.
 */
export async function holdTakenFrom(
  client: PoolClient,
  scope: Scoped,
  writes: readonly TakenWrites[],
  company: string | null,
  own?: { readonly entity: StorageEntity; readonly recordId: string },
): Promise<void> {
  const act = actOf(client);
  if (act?.verifying || !limitsOf(scope.view).length) return;
  const { storage } = scope;
  const sources: Source[] = [];
  let of = company;
  for (const { entityId, links } of writes) {
    if (!countedLinks(scope, entityId).length) continue;
    const relations = storage.relations.filter(
      (one) =>
        one.sourceEntityId === entityId &&
        one.relationColumn.origin !== 'field' &&
        (one.ownership === 'parentScopedChild' ||
          countedLinks(scope, entityId).some(
            ({ relation }) => relation.relationId === one.relationId,
          )),
    );
    const named = [...links];
    if (own?.entity.entityId === entityId) {
      const row = await ownRow(
        client,
        own.entity,
        own.recordId,
        company,
        relations,
      );
      if (!row) return;
      of = row.company;
      named.push(row.links);
    }
    for (const relation of relations)
      for (const id of new Set(
        named.flatMap((one) => one[relation.relationId] ?? []),
      )) {
        const source = await sourceAt(client, storage, relation, id, of);
        if (source) sources.push(source);
      }
  }
  await hold(client, storage, sources);
  // What is found on the way later stands after this record or is not waited for.
  if (act && own) {
    const place = lockPlace(storage, { ...own, company: of });
    if (place > act.last) act.last = place;
  }
}

/** A list of steps locks these with its records, in its one order. */
export async function takenByRecords(
  client: PoolClient,
  scope: Scoped,
  records: readonly StepLockRecord[],
  company: string | null | undefined,
): Promise<readonly StepLockRecord[]> {
  const found: StepLockRecord[] = [];
  if (!limitsOf(scope.view).length) return found;
  for (const { entityId, recordId } of records) {
    const links = countedLinks(scope, entityId);
    const entity = scope.storage.entities.find(
      (one) => one.entityId === entityId,
    );
    if (!links.length || !entity) continue;
    const row = await ownRow(
      client,
      entity,
      recordId,
      company ?? null,
      links.map(({ relation }) => relation),
      false,
    );
    for (const { relation } of links) {
      const id = row?.links[relation.relationId];
      if (id) found.push({ entityId: relation.targetEntityId, recordId: id });
    }
  }
  return found;
}

/** A saved record's company and the links that count, its row held. */
async function ownRow(
  client: PoolClient,
  entity: StorageEntity,
  recordId: string,
  company: string | null,
  relations: readonly StorageRelation[],
  held = true,
): Promise<{
  readonly company: string | null;
  readonly links: Readonly<Record<string, string | null>>;
} | null> {
  const values: unknown[] = [recordId];
  const columns = [
    ...new Set(relations.map((one) => one.relationColumn.physicalName)),
  ];
  const { rows } = await client.query<Record<string, string | null>>(
    `SELECT ${[
      `${entity.legalEntity ? quoted(entity.legalEntity.column) : 'NULL'}::text AS own_company`,
      ...columns.map((name) => `${quoted(name)}::text AS ${quoted(name)}`),
    ].join(', ')}
       FROM north_star_module.${quoted(entity.physicalTableName)}
      WHERE ${HERE} AND ${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values)}
      LIMIT 2${held ? ' FOR NO KEY UPDATE' : ''}`,
    values,
  );
  // None: the statement itself says that the record is not there.
  const row = rows[0];
  if (!row) return null;
  if (rows.length > 1)
    throw new ModuleRuntimeInterpreterError(
      'MODULE_RECORD_NOT_FOUND',
      'module record was not found',
    );
  return {
    company: row.own_company ?? null,
    links: Object.fromEntries(
      relations.map((one) => [
        one.relationId,
        row[one.relationColumn.physicalName] ?? null,
      ]),
    ),
  };
}

/**
 * Called by every writer of a stored value around its one statement: before it
 * the records that are taken from are locked and read; what is returned is
 * called after it.
 */
export async function keepWithinTaken(
  client: PoolClient,
  scope: Scoped,
  entity: StorageEntity,
  write: TakenWrite,
): Promise<() => Promise<void>> {
  const act = actOf(client);
  if (act?.verifying) return none;
  const counted = countedLinks(scope, entity.entityId);
  const own = write.creating
    ? []
    : limitsOf(scope.view).filter((one) => one.entityId === entity.entityId);
  if (!counted.length && !own.length) return none;
  let company = write.company ?? null;
  let links: Readonly<Record<string, string | null | undefined>> = {};
  if (!write.creating) {
    // The counted record first: its own row, before what it takes from.
    const row = await ownRow(
      client,
      entity,
      write.recordId,
      company,
      counted.map(({ relation }) => relation),
    );
    if (!row) return none;
    ({ company, links } = row);
  }
  const touched: { limit: Limit; source: Source; side: Asked['side'] }[] =
    own.map((limit) => ({
      limit,
      source: { entity, recordId: write.recordId, company },
      side: 'takenFrom',
    }));
  for (const { limit, relation } of counted)
    for (const id of new Set([
      links[relation.relationId],
      write.links?.[relation.relationId],
    ])) {
      if (!id) continue;
      const source = await sourceAt(
        client,
        scope.storage,
        relation,
        id,
        company,
      );
      if (source) touched.push({ limit, source, side: 'takes' });
    }
  await hold(
    client,
    scope.storage,
    touched.map(({ source }) => source),
  );
  const asked = act?.asked ?? new Map<string, Asked>();
  if (act) act.storage = scope.storage;
  for (const { limit, side, source } of touched) {
    const key = `${keyOf(source)} ${limit.binding.rule.ruleId}`;
    const amounts = totalsOf(limit).filter(
      ({ childEntityId }) => childEntityId === entity.entityId,
    );
    const anchors =
      side === 'takenFrom'
        ? limit.binding.rule.fieldAnchors
        : amounts.map((one) => one.aggregandFieldId ?? one.relationId);
    const before = asked.get(key);
    if (before) {
      // What a person changes on the record itself is what they are told of.
      if (side === 'takenFrom') Object.assign(before, { side, anchors });
      continue;
    }
    const figures = await figuresOf(client, scope.storage, limit, source);
    if (figures)
      asked.set(key, { limit, source, side, anchors, before: figures });
  }
  if (act) return none;
  return async () => {
    for (const one of asked.values()) await judge(client, scope.storage, one);
  };
}
