/**
 * BILL-FIRST-1: a date of a record that a list just made, copied from a date of
 * the record the action is on. Into a date as it is. Into the moment goods come
 * in: as early on that day as the goods can stand. What an item cost when it
 * moved is fixed, so goods of it that come in are dated after its last movement:
 * at the start of the day where it did not move since, right after the last
 * movement of that very day, or, where it moved on a later day, on that later
 * day, which the person reads before the yes. It is worked out under the stock
 * keys, in the review and again at the yes; another moment than was read stops
 * the list.
 */
import { dateTimeWriteAt } from '../../canonical-model/src/date-time-field.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { PressStepAnswer } from '../../runtime/src/semantic-operation-gateway.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  catalogOf,
  cellsOf,
  civil,
  digestOf,
  labelOf,
  movementsOf,
  namedRecord,
  revisionOf,
  stop,
  type PressStepRead,
} from './press-steps.js';

interface Arrival {
  readonly documentPosting?: {
    readonly effect?: string;
    readonly costing?: string;
    readonly header: { readonly entity: string };
    readonly lines?: { readonly relation: string };
    readonly roles?: Readonly<Record<string, string>>;
  };
}

/** The last movement of the items on this document, and of which one. */
async function lastMoved(
  read: PressStepRead,
  recordId: string,
  block: NonNullable<Arrival['documentPosting']>,
  company: string,
) {
  const { client, storage, scope, under } = read;
  const parent = storage.relations.find(
    ({ relationId }) => relationId === block.lines?.relation,
  );
  const item = storage.relations.find(
    ({ relationId }) => relationId === block.roles?.item,
  );
  const lines = storage.entities.find(
    ({ entityId }) => entityId === parent?.sourceEntityId,
  );
  if (!parent || !item || !lines) throw new Error('A document has no lines');
  const { table, column, effectiveAt } = movementsOf(storage);
  const { rows } = await under(() =>
    client.query<{ item: string; at: Date }>(
      `SELECT ${column('itemId')}::text AS item, max(${effectiveAt}) AS at FROM ${table} m
        WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3)
          AND ${column('itemId')} IN (SELECT l.${identifier(item.relationColumn.physicalName)} FROM ${fulfillmentTable(lines)} l
            WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.archived_at IS NULL
              AND l.${identifier(parent.relationColumn.physicalName)}=$4)
        GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 1`,
      [scope.tenantId, scope.environmentId, company, recordId],
    ),
  );
  return rows[0]
    ? { entityId: item.targetEntityId, recordId: rows[0].item, at: rows[0].at }
    : null;
}

export async function copyDay(
  read: PressStepRead,
  step: CompiledLinkedStep,
  at: {
    readonly recordId: string;
    readonly company: string;
    /** The record the action is on, with its type. */
    readonly pressed: { readonly entityId: string; readonly recordId: string };
  },
): Promise<PressStepAnswer> {
  const { client, storage, view } = read;
  const { fieldId, value } = step.setField!;
  if (value.kind !== 'field') throw new Error('A step copies no day');
  const day = (await cellsOf(read, at.pressed, [value.fieldId]))[value.fieldId];
  const field = labelOf(view, 'fields', fieldId);
  if (!day)
    return stop(
      `“${labelOf(view, 'fields', value.fieldId)}” is empty, so “${field}” cannot be set. Fill it in first.`,
    );
  const revision = await revisionOf(read, {
    entityId: step.targetEntityId,
    recordId: at.recordId,
  });
  if (revision === null)
    return stop('The new record cannot be found any more.');
  const answer = (
    written: string,
    notes: readonly string[],
    /** The zone of a moment; a date is written as it is. */
    timed?: string,
  ): PressStepAnswer => ({
    input: {
      recordId: at.recordId,
      expectedRevision: revision,
      patch: {
        [fieldId]: timed
          ? ({ ...dateTimeWriteAt(written, timed) } as ImmutableJsonValue)
          : written,
      },
    },
    digest: digestOf({ fieldId, written, notes }),
    notes,
    done: [],
    moment: written,
  });
  const kind = storage.entities
    .find(({ entityId }) => entityId === step.targetEntityId)
    ?.columns.find(({ canonicalFieldId }) => canonicalFieldId === fieldId)
    ?.fieldContract.fieldKind;
  if (kind !== 'dateTimeFieldType') return answer(day, [`It is ${day}.`]);
  const { zone, boundary } = await companyAccountHorizon(client, at.company);
  const { rows } = await client.query<{ start: Date }>(
    `SELECT ($1::date+$2::time) AT TIME ZONE $3 AS start`,
    [day, boundary, zone],
  );
  const start = rows[0]!.start;
  const block = catalogOf(view)
    .map((operation) => (operation as Arrival).documentPosting)
    .find(
      (one) =>
        one?.effect === 'receive' &&
        one.costing === 'actual' &&
        one.header.entity === step.targetEntityId &&
        one.roles?.effectiveAt === fieldId,
    );
  const last = block && (await lastMoved(read, at.recordId, block, at.company));
  if (!last || last.at < start)
    return answer(start.toISOString(), [`It is ${day}.`], zone);
  const after = new Date(last.at.getTime() + 1).toISOString();
  // The start of a business day may lie after midnight; its day is told as the
  // stock and the books count it.
  const on = await dayOf(read, at.company, after);
  return answer(
    after,
    [
      on === day
        ? `It is ${day}, right after ${namedRecord(last)} last moved that day.`
        : `${namedRecord(last)} moved on ${civil(last.at.toISOString(), zone)}, so these goods come in on ${on}, right after that, and not on ${day}.`,
    ],
    zone,
  );
}

const dayOf = async (
  { client }: PressStepRead,
  company: string,
  instant: string,
): Promise<string> =>
  (
    await client.query<{ day: string }>(
      `SELECT (($1::timestamptz AT TIME ZONE time_zone)-business_day_boundary)::date::text AS day
         FROM platform.business_calendar_read($2)`,
      [instant, company],
    )
  ).rows[0]!.day;
