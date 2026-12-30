import { active, rows, target } from './record-fact.js';
import { askedColumn } from './row-step.js';
import { STEP_CATALOG } from './step-catalog.js';
/** Stands for the due date the same change adds, whose ID it does not know. */
export const NEW_DUE_DATE = 'new.dueDate';
/** Old bills of one type: who, number, date, due date and what is left. */
export function openBillsPage(def, entityId) {
    const item = rows(def, 'openItems').find((one) => one.entityId === entityId);
    const asks = new Map(STEP_CATALOG.carryIn.onRow?.asks.map(({ id, label }) => [
        id,
        { column: askedColumn(id), label },
    ]));
    const [number, outstanding] = [asks.get('number'), asks.get('outstanding')];
    if (!item?.documentDateFieldId || !number || !outstanding)
        return null;
    const party = String(item.counterpartyRelationId);
    const carry = item.carryIn;
    return {
        title: item.side === 'credit'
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
            then: 'refuse',
        },
        step: {
            operationId: carry?.operationId ??
                `${entityId.replace(':entity.', ':operation.')}_action_carry_in`,
        },
    };
}
const nameOf = (entityId) => `${entityId.replace(':entity.', ':field.')}_name`;
export function openItemRowSteps(def, entityId) {
    const item = rows(def, 'openItems').find((one) => one.entityId === entityId);
    if (!item ||
        !item.documentDateFieldId ||
        !rows(def, 'openItemPostings').some((rule) => rule.openItemEntityId === entityId))
        return [];
    // The stage is a field of the machine; a design seldom names it.
    const machine = rows(def, 'stateMachines').find((m) => m.machineId === item.states.machineId);
    const stage = machine?.stateField;
    const named = rows(def, 'fields').some((f) => active(f) &&
        f.fieldId === nameOf(entityId) &&
        target(f.entity) === entityId &&
        f.fieldType.kind === 'textFieldType');
    return stepsOf({
        ...item,
        documentDateFieldId: item.documentDateFieldId,
        stateFieldId: stage?.fieldId ??
            stage?.targetId ??
            item.states.machineId.replace(':', ':derived_state_field.'),
        voided: item.states.void,
        undo: item.void?.operationId ?? null,
        issue: waitsForAnother(machine, item) ? undefined : item.issue?.operationId,
        carryIn: item.carryIn,
        ...(named && { nameFieldId: nameOf(entityId) }),
    }).map((step) => step.kind === 'carryIn'
        ? { ...step, starts: () => openBillsPage(def, entityId) }
        : step);
}
/** A paper whose Issue waits for a second person's yes comes in as a draft: one
 * yes over a whole list passes nobody by. */
const waitsForAnother = (machine, { states }) => rows(machine, 'transitions').some((move) => move.approval !== undefined &&
    target(move.fromState) === states.draft &&
    target(move.toState) === states.open);
/** The same from the operations a release was pinned with. A release holds no
 * word of ours for a step: they are read here, when somebody opens the page. */
export function pinnedOpenItemStep(operations, entityId, operationId, isText) {
    const of = (version) => operations.find(({ openItem, lifecycle }) => lifecycle === 'active' &&
        openItem?.bindingVersion === version &&
        openItem.item?.entityId === entityId);
    const op = operations.find((one) => one.operationId === operationId);
    const item = op?.openItem?.item;
    if (op?.lifecycle !== 'active' || !item?.posting)
        return undefined;
    const carry = of('openItem.carryIn/v1');
    return stepsOf({
        ...item,
        documentDateFieldId: item.posting.documentDateFieldId,
        voided: item.states.void,
        undo: of('openItem.void/v1')?.operationId ?? null,
        issue: [of('openItem.issue/v1') ?? of('openItem.issue/v2')].find((one) => one?.effect?.approval === undefined)?.operationId,
        carryIn: carry && {
            operationId: carry.operationId,
            legacyGrossFieldId: carry.openItem?.legacyGrossFieldId,
        },
        ...(isText(nameOf(entityId)) && { nameFieldId: nameOf(entityId) }),
    }).find((step) => step.operationId === operationId);
}
function stepsOf(item) {
    const { undo, nameFieldId } = item;
    const named = nameFieldId !== undefined;
    const payable = item.direction === 'payable';
    const owed = payable ? 'what you owe suppliers' : 'what customers owe';
    const lowers = item.side === 'credit'
        ? ' It lowers what is owed there, and can be used later.'
        : '';
    const gone = { fieldId: item.stateFieldId, values: [item.voided] };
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
    const steps = [];
    const CARRY = STEP_CATALOG.carryIn.onRow;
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
                kind: ask.type === 'amount'
                    ? 'moneyFieldType'
                    : 'textFieldType',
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
            says: `Each becomes an open document and one entry between ${owed} and opening balances, dated the day before the books start.${lowers} No sale, cost or tax is counted, and tax inside an old one is not worked out. A number that is there already is refused.`,
        });
    // One whose amount is typed, or (BOOKS-IN-1) one that comes with its lines: a
    // document of lines without any has nothing to issue.
    const lines = item.lines
        ?.relationId;
    if (item.issue && (lines ?? item.amountFieldId) && !item.carryIn)
        steps.push({
            kind: 'issueBill',
            operationId: item.issue,
            label: STEP_CATALOG.issueBill.onRow.label,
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
            says: `Each is issued: it gets its number and is posted onto ${owed}, with the entry a person reads before the yes.`,
        });
    return steps;
}
