import type { PoolClient } from 'pg';

import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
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
}

export interface MergeRelease {
  readonly definition: unknown;
  readonly storage: StorageTargetPayloadV1;
}

const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';
const table = (entity: MergeEntity) =>
  'north_star_module.' + quoted(entity.physicalTableName);
const local = (entityId: string) => entityId.split(':entity.')[1] ?? '';

/** Provider-written figures and facts: history by construction. */
const FIGURES = new Set([
  'inventory_movement',
  'posted_stock_balance',
  'purchase_order_received',
  'reservation_balance',
  'sales_order_shipped',
]);

/** The built-in documents' finished states, by the end of their stored id. */
const FINISHED: Readonly<Record<string, readonly string[]>> = {
  customer_credit: ['posted'],
  customer_invoice: ['paid', 'void'],
  customer_payment: ['posted'],
  goods_receipt: ['posted'],
  inventory_transaction: ['posted', 'reversed'],
  purchase_order: ['closed', 'cancelled'],
  reservation: ['consumed', 'released'],
  sales_order: ['closed', 'cancelled'],
  shipment: ['posted'],
  stock_count: ['posted', 'cancelled'],
  vendor_bill: ['paid', 'void'],
  vendor_credit: ['posted'],
  vendor_payment: ['posted'],
};

interface Finish {
  readonly column: string;
  readonly states: readonly string[];
  /** Amounts-owed documents: finished only when nothing is open. */
  readonly balance?: { readonly column: string; readonly voided: string };
}

function columnOf(
  storage: StorageTargetPayloadV1,
  entity: MergeEntity,
  id: string,
): string | undefined {
  return (
    entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
    storage.relations.find(
      (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
    )?.relationColumn.physicalName
  );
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
  const builtIn = FINISHED[local(entity.entityId)];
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
      // An amounts-owed type whose balance cannot be read is never finished.
      states:
        item && !balance
          ? []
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

/** Every column of `entity` that can hold the id of a record of `target`. */
function namingColumns(
  storage: StorageTargetPayloadV1,
  entity: MergeEntity,
  target: string,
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
          l.targetEntityId === target && l.ownership !== 'parentScopedChild',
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

function parentOf(storage: StorageTargetPayloadV1, entity: MergeEntity) {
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
  recordId: string,
  limit: number,
): {
  readonly holder: string;
  readonly text: string;
  readonly values: unknown[];
} | null {
  const { storage } = release;
  if (source.lifecycle !== 'active' || FIGURES.has(local(source.entityId)))
    return null;
  const columns = namingColumns(storage, source, target);
  if (!columns.length) return null;
  const values: unknown[] = [recordId];
  const bind = (value: unknown) => '$' + String(values.push(value));
  // Climb to the record a person opens, stopping at the first type that says
  // for itself whether it is finished.
  const joins: string[] = [];
  let holder = source;
  let alias = 'r0';
  let finish = finishOf(release, holder);
  for (let depth = 1; depth < 5; depth++) {
    const up = finish ? null : parentOf(storage, holder);
    if (!up || up.parent.entityId === target) break;
    const next = 'r' + String(depth);
    joins.push(
      [
        'JOIN',
        table(up.parent),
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
  }
  const at = (column: string) => alias + '.' + quoted(column);
  let open = 'true';
  if (finish) {
    const terms = [
      at(finish.column) + '::text = ANY(' + bind(finish.states) + '::text[])',
    ];
    if (finish.balance)
      terms.push(
        '(' +
          at(finish.balance.column) +
          ' = 0 OR ' +
          at(finish.column) +
          '::text = ' +
          bind(finish.balance.voided) +
          '::text)',
      );
    open = '(' + terms.join(' AND ') + ') IS NOT TRUE';
  }
  const names = columns
    .map((c) => 'r0.' + quoted(c.name) + ' = $1::' + (c.uuid ? 'uuid' : 'text'))
    .join(' OR ');
  const text = [
    'SELECT DISTINCT',
    at(holder.recordIdentity.column) + '::text AS id,',
    holder.legalEntity
      ? at(holder.legalEntity.column) + '::text AS company'
      : 'NULL::text AS company',
    'FROM',
    table(source),
    'r0',
    ...joins,
    'WHERE r0.' + quoted(source.archive.archivedAtColumn) + ' IS NULL',
    'AND (' + names + ') AND ' + open,
    'ORDER BY 1 LIMIT ' + bind(limit),
  ].join(' ');
  return { holder: holder.entityId, text, values };
}

/**
 * The open records that name `recordId`, each once, the first `limit` of each
 * type, read as the module role inside the caller's transaction.
 */
export async function openReferences(
  client: PoolClient,
  release: MergeRelease,
  entity: MergeEntity,
  recordId: string,
  limit = 200,
): Promise<readonly OpenReference[]> {
  const found = new Map<string, OpenReference>();
  for (const source of release.storage.entities) {
    const statement = openReferenceSql(
      release,
      source,
      entity.entityId,
      recordId,
      limit,
    );
    if (!statement) continue;
    const { rows } = await client.query<{ id: string; company: string | null }>(
      statement.text,
      statement.values,
    );
    for (const row of rows)
      if (row.id !== recordId)
        found.set(statement.holder + '/' + row.id, {
          entityId: statement.holder,
          recordId: row.id,
          company: row.company,
        });
  }
  return [...found.values()];
}
