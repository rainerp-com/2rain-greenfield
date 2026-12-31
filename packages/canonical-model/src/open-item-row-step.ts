// Types only: the schemas of a design are read before that file is.
import type { OpenItemTypeBinding } from './open-item.js';
import type { FileImportDesign } from './file-import.js';
import { active, rows, target, type Json } from './record-fact.js';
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
  readonly states: {
    readonly machineId: string;
    readonly draft?: string;
    readonly open?: string;
    readonly void: string;
  };
  readonly lines?: unknown;
  readonly issue?: { readonly operationId: string };
  readonly void?: { readonly operationId: string };
  readonly carryIn?: {
    readonly operationId: string;
    readonly legacyGrossFieldId?: string;
  };
}

/** What a type's steps are made of, from a design or from a pinned release. */
interface Facts extends Omit<
  Item,
  'states' | 'void' | 'issue' | 'carryIn' | 'amountFieldId'
> {
  readonly amountFieldId?: string | undefined;
  readonly documentDateFieldId: string;
  readonly stateFieldId: string;
  readonly voided: string;
  readonly undo: string | null;
  readonly issue?: string | undefined;
  readonly carryIn?:
    | {
        readonly operationId: string;
        readonly legacyGrossFieldId?: string | undefined;
      }
    | undefined;
  /** The type has a name of its own, a text field. */
  readonly nameFieldId?: string | undefined;
}
/** Stands for the due date the same change adds, whose ID it does not know. */
export const NEW_DUE_DATE = 'new.dueDate';

/** Old bills of one type: who, number, date, due date and what is left. */
export function openBillsPage(def: unknown, entityId: string) {
  const item = rows(def, 'openItems').find((one) => one.entityId === entityId);
  const asks = new Map(
    STEP_CATALOG.carryIn.onRow?.asks.map(({ id, label }) => [
      id,
      { column: askedColumn(id), label },
    ]),
  );
  const [number, outstanding] = [asks.get('number'), asks.get('outstanding')];
  if (!item?.documentDateFieldId || !number || !outstanding) return null;
  const party = String(item.counterpartyRelationId);
  const carry = item.carryIn as { readonly operationId: string } | undefined;
  return {
    title:
      item.side === 'credit'
        ? 'Unused credit at the start day'
        : 'Open bills at the start day',
    button: 'Bring in',
    columns: [
      { column: party },
      number,
      { column: String(item.documentDateFieldId), label: 'Date' },
      // What is not used yet is due on no day.
      ...(item.side === 'credit'
        ? []
        : [{ column: String(item.dueDateFieldId ?? NEW_DUE_DATE) }]),
      outstanding,
    ],
    totals: [{ column: outstanding.column }],
    // A supplier's number counts for that supplier; our own for everybody.
    same: {
      columns: [
        number.column,
        ...(item.direction === 'payable' ? [party] : []),
      ],
      then: 'refuse' as const,
    },
    step: {
      operationId:
        carry?.operationId ??
        `${entityId.replace(':entity.', ':operation.')}_action_carry_in`,
    },
  } satisfies FileImportDesign;
}

const nameOf = (entityId: string) =>
  `${entityId.replace(':entity.', ':field.')}_name`;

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
  // The stage is a field of the machine; a design seldom names it.
  const machine = rows(def, 'stateMachines').find(
    (m) => m.machineId === item.states.machineId,
  );
  const stage = machine?.stateField as
    { readonly fieldId?: string; readonly targetId?: string } | undefined;
  const named = rows(def, 'fields').some(
    (f) =>
      active(f) &&
      f.fieldId === nameOf(entityId) &&
      target(f.entity) === entityId &&
      (f.fieldType as { readonly kind?: string }).kind === 'textFieldType',
  );
  return stepsOf({
    ...item,
    documentDateFieldId: item.documentDateFieldId,
    stateFieldId:
      stage?.fieldId ??
      stage?.targetId ??
      item.states.machineId.replace(':', ':derived_state_field.'),
    voided: item.states.void,
    undo: item.void?.operationId ?? null,
    issue: waitsForAnother(machine, item) ? undefined : item.issue?.operationId,
    carryIn: item.carryIn,
    ...(named && { nameFieldId: nameOf(entityId) }),
  }).map((step) =>
    step.kind === 'carryIn'
      ? { ...step, starts: () => openBillsPage(def, entityId) }
      : step,
  );
}

/** A paper whose Issue waits for a second person's yes comes in as a draft: one
 * yes over a whole list passes nobody by. */
const waitsForAnother = (machine: Json | undefined, { states }: Item) =>
  rows(machine, 'transitions').some(
    (move) =>
      move.approval !== undefined &&
      target(move.fromState) === states.draft &&
      target(move.toState) === states.open,
  );

