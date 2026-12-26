import type { PoolClient } from 'pg';

import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { FINISHED_DOCUMENT_STATES } from './finished-documents.js';
import {
  columnOf,
  holdsMoney,
  owedTerms,
  quoted,
  tableOf,
  type MergeRelease,
} from './record-merge-owed.js';
import type { MergeEntity } from './record-merge-state.js';

/**
 * MERGE-RECORDS-1, design decision 3: which live records still name the
 * duplicate and are not finished. A record names it by a link or by its stored
 * id in a text column (the built-in documents have no declared link), so every
 * column that can hold the id is asked. Anything not known to be finished
 * counts as unfinished.
 */
export interface OpenReference {
  /** The document a person opens: the line's order, never the line. */
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string | null;
  /** What is open on a record that its own stage calls finished. */
  readonly why?: readonly OpenReason[];
}

/**
 * Review round 3: why a finished record still blocks. `runs`: its time is
 * still charged, next on `day` (null: when it ends). `unbilled`: something is
 * due now. `out` and `booked`: the booking engine holds a live booking.
 * `time`: clocked time no issued invoice holds. `timeUnapproved`: the same,
 * where the history does not show the approval its button asks for. `credit`: goods that went back
 * to a supplier who still has to credit them. `held`: by its own actions it
 * has another record, or another one has it. `overBilled`: its time ended,
 * and the customer is still owed a credit. `due`: a due rule or a meter counts
 * on it, and it would stay with the duplicate.
 */
export interface OpenReason {
  readonly kind:
    | 'runs'
    | 'unbilled'
    | 'overBilled'
    | 'out'
    | 'booked'
    | 'clock'
    | 'link'
    | 'time'
    | 'timeUnapproved'
    | 'credit'
    | 'due'
    | 'held'
    | 'unknown';
  readonly day?: string | null;
  /** `unknown`: why it could not be worked out, in the engine's own words.
   * `due`: the due rule or the meter that counts on it. */
  readonly say?: string;
}

/** Each record once, with every reason found for it. */
export function eachOnce(
  open: readonly OpenReference[],
): readonly OpenReference[] {
  const found = new Map<string, OpenReference>();
  for (const one of open) {
    const key = one.entityId + '/' + one.recordId;
    const known = found.get(key);
    const why = [...(known?.why ?? [])];
    for (const reason of one.why ?? [])
      if (
        !why.some(
          (w) =>
            w.kind === reason.kind &&
            // Every due rule and meter that counts on it is named.
            (w.kind !== 'due' || w.say === reason.say),
        )
      )
        why.push(reason);
    found.set(key, { ...one, ...(why.length && { why }) });
  }
  return [...found.values()];
}

export type { MergeRelease };

const local = (entityId: string) => entityId.split(':entity.')[1] ?? '';

interface Finish {
  readonly column: string;
  readonly states: readonly string[];
  /** Amounts-owed documents: finished only when nothing is open. */
  readonly balance?: { readonly column: string; readonly voided: string };
}

/** How a stored row of this type says it is finished; null when it cannot. */
export function finishOf(
  release: MergeRelease,
  entity: MergeEntity,
): Finish | null {
  const definition = release.definition as V6NormalizedApplicationPackage;
  const machine = definition.stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === entity.entityId,
  );
  const builtIn = FINISHED_DOCUMENT_STATES[local(entity.entityId)];
  if (machine) {
    const column = columnOf(
      release.storage,
      entity,
      machine.stateField.fieldId,
    );
    if (!column) return null;
    const item = definition.openItems?.find(
      (one) => one.entityId === entity.entityId,
    );
    const balance =
      item && columnOf(release.storage, entity, item.balanceFieldId);
    return {
      column,
      // An amounts-owed type whose balance cannot be read is never finished,
      // and money held for somebody is owed until its document is void.
      states:
        item && !balance
          ? []
          : item && holdsMoney(release, entity.entityId)
            ? [item.states.void]
            : machine.states
                .filter(
                  (state) =>
                    state.terminal ||
                    builtIn?.some((end) => state.stateId.endsWith('_' + end)),
                )
                .map((state) => state.stateId),
      ...(item && balance
        ? { balance: { column: balance, voided: item.states.void } }
        : {}),
    };
  }
  if (!builtIn) return null;
  const field = entity.columns.find((c) =>
    c.canonicalFieldId.endsWith(':field.' + local(entity.entityId) + '_state'),
  );
  return field
    ? {
        column: field.physicalName,
        states: field.fieldContract.enumOptionIds.filter((id) =>
          builtIn.some((end) => id.endsWith('_state_' + end)),
        ),
      }
    : null;
}

