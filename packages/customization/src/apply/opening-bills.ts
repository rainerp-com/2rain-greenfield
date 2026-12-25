import type { SingleCustomizationPatch } from '../patch.js';
import { applyDeclareOpenItemCarryIn } from '../open-item-role.js';
import { relationLabels } from '../relation-labels.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * MOVE-IN-1: "Open bills at the start day" on an invoice or bill an owner
 * built. The declaration is OO-2a's `carryIn` on its open-item role; this file
 * says on which record types it is offered, why not, and what an approver reads.
 */
export interface OpeningBillsOffer {
  readonly entityId: string;
  readonly label: string;
}
type Row = Readonly<Record<string, unknown>>;
const rows = (def: Row, key: string) => (def[key] ?? []) as readonly Row[];
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');
const labelOf = (def: Row, entityId: string) =>
  String(
    rows(def, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
const isBill = (def: Row, item: Row) =>
  isTenantId(String(item.entityId)) &&
  item.side === 'debit' &&
  item.issue !== undefined &&
  rows(def, 'openItemPostings').some(
    (rule) => rule.openItemEntityId === item.entityId,
  ) &&
  // Issued only together with what pays it: it would stand alone.
  !rows(def, 'openItemApplications').some(
    (a) =>
      (a.targetIssue as Row | undefined)?.operationId ===
      (item.issue as Row).operationId,
  );

/** What must be filled in on it and an old bill does not say. */
function unanswered(def: Row, item: Row): string[] {
  const entityId = String(item.entityId);
  const lines = item.lines as Row | undefined;
  const said = new Set<unknown>([
    `${entityId.replace(':entity.', ':field.')}_name`,
    item.counterpartyRelationId,
    item.currencyFieldId,
    item.numberFieldId,
    item.subtotalFieldId,
    item.totalFieldId,
    item.appliedFieldId,
    item.balanceFieldId,
    item.amountFieldId,
    item.documentDateFieldId,
    item.dueDateFieldId,
    (item.states as Row | undefined)?.fieldId,
    lines?.relationId,
  ]);
  const states = rows(def, 'stateMachines').map((m) =>
    target(m.stateField ?? m.stateFieldId),
  );
  return [
    ...rows(def, 'fields')
      .filter(
        (f) =>
          target(f.entity) === entityId &&
          f.presence === 'required' &&
          f.lifecycle !== 'retired' &&
          !said.has(f.fieldId) &&
          !states.includes(String(f.fieldId)),
      )
      .map((f) => String(f.label)),
    ...rows(def, 'relations')
      .filter(
        (r) =>
          target(r.sourceEntity) === entityId &&
          r.required === true &&
          r.lifecycle !== 'retired' &&
          !said.has(r.relationId),
      )
      .map((r) => relationLabels(def)(String(r.relationId))),
  ];
}

export const openingBillsOffers = (def: Row): OpeningBillsOffer[] =>
  rows(def, 'openItems')
    .filter(
      (item) =>
        isBill(def, item) &&
        item.carryIn === undefined &&
        !unanswered(def, item).length,
    )
    .map((item) => ({
      entityId: String(item.entityId),
      label: labelOf(def, String(item.entityId)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_OPEN_BILLS_INVALID', sentence);

export function applyOpeningBills(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOpenItemCarryIn' }>,
): Outcome | null {
  const item = list(authored, 'openItems').find(
    (entry) => entry.entityId === patch.entity,
  );
  const missing =
    item && item.carryIn === undefined ? unanswered(authored, item) : [];
  if (missing.length)
    return fail(
      `Open bills cannot be brought in as ${labelOf(authored, patch.entity)}: ${missing.map((label) => `“${label}”`).join(', ')} must be filled in and an old bill does not say it. Make it optional first.`,
    );
  const problem = applyDeclareOpenItemCarryIn(authored, patch);
  return problem ? fail(problem) : null;
}

/** What the approver reads when it is added. It cannot be taken off again. */
export function openingBillsSentences(from: Row, to: Row): string[] {
  const has = (def: Row, entityId: unknown) =>
    rows(def, 'openItems').some(
      (item) => item.entityId === entityId && item.carryIn !== undefined,
    );
  return rows(to, 'openItems')
    .filter((item) => item.carryIn !== undefined && !has(from, item.entityId))
    .flatMap((item) => {
      const label = labelOf(to, String(item.entityId));
      const owed =
        item.direction === 'payable'
          ? 'the payable account'
          : 'the receivable account';
      return [
        `“${label}” gets “Open bills at the start day”: a person types or pastes what was still open in the old system, with its own number, date, due date and the amount left, reads every row and the sum, and confirms. Each becomes an open “${label}” and one entry between ${owed} and opening balances, dated the day before the books start. No sale, cost or tax is counted, and tax inside an old bill is not worked out.`,
        `Whoever may issue a “${label}” may do it. No permission is added. A number that is there already is refused; a wrong one is taken back with Void.`,
      ];
    });
}
