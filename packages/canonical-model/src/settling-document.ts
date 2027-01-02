import { mustBeGiven } from './older-may-lack.js';
import { active, rows, target } from './record-fact.js';
import type { DesignIndex, StepOffer } from './step-catalog.js';

/** TICK-ACT-1 (was BOOKS-MONTH-1): which documents can be made whole by a press,
 * issued and used on others: the engine of the entry `settle`. */
export const LEDGER_CASH_ROLE = 'northstar.ledger:role.cash' as const;
type Row = Record<string, unknown>;

/** The payment types an owner built that a press can fill in whole: money that
 * leaves a cash account, applied to supplier bills. A type with something else
 * that must be filled in is not one of them: nobody would fill it. */
export function settlingTypes(def: unknown): string[] {
  const applications = rows(def, 'openItemApplications');
  const items = rows(def, 'openItems');
  const link = (relationId: unknown) =>
    target(
      rows(def, 'relations').find((r) => r.relationId === relationId)
        ?.targetEntity,
    );
  return items.flatMap((item) => {
    const entityId = String(item.entityId);
    const rule = rows(def, 'openItemPostings').find(
      (r) => r.openItemEntityId === entityId,
    );
    const pays = applications.some(
      (a) =>
        link(a.sourceRelationId) === entityId &&
        items.some(
          (bill) =>
            bill.entityId === link(a.targetRelationId) &&
            bill.direction === 'payable' &&
            bill.side === 'debit',
        ),
    );
    const filled = new Set<unknown>([
      `${entityId.replace(':entity.', ':field.')}_name`,
      item.currencyFieldId,
      item.documentDateFieldId,
      item.amountFieldId,
      item.counterpartyRelationId,
    ]);
    const own = (key: 'fields' | 'relations', id: string, of: string) =>
      rows(def, key).filter(
        (row) => active(row) && target(row[of]) === entityId && row[id],
      );
    const asks =
      own('fields', 'fieldId', 'entity').some(
        (f) =>
          mustBeGiven(f) &&
          !filled.has(f.fieldId) &&
          !String(f.fieldId).includes(':derived_state_field.'),
      ) ||
      own('relations', 'relationId', 'sourceEntity').some(
        (r) => mustBeGiven(r) && !filled.has(r.relationId),
      );
    return item.direction === 'payable' &&
      item.side === 'credit' &&
      item.amountFieldId &&
      item.documentDateFieldId &&
      (rule?.counterRole as Row | undefined)?.defaultRoleId ===
        LEDGER_CASH_ROLE &&
      own('fields', 'fieldId', 'entity').some(
        (f) => f.fieldId === `${entityId.replace(':entity.', ':field.')}_name`,
      ) &&
      pays &&
      !asks
      ? [entityId]
      : [];
  });
}

/** Each operation that uses such a document on others, with the record type it is
 * used on and the type of the document itself: open items owed by the company,
 * settled by money that leaves it. */
export function settlingApplications(
  def: unknown,
): ReadonlyMap<string, { readonly on: string; readonly by: string }> {
  const applications = rows(def, 'openItemApplications');
  if (!applications.length) return new Map();
  const settling = new Set(settlingTypes(def));
  const owed = new Set(
    rows(def, 'openItems')
      .filter((item) => item.direction === 'payable' && item.side === 'debit')
      .map((item) => String(item.entityId)),
  );
  const ends = new Map(
    rows(def, 'relations').map((r) => [
      String(r.relationId),
      target(r.targetEntity),
    ]),
  );
  return new Map(
    applications.flatMap((one) => {
      const from = ends.get(String(one.sourceRelationId)) ?? '';
      const to = ends.get(String(one.targetRelationId)) ?? '';
      return settling.has(from) && owed.has(to)
        ? [[String(one.applyOperationId), { on: to, by: from }] as const]
        : [];
    }),
  );
}

/** STANDING-YES-1: where one press can pay a document whole, on its own page, and
 * what it runs: the payment that is made, its Issue, and its use there. */
export function payWholeOffers({
  design: definition,
  operationsOf,
}: DesignIndex): readonly StepOffer[] {
  const offers = new Map<string, StepOffer>();
  // Two ways to pay one type: the first by its name, here as in the database and its engine.
  const ways = [...settlingApplications(definition)].sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  for (const [apply, { by, on }] of ways) {
    const issue = rows(definition, 'openItems').find(
      ({ entityId }) => entityId === by,
    )?.issue as Row | undefined;
    const create = operationsOf(by, 'createRecordEffect')[0]?.operationId;
    if (create !== undefined && issue && !offers.has(on))
      offers.set(on, {
        entityId: on,
        operationIds: [create, issue.operationId, apply].map(String),
      });
  }
  return [...offers.values()];
}