/** Figures and facts no operation touches: no person can finish them. */
function writtenByTheProduct(release: MergeRelease, entity: MergeEntity) {
  return !(
    release.definition as V6NormalizedApplicationPackage
  ).operations.some(
    ({ effect }) =>
      'entity' in effect && effect.entity.targetId === entity.entityId,
  );
}

/** The record's own lines, aliases and addresses, at any depth. */
function childrenOf(
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly { readonly entity: MergeEntity; readonly column: string }[] {
  return storage.relations.flatMap((r) => {
    const entity =
      r.ownership === 'parentScopedChild' && r.targetEntityId === entityId
        ? storage.entities.find((e) => e.entityId === r.sourceEntityId)
        : undefined;
    return entity ? [{ entity, column: r.relationColumn.physicalName }] : [];
  });
}

function familyOf(storage: StorageTargetPayloadV1, entityId: string) {
  const types = new Set([entityId]);
  for (const type of types)
    for (const child of childrenOf(storage, type))
      types.add(child.entity.entityId);
  return types;
}

/** Every column of `entity` that can hold the id of a record of `targets`. */
export function namingColumns(
  storage: StorageTargetPayloadV1,
  entity: MergeEntity,
  targets: ReadonlySet<string>,
): readonly { readonly name: string; readonly uuid: boolean }[] {
  const links = storage.relations.filter(
    (r) => r.sourceEntityId === entity.entityId,
  );
  const linked = new Set(links.map((l) => l.relationColumn.physicalName));
  return [
    // The duplicate's own lines, aliases and addresses stay with it.
    ...links
      .filter(
        (l) =>
          targets.has(l.targetEntityId) && l.ownership !== 'parentScopedChild',
      )
      .map((l) => ({
        name: l.relationColumn.physicalName,
        uuid: l.relationColumn.postgresqlType === 'uuid',
      })),
    ...entity.columns
      .filter((column) => {
        if (
          column.fieldContract.fieldKind !== 'textFieldType' ||
          linked.has(column.physicalName)
        )
          return false;
        const width = /^varchar\((\d+)\)$/u.exec(column.postgresqlType);
        return !width || Number(width[1]) >= 36;
      })
      .map((column) => ({
        name: column.physicalName,
        uuid: column.postgresqlType === 'uuid',
      })),
  ];
}

/** True when the row's stage says it is finished. */
function finishedSql(
  finish: Finish,
  alias: string,
  bind: (value: unknown) => string,
) {
  const at = (column: string) => alias + '.' + quoted(column);
  return [
    at(finish.column) + '::text = ANY(' + bind(finish.states) + '::text[])',
    ...(finish.balance
      ? [
          '(' +
            at(finish.balance.column) +
            ' = 0 OR ' +
            at(finish.column) +
            '::text = ' +
            bind(finish.balance.voided) +
            '::text)',
        ]
      : []),
  ].join(' AND ');
}

export function parentOf(
  storage: StorageTargetPayloadV1,
  entity: MergeEntity,
): {
  readonly link: StorageTargetPayloadV1['relations'][number];
  readonly parent: MergeEntity;
} | null {
  const link = storage.relations.find(
    (r) =>
      r.sourceEntityId === entity.entityId &&
      r.ownership === 'parentScopedChild',
  );
  const parent =
    link && storage.entities.find((e) => e.entityId === link.targetEntityId);
  return link && parent ? { link, parent } : null;
}

/** The statement for one record type, or null when it cannot name the target. */
export function openReferenceSql(
  release: MergeRelease,
  source: MergeEntity,
  target: string,
  /** The record, then the lines, aliases and addresses that are its own. */
  ids: readonly string[],
  limit: number,
  /** The records that are finished instead of those that are not. */
  finished = false,
): {
  readonly holder: string;
  readonly text: string;
  readonly values: unknown[];
} | null {
  const { storage } = release;
  if (source.lifecycle !== 'active' || writtenByTheProduct(release, source))
    return null;
  const family = familyOf(storage, target);
  const columns = namingColumns(storage, source, family);
  if (!columns.length) return null;
  const values: unknown[] = [ids];
  const bind = (value: unknown) => '$' + String(values.push(value));
  // Climb to the record a person opens. A line's own stage never speaks for
  // the document it is on: every level that has a stage is judged, and a
  // document without one cannot say that it is finished.
  const joins: string[] = [];
  let holder = source;
  let alias = 'r0';
  let finish = finishOf(release, holder);
  const judged = (type: MergeEntity, name: string, end: Finish | null) => [
    ...(end ? ['(' + finishedSql(end, name, bind) + ') IS NOT TRUE'] : []),
    ...owedTerms(release, type, name, bind),
  ];
  const open = judged(holder, alias, finish);
  for (let depth = 1; depth < 5; depth++) {
    const up = parentOf(storage, holder);
    if (!up) break;
    const next = 'r' + String(depth);
    joins.push(
      [
        'JOIN',
        tableOf(up.parent),
        next,
        'ON',
        next + '.' + quoted(up.parent.recordIdentity.column),
        '=',
        alias + '.' + quoted(up.link.relationColumn.physicalName),
        'AND',
        next + '.' + quoted(up.parent.archive.archivedAtColumn),
        'IS NULL',
      ].join(' '),
    );
    holder = up.parent;
    alias = next;
    finish = finishOf(release, holder);
    open.push(...judged(holder, alias, finish));
  }
  if (!finish) open.push('true');
  const at = (column: string) => alias + '.' + quoted(column);
  const names = columns
    .map(
      (c) =>
        'r0.' +
        quoted(c.name) +
        ' = ANY($1::' +
        (c.uuid ? 'uuid[])' : 'text[])'),
    )
    .join(' OR ');
  const text = [
    'SELECT DISTINCT',
    at(holder.recordIdentity.column) + '::text AS id,',
    holder.legalEntity
      ? at(holder.legalEntity.column) + '::text AS company,'
      : 'NULL::text AS company,',
    at(holder.optimisticRevision.column) + '::int AS revision',
    'FROM',
    tableOf(source),
    'r0',
    ...joins,
    'WHERE r0.' + quoted(source.archive.archivedAtColumn) + ' IS NULL',
    'AND r0.' + quoted(source.recordIdentity.column) + '<>ALL($1::uuid[])',
    'AND (' +
      names +
      ') AND ' +
      (finished ? 'NOT ' : '') +
      '(' +
      open.join(' OR ') +
      ')',
    'ORDER BY 1 LIMIT ' + bind(limit),
  ].join(' ');
  return { holder: holder.entityId, text, values };
}

/** The live lines, aliases and addresses that stay with the duplicate. */
export interface OwnLines {
  readonly entityId: string;
  readonly count: number;
}

/**
 * The duplicate judged by the same rule as any record that names it: its own
 * stage, what is still to bill on it, and the stage of each of its lines. A
 * type without a stage (a customer, a part) is only asked for the last two.
 */
export async function judgeOwn(
  client: PoolClient,
  release: MergeRelease,
  entity: MergeEntity,
  recordId: string,
): Promise<{
  readonly open: boolean;
  /** Its own id first, then its lines', archived ones included. */
  readonly ids: readonly string[];
  /** The record and its live lines, as `finishedFamilies` gives others. */
  readonly family: readonly FamilyRow[];
  readonly lines: readonly OwnLines[];
}> {
  const { storage } = release;
  const ids = [recordId];
  const lines: OwnLines[] = [];
  const family: FamilyRow[] = [];
  let holder: OpenReference | undefined;
  const judge = async (
    type: MergeEntity,
    column: string,
    parents: readonly string[],
  ) => {
    const values: unknown[] = [parents];
    const bind = (value: unknown) => '$' + String(values.push(value));
    const finish = finishOf(release, type);
    const terms = [
      ...(finish
        ? ['(' + finishedSql(finish, 'o', bind) + ') IS NOT TRUE']
        : []),
      ...owedTerms(release, type, 'o', bind),
    ];
    const { rows } = await client.query<{
      id: string;
      revision: number;
      company: string | null;
      live: boolean;
      open: boolean;
    }>(
      [
        'SELECT o.' + quoted(type.recordIdentity.column) + '::text AS id,',
        'o.' + quoted(type.optimisticRevision.column) + '::int AS revision,',
        (type.legalEntity
          ? 'o.' + quoted(type.legalEntity.column) + '::text'
          : 'NULL::text') + ' AS company,',
        'o.' + quoted(type.archive.archivedAtColumn) + ' IS NULL AS live,',
        '(' + (terms.join(' OR ') || 'false') + ') AS open',
        'FROM ' + tableOf(type) + ' o',
        'WHERE o.' + quoted(column) + '=ANY($1::uuid[])',
      ].join(' '),
      values,
    );
    for (const row of rows) {
      holder ??= {
        entityId: type.entityId,
        recordId: row.id,
        company: row.company,
      };
      if (row.live)
        family.push({
          entityId: type.entityId,
          recordId: row.id,
          revision: row.revision,
          holder,
        });
    }
    return rows;
  };
  let open = (
    await judge(entity, entity.recordIdentity.column, [recordId])
  ).some((row) => row.live && row.open);
  const seen = new Set([entity.entityId]);
  const walk = async (type: string, parents: readonly string[]) => {
    for (const child of childrenOf(storage, type)) {
      // Facts and figures no operation writes are history, not lines.
      if (
        !parents.length ||
        seen.has(child.entity.entityId) ||
        child.entity.lifecycle !== 'active' ||
        writtenByTheProduct(release, child.entity)
      )
        continue;
      seen.add(child.entity.entityId);
      const rows = await judge(child.entity, child.column, parents);
      const live = rows.filter((row) => row.live);
      open ||= live.some((row) => row.open);
      ids.push(...rows.map((row) => row.id));
      if (live.length)
        lines.push({ entityId: child.entity.entityId, count: live.length });
      await walk(
        child.entity.entityId,
        rows.map((row) => row.id),
      );
    }
  };
  await walk(entity.entityId, [recordId]);
  return { open, ids, family, lines };
}

/**
 * The open records that name one of `ids` (the duplicate, then its own
 * lines), each once, the first `limit` of each type, read as the module role
 * inside the caller's transaction.
 */
export async function openReferences(
  client: PoolClient,
  release: MergeRelease,
  entity: MergeEntity,
  ids: readonly string[],
  limit = 200,
): Promise<readonly OpenReference[]> {
  const found = new Map<string, OpenReference>();
  for (const source of release.storage.entities) {
    const statement = openReferenceSql(
      release,
      source,
      entity.entityId,
      ids,
      limit,
    );
    if (!statement) continue;
    const { rows } = await client.query<{ id: string; company: string | null }>(
      statement.text,
      statement.values,
    );
    for (const row of rows)
      if (!ids.includes(row.id))
        found.set(statement.holder + '/' + row.id, {
          entityId: statement.holder,
          recordId: row.id,
          company: row.company,
        });
  }
  return [...found.values()];
}

/** A record or one of its lines, under the document a person opens. */
export interface FamilyRow {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly holder: OpenReference;
}

/** Finished records of one type that one look reads; more are not known to
 * have nothing open. */
const FINISHED = 20_000;

/**
 * The finished records that name one of `ids`, each with its live lines: a
 * booking, a clock, a customer link or a price rule may be on either. `more`
 * is a record beyond those one look reads.
 */
export async function finishedFamilies(
  client: PoolClient,
  release: MergeRelease,
  entity: MergeEntity,
  ids: readonly string[],
): Promise<{
  readonly rows: readonly FamilyRow[];
  readonly more: readonly OpenReference[];
}> {
  const { storage } = release;
  const holders = new Map<string, Map<string, FamilyRow>>();
  const more: OpenReference[] = [];
  for (const source of storage.entities) {
    const statement = openReferenceSql(
      release,
      source,
      entity.entityId,
      ids,
      FINISHED + 1,
      true,
    );
    if (!statement) continue;
    const { rows } = await client.query<{
      id: string;
      company: string | null;
      revision: number;
    }>(statement.text, statement.values);
    const found = holders.get(statement.holder) ?? new Map<string, FamilyRow>();
    holders.set(statement.holder, found);
    for (const [index, row] of rows.entries()) {
      if (ids.includes(row.id)) continue;
      const holder = {
        entityId: statement.holder,
        recordId: row.id,
        company: row.company,
      };
      if (index === FINISHED)
        more.push({ ...holder, why: [{ kind: 'unknown' }] });
      else
        found.set(row.id, {
          entityId: statement.holder,
          recordId: row.id,
          revision: row.revision,
          holder,
        });
    }
  }
  const rows: FamilyRow[] = [];
  const walk = async (
    type: string,
    parents: ReadonlyMap<string, FamilyRow>,
    depth: number,
  ) => {
    if (!parents.size) return;
    rows.push(...parents.values());
    if (depth === 5) return;
    for (const child of childrenOf(storage, type)) {
      if (
        child.entity.lifecycle !== 'active' ||
        writtenByTheProduct(release, child.entity)
      )
        continue;
      const { rows: lines } = await client.query<{
        id: string;
        parent: string;
        revision: number;
      }>(
        [
          'SELECT ' + quoted(child.entity.recordIdentity.column),
          '::text AS id,' + quoted(child.column) + '::text AS parent,',
          quoted(child.entity.optimisticRevision.column) + '::int AS revision',
          'FROM ' + tableOf(child.entity),
          'WHERE ' + quoted(child.column) + '=ANY($1::uuid[])',
          'AND ' + quoted(child.entity.archive.archivedAtColumn) + ' IS NULL',
        ].join(' '),
        [[...parents.keys()]],
      );
      await walk(
        child.entity.entityId,
        new Map(
          lines.map((line) => [
            line.id,
            {
              entityId: child.entity.entityId,
              recordId: line.id,
              revision: line.revision,
              holder: parents.get(line.parent)!.holder,
            },
          ]),
        ),
        depth + 1,
      );
    }
  };
  for (const [type, found] of holders) await walk(type, found, 1);
  return { rows, more };
}
