import { taxedBy, taxFieldOf } from './document-tax-schema.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { opensOf } from './opened-record.js';
const rows = (from, key) => {
    const found = from?.[key];
    return Array.isArray(found) ? found : [];
};
const part = (from, key) => (from?.[key] ?? {});
const text = (value) => typeof value === 'string' ? value : undefined;
const active = (row) => row.lifecycle !== 'retired';
const named = (what, label) => typeof label === 'string' ? `${what} “${label}”` : what;
const target = (value) => text(value?.targetId);
/** The parts of a running release this list reads, as one design. */
export const releaseDesign = (projections) => ({
    ...projections.surface.payload,
    queries: rows(projections.query.payload, 'queries'),
    operations: rows(projections.operation.payload, 'operations'),
});
/** What one writer writes. A field or value the design leaves out is none. */
const writer = (found, by, more = {}) => {
    const rest = {
        by,
        ...(typeof more.on === 'string' ? { on: more.on } : {}),
        ...(more.charged ? { charged: true } : {}),
        ...(more.amounts ? { amounts: true } : {}),
    };
    const copy = (to, ...from) => {
        for (const one of from)
            if (typeof to === 'string' && typeof one === 'string')
                found.push({ to, from: one, ...rest });
    };
    return {
        copy,
        pairs: (map) => map.forEach(({ from, to }) => copy(to, from)),
        value: (to, value) => {
            if (typeof to === 'string' && value !== undefined)
                found.push({ to, value, ...rest });
        },
    };
};
/** Every field a price, a rate or a rule of a bill names. A formula's own
 * numbers and the keys of a table are no fields; an ID that is none is never
 * asked for. */
