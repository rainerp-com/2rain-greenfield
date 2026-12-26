/**
 * EXCHANGE-ASKS-1: what holds together in what a company asks of an exchange.
 * Customize and the compiler call the same check.
 */
import type { ExchangeAsks, ExchangeRecord } from './exchange-asks-schema.js';
import { ExchangeAsks as ExchangeAsksSchema } from './exchange-asks-schema.js';
import type { OpenedRecordDefinition } from './opened-record-schema.js';
import { opensOf, openedRecordProblem } from './opened-record.js';
import {
  calledOffStages,
  followerActions,
  followerDates,
} from './record-follower.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export * from './exchange-asks-schema.js';

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
const bookingOf = (operation: unknown) =>
  (operation as { readonly booking?: Json } | undefined)?.booking;

export const exchangeAsksOf = (operation: unknown): ExchangeAsks | null =>
  (bookingOf(operation)?.asks as ExchangeAsks | undefined) ?? null;

/** Presence is decided from the declaration, a retired one too: an older
 * reader parses it as strictly. */
export const declaresExchangeAsks = (revision: unknown): boolean =>
  rows(revision, 'operations').some((op) => exchangeAsksOf(op) !== null);

/** The record of an exchange as the step's opened record reads it; what is
 * filled from the exchange itself (`filledByExchange`) is not in it. */
export const exchangeOpens = (
  record: ExchangeRecord,
): OpenedRecordDefinition => ({
  entityId: record.entityId,
  links: [
    { relationId: record.ownerRelationId, to: 'record' },
    { relationId: record.backRelationId, to: 'booked' },
  ],
  ...(record.header ? { header: record.header } : {}),
});
export const filledByExchange = (record: ExchangeRecord): readonly string[] =>
  [record.outRelationId, record.dayFieldId, record.reasonFieldId].filter(
    (id) => id !== undefined,
  );

/** The links by which a booked type can be told apart: its kind. */
export const sameLinksOf = (
  revision: unknown,
  resourceEntity: string,
): readonly string[] =>
  rows(revision, 'relations')
    .filter(
      (r) =>
        active(r) &&
        r.ownership === 'reference' &&
        r.cardinality === 'manyToOne' &&
        target(r.sourceEntity) === resourceEntity,
    )
    .map((r) => String(r.relationId));

/** The texts of a type that a person may type in. */
export const typedTextsOf = (revision: unknown, entityId: string) => {
  const workedOut = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups']
      .flatMap((key) => rows(revision, key))
      .map((one) => String(one.fieldId)),
  );
  return rows(revision, 'fields')
    .filter(
      (field) =>
        active(field) &&
        target(field.entity) === entityId &&
        (field.fieldType as Json | undefined)?.kind === 'textFieldType' &&
        field.numbering === undefined &&
        !workedOut.has(String(field.fieldId)),
    )
    .map((field) => ({
      id: String(field.fieldId),
      label: String(field.label),
    }));
};
/** Its days, without an hour. */
export const typedDaysOf = (revision: unknown, entityId: string) =>
  followerDates(revision, entityId, true).filter(
    ({ id }) =>
      (
        rows(revision, 'fields').find((field) => field.fieldId === id)
          ?.fieldType as Json | undefined
      )?.kind === 'dateFieldType',
  );
/** The actions that only call a record of this type off. */
export const undoActionsOf = (revision: unknown, entityId: string) => {
  const off = calledOffStages(revision, entityId);
  return followerActions(revision, entityId).actions.filter(
    (action) => action.plain && off.has(action.to) && !off.has(action.from),
  );
};

/** Why an exchange cannot ask this, in a sentence, or null. */
export function exchangeAsksProblem(
  revision: VersionedNormalizedApplicationPackage,
  operation: Json,
): string | null {
  const declared = exchangeAsksOf(operation);
  if (!declared) return null;
  const parsed = ExchangeAsksSchema.safeParse(declared);
  const booking = bookingOf(operation);
  if (
    !parsed.success ||
    booking?.operation !== 'swap' ||
    booking.kind !== 'unit' ||
    !Object.keys(parsed.data).length
  )
    return 'Only the exchange of a booked record asks for its kind or a reason, or is written down.';
  const { sameRelationId, record } = parsed.data;
  const resource = String(booking.resourceEntity);
  if (
    sameRelationId &&
    !sameLinksOf(revision, resource).includes(sameRelationId)
  )
    return 'Choose a link of what is booked: both must have the same record there.';
  if (!record) return null;
  const label = String(
    rows(revision, 'entities').find((e) => e.entityId === record.entityId)
      ?.label ?? record.entityId,
  );
  if (opensOf(operation)?.entityId === record.entityId)
    return `The exchange opens one ${label} record already. Choose another type for its own record.`;
  const filled = filledByExchange(record);
  const links = [record.ownerRelationId, record.backRelationId, ...filled];
  if (new Set(links).size !== links.length)
    return `${label} has two values for one field.`;
  const problem = openedRecordProblem(
    revision,
    { ...operation, opens: exchangeOpens(record) },
    new Set(filled),
  );
  if (problem) return problem;
  if (record.outRelationId) {
    const out = rows(revision, 'relations').find(
      (r) => r.relationId === record.outRelationId,
    );
    if (
      !active(out) ||
      out.cardinality !== 'manyToOne' ||
      out.ownership !== 'reference' ||
      target(out.sourceEntity) !== record.entityId ||
      target(out.targetEntity) !== resource
    )
      return `Choose a link of ${label} to what is booked, for the one that goes out.`;
  }
  if (
    record.dayFieldId &&
    !typedDaysOf(revision, record.entityId).some(
      ({ id }) => id === record.dayFieldId,
    )
  )
    return `Choose a date of ${label} without a time, one that a person may change.`;
  if (
    record.reasonFieldId &&
    !typedTextsOf(revision, record.entityId).some(
      ({ id }) => id === record.reasonFieldId,
    )
  )
    return `Choose a text of ${label} that a person may change.`;
  if (
    record.undoOperationId &&
    !undoActionsOf(revision, record.entityId).some(
      ({ operationId }) => operationId === record.undoOperationId,
    )
  )
    return `Choose an action of ${label} that only calls it off: it leads to a stage that is marked as cancelled, and asks for nothing.`;
  return null;
}

/** The first exchange that asks what it cannot. */
export function exchangesAskProblem(
  revision: VersionedNormalizedApplicationPackage,
): { readonly subject: string; readonly rule: string } | null {
  for (const operation of rows(revision, 'operations').filter(active)) {
    const rule = exchangeAsksProblem(revision, operation);
    if (rule) return { subject: String(operation.operationId), rule };
  }
  return null;
}