/** The same from the operations a release was pinned with. A release holds no
 * word of ours for a step: they are read here, when somebody opens the page. */
export function pinnedOpenItemStep(
  operations: readonly PinnedOperation[],
  entityId: string,
  operationId: string,
  isText: (fieldId: string) => boolean,
): RowStep | undefined {
  const of = (version: string) =>
    operations.find(
      ({ openItem, lifecycle }) =>
        lifecycle === 'active' &&
        openItem?.bindingVersion === version &&
        openItem.item?.entityId === entityId,
    );
  const op = operations.find((one) => one.operationId === operationId);
  const item = op?.openItem?.item;
  if (op?.lifecycle !== 'active' || !item?.posting) return undefined;
  const carry = of('openItem.carryIn/v1');
  return stepsOf({
    ...item,
    documentDateFieldId: item.posting.documentDateFieldId,
    voided: item.states.void,
    undo: of('openItem.void/v1')?.operationId ?? null,
    issue: [of('openItem.issue/v1') ?? of('openItem.issue/v2')].find(
      (one) => one?.effect?.approval === undefined,
    )?.operationId,
    carryIn: carry && {
      operationId: carry.operationId,
      legacyGrossFieldId: carry.openItem?.legacyGrossFieldId,
    },
    ...(isText(nameOf(entityId)) && { nameFieldId: nameOf(entityId) }),
  }).find((step) => step.operationId === operationId);
}
export interface PinnedOperation {
  readonly operationId: string;
  readonly lifecycle: string;
  readonly effect?: { readonly approval?: unknown } | undefined;
  readonly openItem?:
    | {
        readonly bindingVersion: string;
        readonly item?: OpenItemTypeBinding | undefined;
        readonly legacyGrossFieldId?: string | undefined;
      }
    | undefined;
}

function stepsOf(item: Facts): RowStep[] {
  const { undo, nameFieldId } = item;
  const named = nameFieldId !== undefined;
  const payable = item.direction === 'payable';
  const owed = payable ? 'what you owe suppliers' : 'what customers owe';
  const lowers =
    item.side === 'credit'
      ? ' It lowers what is owed there, and can be used later.'
      : '';
  const gone = { fieldId: item.stateFieldId, values: [item.voided] };
  const putOnIt = {
    fieldId: item.appliedFieldId,
    says: 'a payment or credit is applied to it',
  };
  const written = [
    item.numberFieldId,
    item.subtotalFieldId,
    item.totalFieldId,
    item.appliedFieldId,
    item.balanceFieldId,
    item.stateFieldId,
    ...(item.carryIn?.legacyGrossFieldId
      ? [item.carryIn.legacyGrossFieldId]
      : []),
  ];
  const needs = [
    item.counterpartyRelationId,
    item.documentDateFieldId,
    item.currencyFieldId,
  ];
  const steps: RowStep[] = [];
  const CARRY = STEP_CATALOG.carryIn.onRow!;
  if (item.carryIn)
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
          : { fills: named ? [nameFieldId] : [], keptIn: item.numberFieldId }),
      })),
      constants: { mode: 'create' },
      needs,
      writes: [
        ...written,
        ...(named ? [nameFieldId] : []),
        ...(item.amountFieldId ? [item.amountFieldId] : []),
      ],
      // A supplier's number counts for that supplier; our own for everybody.
      key: ['asked.number', ...(payable ? [item.counterpartyRelationId] : [])],
      undo,
      gone,
      putOnIt,
      says: `Each becomes an open document and one entry between ${owed} and opening balances, dated the day before the books start.${lowers} No sale, cost or tax is counted, and tax inside an old one is not worked out. A number that is there already is refused.`,
    });
  // One whose amount is typed, or (BOOKS-IN-1) one that comes with its lines: a
  // document of lines without any has nothing to issue.
  const lines = (item.lines as { readonly relationId?: string } | undefined)
    ?.relationId;
  if (item.issue && (lines ?? item.amountFieldId) && !item.carryIn)
    steps.push({
      kind: 'issueBill',
      operationId: item.issue,
      label: STEP_CATALOG.issueBill.onRow!.label,
      posts: true,
      reviewed: true,
      asks: [],
      ...(lines && { lines }),
      needs: [
        ...needs,
        ...(!lines && item.amountFieldId ? [item.amountFieldId] : []),
      ],
      writes: written,
      key: [],
      undo,
      gone,
      putOnIt,
      says: `Each is issued: it gets its number and is posted onto ${owed}, with the entry a person reads before the yes.`,
    });
  return steps;
}