function fieldsIn(value) {
    if (Array.isArray(value))
        return value.flatMap(fieldsIn);
    if (typeof value !== 'object' || value === null)
        return [];
    return Object.entries(value).flatMap(([key, one]) => typeof one === 'string' && /fieldId$/iu.test(key) ? [one] : fieldsIn(one));
}
/** The words of a bill's line: its own text, or what it links to is called. */
const wordsOf = ({ copy }, words) => copy(words?.toFieldId, words?.ownFieldId, words?.link?.relationId, words?.link?.nameFieldId, words?.link?.codeFieldId);
/** What the engine puts into a link or a text by itself. */
const RECORD = { kind: 'record' };
const WORDS = { kind: 'words' };
const NEXT_NUMBER = { kind: 'nextNumber' };
const NOW = { kind: 'now' };
/** Its own count of what open orders still need. */
const PLANNED = { kind: 'planned' };
/** A button that makes a record, bills, credits or moves lines. */
function generated(def, one, found) {
    const made = part(one, 'target');
    const bill = text(made.documentEntityId);
    // One that collects is pressed on the bill itself.
    const on = bill ??
        text(made.entityId) ??
        (made.kind === 'collect' || made.kind === 'moveLines'
            ? text(one.sourceEntityId)
            : undefined);
    const billed = bill !== undefined || made.kind === 'collect';
    const to = writer(found, named('the button', one.label), {
        on,
        charged: billed,
    });
    to.pairs(rows(made, 'header'));
    for (const stamp of (made.stampFieldIds ?? []))
        to.value(stamp, NOW);
    to.value(made.backLinkRelationId, RECORD);
    to.value(made.draftNameFieldId, WORDS);
    to.value(made.describeFieldId, WORDS);
    const mark = part(made, 'mark');
    to.value(mark.fieldId, mark.optionId);
    // A record split off holds what both have alike, and what goes along.
    for (const same of [
        ...(made.sameIds ?? []),
        ...(made.copyIds ?? []),
    ])
        to.copy(same, same);
    const own = part(made, 'ownLine');
    to.pairs(rows(own, 'map'));
    const unit = part(own, 'unit');
    to.copy(unit.toFieldId, unit.baseUnitFieldId);
    const item = rows(def, 'openItems').find((o) => o.entityId === on);
    const amount = part(item, 'lines').amountFieldId;
    const currency = part(made, 'currency');
    to.copy(item?.currencyFieldId, currency.fieldId);
    to.value(item?.currencyFieldId, currency.code);
    to.copy(item?.counterpartyRelationId, made.counterpartyRelationId);
    const taxed = taxFieldOf(rows(def, 'documentTaxes').find((o) => o.entityId === on));
    const role = part(rows(def, 'openItemPostings').find((o) => o.openItemEntityId === on), 'counterRole').lineRoleFieldId;
    const lines = part(made, 'lines');
    for (const line of [lines, ...rows(made, 'sources')]) {
        to.pairs(rows(line, 'map'));
        to.pairs(rows(line, 'copy'));
        to.value(line.backLinkRelationId, RECORD);
        const short = part(line, 'shortfall');
        to.copy(short.toFieldId, short.neededFieldId, short.haveFieldId);
        wordsOf(to, line.words);
        if (!billed)
            continue;
        const share = part(line, 'share');
        const prices = [
            line.amountFieldId,
            line.priceFieldId,
            ...fieldsIn(line.price),
            ...fieldsIn(line.rate),
            ...fieldsIn(line.quantity),
            share.depositFieldId,
            ...fieldsIn(part(one, 'rules').difference),
            ...fieldsIn(part(one, 'rules').deposit),
        ];
        to.copy(amount, ...prices);
        // It says the quantity and the price, or the percent and the amount.
        const says = line.describeFieldId ?? share.describeFieldId;
        to.copy(says, ...prices);
        // Beside it what it is for: of clocked time that is whose it was.
        to.value(says, WORDS);
        const code = (taxedBy(line) ?? {});
        to.copy(taxed, code.fieldId);
        to.value(taxed, code.code);
        const kind = part(line, 'role');
        to.copy(role, kind.fieldId);
        to.value(role, kind.roleId);
    }
}
/** The type the records of an operation have. */
const writtenBy = (def, operationId) => target(part(rows(def, 'operations').find((one) => one.operationId === operationId), 'effect').entity);
/** One step of an action, the engine's own values of a new line included. */
function stepped(def, { operationId, setField, addLine, }, label, found) {
    if (!setField && !addLine)
        return;
    const to = writer(found, named('the step', label), {
        on: writtenBy(def, operationId),
    });
    // A day of the pressed record goes into the one that is made (BILL-FIRST-1).
    if (setField?.value.kind === 'field')
        to.copy(setField.fieldId, setField.value.fieldId);
    else if (setField)
        to.value(setField.fieldId, setField.value);
    to.value(addLine?.parentRelationId, RECORD);
    to.value(addLine?.numberFieldId, NEXT_NUMBER);
    for (const [id, value] of [
        ...Object.entries(addLine?.values ?? {}),
        ...Object.entries(addLine?.relations ?? {}),
    ])
        switch (value.kind) {
            case 'bookedField':
                to.copy(id, value.fieldId);
                break;
            case 'bookedLink':
            case 'placeItStands':
                to.copy(id, value.relationId);
                break;
            default:
                to.value(id, value);
        }
}
function operated(def, one, found) {
    const opens = opensOf(one);
    if (opens) {
        const to = writer(found, named('the step', one.label), {
            on: opens.entityId,
        });
        for (const link of opens.links ?? [])
            to.value(link.relationId, { kind: link.to });
        to.pairs(opens.header ?? []);
        to.pairs(opens.lines?.map ?? []);
    }
    const asked = part(part(one, 'booking').asks, 'record');
    const exchange = writer(found, named('the exchange', one.label), {
        on: asked.entityId,
    });
    exchange.pairs(rows(asked, 'header'));
    exchange.value(asked.ownerRelationId, RECORD);
    for (const booked of [asked.outRelationId, asked.backRelationId])
        exchange.value(booked, { kind: 'booked' });
    exchange.value(asked.dayFieldId, { kind: 'today' });
    exchange.value(asked.reasonFieldId, { kind: 'typed' });
    // A clock that starts makes the record it runs on, named by whose it is.
    const clock = part(one, 'timeClock');
    const starts = writer(found, named('the clock', one.label), {
        on: clock.entityId,
    });
    starts.value(part(clock, 'named').relationId, RECORD);
    starts.value(part(clock, 'named').textFieldId, WORDS);
    starts.value(part(clock, 'startsWithJob').nameFieldId, WORDS);
    // The address a supplier sends the goods to.
    const direct = part(part(part(one, 'lineStock').host, 'orderedOn'), 'direct');
    writer(found, named('the step', one.label)).pairs(direct.address === undefined ? [] : [part(direct, 'address')]);
    // As a running release has them: its typed units, its fill, and the steps of
    // its action.
    typed(rows(part(one, 'inputContract'), 'quantityEntries'), found);
    if (one.lineFill)
        filled(part(one, 'lineFill'), one.label, found);
    const effect = one.effect;
    for (const step of effect?.linkedSteps ?? [])
        stepped(def, step, one.label, found);
}
function filled(fill, label, found) {
    const by = named('the fill', label);
    const on = fill.targetEntity;
    const to = writer(found, by, { on });
    const scale = part(fill, 'scale');
    for (const pair of rows(fill, 'map'))
        to.copy(pair.to, pair.from, ...(pair.scaled
            ? [scale.targetQuantityField, scale.sourceBatchField]
            : []));
    writer(found, by, { on, amounts: true }).pairs(rows(fill, 'amounts'));
}
/** What somebody typed in another unit, and its price for one of the own. */
function typed(entries, found) {
    for (const one of entries) {
        const to = writer(found, 'the unit it is typed in', { on: one.entityId });
        const price = part(one, 'price');
        to.copy(one.fieldId, one.enteredFieldId);
        to.copy(price.fieldId, price.enteredFieldId);
        // The unit it was worked out in, and by which conversion.
        for (const id of [one.baseCodeId, ...Object.values(part(one, 'evidence'))])
            to.value(id, { kind: 'conversion' });
    }
}
/** What each input of a button on a page starts with; the person may change
 * it, and mostly does not. An engine's act asks for no field. */
