import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import {
  NEW_DUE_DATE,
  openBillsPage,
} from '../../../canonical-model/src/open-item-row-step.js';
import type { CustomField, SingleCustomizationPatch } from '../patch.js';
import { applyDeclareOpenItemCarryIn } from '../open-item-role.js';
import { relationLabels } from '../relation-labels.js';
import type { WrittenPage } from '../rows-pages.js';
import { addPage } from './declare-file-import.js';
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
  /** Its date fields one of which may be its due date; none when it has one. */
  readonly dates: readonly { readonly value: string; readonly label: string }[];
  /** The page for rows a new change writes beside it. */
  readonly page: WrittenPage | null;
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
/** An invoice or bill, or (BOOKS-IN-1) a payment or credit that stands by itself:
 * what a customer paid too much is open when the books start as well. One that is
 * made for an invoice or for returned goods says which, and an old one cannot. */
const isBill = (def: Row, item: Row) =>
  isTenantId(String(item.entityId)) &&
  (item.side === 'debit' ||
    (item.side === 'credit' &&
      item.credits === undefined &&
      item.returned === undefined)) &&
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
    lines?.relationId,
  ]);
  // A stage is set by the record's own lifecycle, also where a compiled
  // design holds the derived field without the machine naming it.
  for (const machine of rows(def, 'stateMachines')) {
    const stage = machine.stateField as Row | undefined;
    said.add(stage?.fieldId ?? stage?.targetId);
    const [namespace, local] = String(machine.machineId).split(':');
    said.add(`${namespace!}:derived_state_field.${local!}`);
  }
  return [
    ...rows(def, 'fields')
      .filter(
        (f) =>
          target(f.entity) === entityId &&
          mustBeGiven(f) &&
          f.lifecycle !== 'retired' &&
          !said.has(f.fieldId),
      )
      .map((f) => String(f.label)),
    ...rows(def, 'relations')
      .filter(
        (r) =>
          target(r.sourceEntity) === entityId &&
          mustBeGiven(r) &&
          r.lifecycle !== 'retired' &&
          !said.has(r.relationId),
      )
      .map((r) => relationLabels(def)(String(r.relationId))),
  ];
}

