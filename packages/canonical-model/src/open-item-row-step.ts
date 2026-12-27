import { active, rows, target } from './record-fact.js';
import { askedColumn, type RowStep } from './row-step.js';
import { STEP_CATALOG } from './step-catalog.js';

/**
 * IMPORT-BOOKS-1: what the open-item engine offers for a new document of its
 * own: that it comes in as one that was open when the books start (MOVE-IN-1),
 * or that it is issued. Any block may run either; this file names none.
 */
interface Item {
  readonly entityId: string;
  readonly side: string;
  readonly direction: string;
  readonly counterpartyRelationId: string;
  readonly currencyFieldId: string;
  readonly numberFieldId: string;
  readonly subtotalFieldId: string;
  readonly totalFieldId: string;
  readonly appliedFieldId: string;
  readonly balanceFieldId: string;
  readonly amountFieldId?: string;
  readonly documentDateFieldId?: string;
  readonly states: { readonly machineId: string; readonly void: string };
  readonly lines?: unknown;
  readonly issue?: { readonly operationId: string };
  readonly void?: { readonly operationId: string };
  readonly carryIn?: {
    readonly operationId: string;
    readonly legacyGrossFieldId?: string;
  };
}

export function openItemRowSteps(def: unknown, entityId: string): RowStep[] {
  const item = rows(def, 'openItems').find(
    (one) => one.entityId === entityId,
  ) as unknown as Item | undefined;
  if (
    !item ||
    !item.documentDateFieldId ||
    !rows(def, 'openItemPostings').some(
      (rule) => rule.openItemEntityId === entityId,
    )
  )
    return [];
  const payable = item.direction === 'payable';
  const owed = payable ? 'what you owe suppliers' : 'what customers owe';
  const undo = item.void?.operationId ?? null;
  // The stage is a field of the machine; a design seldom names it.
  const machine = rows(def, 'stateMachines').find(
    (m) => m.machineId === item.states.machineId,
  );
  const stage = machine?.stateField as
    { readonly fieldId?: string; readonly targetId?: string } | undefined;
  const stateFieldId =
    stage?.fieldId ??
    stage?.targetId ??
    item.states.machineId.replace(':', ':derived_state_field.');
  const gone = { fieldId: stateFieldId, values: [item.states.void] };
  const written = [
    item.numberFieldId,
    item.subtotalFieldId,
    item.totalFieldId,
    item.appliedFieldId,
    item.balanceFieldId,
    stateFieldId,
    ...(item.carryIn?.legacyGrossFieldId
      ? [item.carryIn.legacyGrossFieldId]
      : []),
  ];
  const needs = [
    item.counterpartyRelationId,
    item.documentDateFieldId,
    item.currencyFieldId,
  ];
  const nameId = `${entityId.replace(':entity.', ':field.')}_name`;
  const named = rows(def, 'fields').some(
    (f) =>
      active(f) &&
      f.fieldId === nameId &&
      target(f.entity) === entityId &&
      (f.fieldType as { readonly kind?: string }).kind === 'textFieldType',
  );
  const steps: RowStep[] = [];
  const CARRY = STEP_CATALOG.carryIn.onRow!;
  if (item.carryIn && item.side === 'debit')
    steps.push({
      kind: 'carryIn',
      operationId: item.carryIn.operationId,
      label: CARRY.label,
      posts: true,
      asks: CARRY.asks.map((ask) => ({
        name: ask.id,
        column: askedColumn(ask.id),
        label: ask.label,
        kind:
          ask.type === 'amount'
            ? ('moneyFieldType' as const)
            : ('textFieldType' as const),
        ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
        // The old number is its name too, and what is left its whole amount.
        ...(ask.type === 'amount'
          ? {
              currencyFieldId: item.currencyFieldId,
              fills: item.amountFieldId ? [item.amountFieldId] : [],
              keptIn: item.totalFieldId,
            }
          : { fills: named ? [nameId] : [], keptIn: item.numberFieldId }),
      })),
      constants: { mode: 'create' },
      needs,
      writes: [
        ...written,
        ...(named ? [nameId] : []),
        ...(item.amountFieldId ? [item.amountFieldId] : []),
      ],
      // A supplier's number counts for that supplier; our own for everybody.
      key: ['asked.number', ...(payable ? [item.counterpartyRelationId] : [])],
      undo,
      gone,
      says: `Each becomes an open document and one entry between ${owed} and opening balances, dated the day before the books start. No sale, cost or tax is counted, and tax inside an old one is not worked out. A number that is there already is refused.`,
    });
  // One whose amount is typed. A document of lines has none yet, so there is
  // nothing to issue.
  if (item.issue && item.amountFieldId && !item.lines && !item.carryIn)
    steps.push({
      kind: 'issueBill',
      operationId: item.issue.operationId,
      label: STEP_CATALOG.issueBill.onRow!.label,
      posts: true,
      reviewed: true,
      asks: [],
      needs: [...needs, item.amountFieldId],
      writes: written,
      key: [],
      undo,
      gone,
      says: `Each is issued: it gets its number and is posted onto ${owed}, with the entry a person reads before the yes.`,
    });
  return steps;
}