function pressed(def, stands, found) {
    // A running release keeps the button beside the task it starts.
    const button = (stands.revision ?? stands);
    const starts = part(button, 'target');
    if (button.status !== 'active' || starts.kind === 'engineAction')
        return;
    const to = writer(found, named('the button', part(button, 'label').text), {
        on: writtenBy(def, starts.operationId),
    });
    for (const { binding, source } of rows(button, 'inputs')) {
        const { kind, fieldId, value } = (source ?? {});
        if (kind === 'recordField')
            to.copy(binding, fieldId);
        if (kind === 'constant')
            to.value(binding, value);
    }
}
/** The type of the records a page or a list shows. */
const shownBy = (def, queryId) => {
    const query = rows(def, 'queries').find((one) => one.queryId === queryId);
    return target(query?.sourceEntity) ?? text(query?.sourceEntityId);
};
/** What the fields of a form start with, or are filled with when the record
 * beside them is chosen: a field of that record, one of the header, or the
 * price of a ranked table. */
function entered(fields, to) {
    for (const one of fields) {
        const id = one.fieldId;
        const shown = part(one, 'presentation');
        for (const from of [
            part(one, 'defaultFrom'),
            shown.kind === 'derived' ? shown : {},
        ]) {
            to.copy(id, from.sourceFieldId, ...rows(part(from, 'sourceByHeader'), 'cases').map((chosen) => chosen.sourceFieldId), from.headerFieldId);
            const tiers = part(from, 'tiers');
            if (tiers.pick === 'table')
                to.value(id, { kind: 'table' });
            else
                to.copy(id, part(tiers, 'rows').valueFieldId);
        }
        if (shown.kind === 'choice')
            to.value(id, shown.defaultValue);
        const days = one.defaultDaysFromToday;
        if (days !== undefined)
            to.value(id, { kind: 'today', days });
        if (one.defaultNow)
            to.value(id, NOW);
    }
}
/** The form a document is entered in, with its lines, and the forms in it that
 * make the record a field is to name. */
function documentForm(def, surface, found) {
    const editor = part(surface, 'documentEditor');
    const by = named('the form', surface.label);
    const headed = rows(def, 'surfaces').find((one) => one.surfaceId === editor.headerFormSurfaceId);
    const header = writer(found, by, {
        on: shownBy(def, target(headed?.dataSource) ?? headed?.dataSourceQueryId),
    });
    const line = writer(found, by, { on: shownBy(def, editor.lineQueryId) });
    line.value(editor.parentRelationId, RECORD);
    line.value(editor.lineNumberFieldId, NEXT_NUMBER);
    for (const [to, fields, first] of [
        [header, 'headerFields', 'createValues'],
        [line, 'lineFields', 'lineCreateValues'],
    ]) {
        entered(rows(editor, fields), to);
        for (const { fieldId, value } of rows(editor, first)) {
            const { source, value: written } = value;
            to.value(fieldId, source === 'literal'
                ? written
                : source === 'generated'
                    ? NOW
                    : { kind: source });
        }
        for (const field of rows(editor, fields)) {
            const making = part(part(field, 'reference'), 'create');
            const made = writer(found, named('the form', making.label));
            entered(rows(making, 'fields'), made);
            for (const step of rows(making, 'steps')) {
                for (const { fieldId, value } of rows(step, 'fixed'))
                    made.value(fieldId, value);
                for (const { relationId } of rows(step, 'relations'))
                    made.value(relationId, RECORD);
            }
        }
    }
}
/** A task of a page: what each of its steps writes, straight from the record or
 * the row it is on, or by an input that starts from one of them. */