/** The dates that could say when it is due; none where that is said already. */
const datesOf = (def: Row, item: Row): readonly Row[] =>
  item.dueDateFieldId === undefined
    ? rows(def, 'fields').filter(
        (f) =>
          target(f.entity) === item.entityId &&
          f.lifecycle !== 'retired' &&
          (f.fieldType as Row).kind === 'dateFieldType' &&
          f.fieldId !== item.documentDateFieldId,
      )
    : [];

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
      dates: datesOf(def, item).map((f) => ({
        value: String(f.fieldId),
        label: String(f.label),
      })),
      page: openBillsPage(def, String(item.entityId)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_OPEN_BILLS_INVALID', sentence);

export function applyOpeningBills(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOpenItemCarryIn' }>,
  addField: (into: Json, entity: string, field: CustomField) => Outcome | null,
): Outcome | null {
  // Recorded before MOVE-IN-1: the same bytes as then, or the company that has
  // it could save nothing more. Nothing is added and nothing asked.
  if (patch.dueDateField === undefined) {
    const problem = applyDeclareOpenItemCarryIn(authored, patch);
    return problem ? fail(problem) : null;
  }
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
  if (problem) return fail(problem);
  // An old bill has a due date of its own, and ages from it. The forms that
  // make an invoice or a bill name none, so the owner says here which date it
  // is, or gets a new one. A field is never taken for it by its name.
  const bill = list(authored, 'openItems').find(
    (entry) => entry.entityId === patch.entity,
  );
  const chosen = patch.dueDateField === 'new' ? undefined : patch.dueDateField;
  if (!bill || bill.side !== 'debit' || bill.dueDateFieldId !== undefined)
    return chosen === undefined || chosen === bill?.dueDateFieldId
      ? keepPage(
          authored,
          patch.entity,
          patch.writes,
          bill?.dueDateFieldId as string | undefined,
        )
      : fail(`${labelOf(authored, patch.entity)} has its due date already.`);
  if (
    chosen !== undefined &&
    !datesOf(authored, bill).some((f) => f.fieldId === chosen)
  )
    return fail(
      `Choose a date of ${labelOf(authored, patch.entity)} for when it is due, other than its document date, or none for a new field “${DUE_DATE}”.`,
    );
  const before = new Set(datesOf(authored, bill).map((f) => f.fieldId));
  if (chosen === undefined) {
    const added = addField(authored, patch.entity, {
      label: DUE_DATE,
      type: 'date',
    } as CustomField);
    if (added) return added;
  }
  const dueDateFieldId =
    chosen ??
    datesOf(authored, bill).find((f) => !before.has(f.fieldId))?.fieldId;
  if (dueDateFieldId === undefined)
    return fail(
      `“${labelOf(authored, patch.entity)}” could not get its field “${DUE_DATE}”.`,
    );
  authored.openItems = list(authored, 'openItems').map((entry) =>
    entry.entityId === patch.entity ? { ...entry, dueDateFieldId } : entry,
  );
  return keepPage(authored, patch.entity, patch.writes, String(dueDateFieldId));
}

/** The page the change holds, copied: only the due date it adds gets its ID. */
function keepPage(
  authored: Json,
  entityId: string,
  page: WrittenPage | undefined,
  dueDate: string | undefined,
): null {
  if (page)
    addPage(authored, entityId, {
      ...page,
      ...(page.columns && {
        columns: page.columns.flatMap((one) =>
          one.column !== NEW_DUE_DATE
            ? [one]
            : dueDate
              ? [{ ...one, column: dueDate }]
              : [],
        ),
      }),
    });
  return null;
}
const DUE_DATE = 'Due date';

const dueBefore = (def: Row, entityId: unknown) =>
  rows(def, 'openItems').find((item) => item.entityId === entityId)
    ?.dueDateFieldId;

/** BILL-CONTROL-1: where Issue waits for a yes and old bills come in as well,
 * whoever adds either one reads that the old ones are not asked about. */
export function oldBillsNotAsked(
  def: unknown,
  of: (issue: { entityId: unknown; transitionId: unknown }) => boolean,
): string | null {
  const from = def as Row;
  const item = rows(from, 'openItems').find(
    (one) =>
      one.carryIn !== undefined &&
      of({
        entityId: one.entityId,
        transitionId: (one.issue as Row | undefined)?.transitionId,
      }),
  );
  if (!item) return null;
  const issue = (item.issue as Row | undefined)?.transitionId;
  return rows(from, 'stateMachines').some((machine) =>
    rows(machine, 'transitions').some(
      (move) => move.transitionId === issue && move.approval !== undefined,
    ),
  )
    ? `A “${labelOf(from, String(item.entityId))}” that was open when the books start is brought in without this approval, going by its own date, which lies before the start day.`
    : null;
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
        `A “${label}” can come in as one that was open when the books start: with its own old number, its date and the amount left. Each becomes an open “${label}” and one entry between ${owed} and opening balances, dated the day before the books start${item.side === 'credit' ? '; it lowers what is owed there, and can be used on an invoice or bill later' : ''}. No sale, cost or tax is counted, and tax inside an old bill is not worked out.`,
        ...(dueBefore(from, item.entityId) === undefined &&
        item.dueDateFieldId !== undefined
          ? [
              `“${label}” ages from its “${String(rows(to, 'fields').find((f) => f.fieldId === item.dueDateFieldId)?.label)}” from now on, where one is filled in, and from its document date where none is. The documents there are have none until somebody fills it in.`,
            ]
          : []),
        ...[
          oldBillsNotAsked(to, (one) => one.entityId === item.entityId),
        ].flatMap((said) => said ?? []),
        `A workflow that waits for a “${label}” to become Open does not start for these. One that waits for a new or changed “${label}” does.`,
        `Whoever may issue a “${label}” may do it. No permission is added. A number that is there already is refused; a wrong one is taken back with Void.`,
      ];
    });
}