function tasked(def, surface, found) {
    const page = part(surface, 'composition');
    const columnOf = (at) => rows(rows(page, 'children').find((one) => one.datasetId === at.datasetId), 'columns').find((one) => one.columnId === at.columnId)?.field;
    for (const task of rows(page, 'actions')) {
        const by = named('the task', task.label);
        const inputs = new Map(rows(task, 'inputs').map((one) => [one.inputId, one]));
        for (const step of rows(task, 'steps')) {
            const to = writer(found, by, {
                on: writtenBy(def, target(step.operation)),
            });
            for (const { path, value } of rows(step, 'bindings')) {
                // An argument of a command has a plain name; a field its own ID.
                const id = text(path.at(-1));
                if (!id?.includes(':'))
                    continue;
                const from = value;
                if (from.source === 'literal')
                    to.value(id, from.value);
                else if (from.source === 'generated')
                    to.value(id, { kind: from.value });
                else if (from.source !== 'input') {
                    // `recordId` is the record itself, and what an engine says of it.
                    if (text(from.field)?.includes(':'))
                        to.copy(id, from.field);
                    else
                        to.value(id, { kind: from.source, field: from.field });
                }
                else {
                    const input = inputs.get(from.inputId);
                    const shown = part(input, 'presentation');
                    const starts = part(input, 'defaultFrom');
                    to.copy(id, starts.field, 
                    // The row names a record, and that field of it is read.
                    target(starts.valueField), part(shown, 'defaultFrom').field, columnOf(part(shown, 'column')), columnOf(part(part(input, 'perRow'), 'fillFrom')), part(input, 'periodFrom').start, part(input, 'periodFrom').end);
                    to.value(id, shown.defaultValue);
                }
            }
        }
        // The two dates of the record that go along with its booking.
        for (const input of inputs.values()) {
            const dates = part(part(input, 'periodOf'), 'record');
            const to = writer(found, by);
            to.value(dates.start, { kind: 'booked' });
            to.value(dates.end, { kind: 'booked' });
        }
    }
}
/** Every write of a design, each once, in an order of its own. */
export function designWrites(def) {
    const found = [];
    for (const field of rows(def, 'fields').filter(active))
        writer(found, named('the value a new record starts with in', field.label), {
            on: target(field.entity),
        }).value(field.fieldId, field.defaultValue);
    for (const one of rows(def, 'documentGenerations').filter(active))
        generated(def, one, found);
    for (const one of rows(def, 'operations').filter(active))
        operated(def, one, found);
    for (const one of rows(def, 'lineFills').filter(active))
        filled(one, one.label, found);
    for (const { billEntityId, copies } of rows(def, 'ownCompanyBills'))
        writer(found, 'the bill to an own company', {
            on: billEntityId,
            charged: true,
        }).pairs(copies);
    // The date of a record that follows another one goes along with it.
    for (const { date } of rows(def, 'recordFollowers'))
        writer(found, 'the record that follows').pairs(date === undefined ? [] : [date]);
    typed(rows(def, 'quantityEntries'), found);
    // When a bill is due, by what its customer or its order says.
    for (const one of rows(def, 'openItems')) {
        const terms = part(one, 'dueTerms');
        const to = writer(found, 'when it is due', {
            on: one.entityId,
            charged: true,
        });
        for (const says of [part(terms, 'counterparty'), ...rows(terms, 'orders')])
            to.copy(one.dueDateFieldId, says.daysFieldId, says.endOfNextMonthFieldId);
    }
    // The reason of each amount that a price rule puts on a bill.
    for (const one of rows(def, 'billingPlans')) {
        const drafts = part(part(one, 'bindings'), 'drafts');
        writer(found, 'the price rule', {
            on: drafts.documentEntityId,
            charged: true,
        }).value(drafts.wordsFieldId, WORDS);
    }
    // The steps of an action, those a company rule proposes included.
    const merged = mergedSteps(def);
    for (const machine of rows(merged, 'stateMachines').filter(active))
        for (const action of rows(machine, 'transitions'))
            for (const step of stepsOfMove(merged, action))
                stepped(def, step, action.label, found);
    for (const surface of rows(def, 'surfaces').filter(active)) {
        for (const button of rows(surface, 'popupActions'))
            pressed(def, button, found);
        documentForm(def, surface, found);
        tasked(def, surface, found);
        // A record that is to be made for an order is due when that needs it.
        const plan = part(part(surface, 'list'), 'madePlan');
        const to = writer(found, 'the plan of what to make');
        to.copy(plan.due, plan.neededOn);
        for (const id of [
            plan.makes,
            plan.quantity,
            plan.name,
            plan.due,
            plan.place,
            plan.partsList,
            plan.description,
            plan.unit,
        ])
            to.value(id, PLANNED);
        to.value(plan.lineNumber, NEXT_NUMBER);
    }
    return [...new Map(found.map((one) => [JSON.stringify(keyOf(one)), one]))]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([, one]) => one);
}
const keyOf = (one) => [
    one.to,
    'from' in one ? ['from', one.from] : ['value', one.value],
    one.by,
    one.on ?? null,
    one.charged ?? false,
    one.amounts ?? false,
];
/** The first question: which field is written from which other one. */
export const copiesFromFields = (def) => designWrites(def).filter((one) => 'from' in one);
/** The second: which field gets a value that stands in the design itself. */
export const fixedValues = (def) => designWrites(def).filter((one) => 'value' in one);
