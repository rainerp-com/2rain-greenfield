/**
 * STARTER-2: what a starter's step adds to record types that are there. Such a
 * step is data: the parts it is made of, each one form of Customize already
 * filled in, and names for the records of earlier steps where a form asks for
 * a record, a field, a link or a stage. Every change comes from the function
 * behind that form; this module only looks the names up, leaves out a part the
 * design has already, and puts what is left into one change. It drafts nothing
 * a person could not draft on the page, and records nothing.
 */
import { createHash } from 'node:crypto';
import { canonicalize } from '@north-star/canonical-model';
import { startingValues, } from '../../canonical-model/src/starting-value-schema.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
import { CREDIT_INVOICE_LINES } from '../../canonical-model/src/record-members.js';
import { applyCustomizationPatches } from './apply.js';
import { buyingOrderHosts } from './apply/declare-buying-orders.js';
import { lineTableEntityId, recordTypeEntityId, slug } from './apply/shared.js';
import { catalogDefinition } from './catalog-definition.js';
import { customerCreditRefundTargets, draftCustomerCreditRefund, } from './customer-credit-refund.js';
import { DocumentTemplateDraftSchema, draftDocumentTemplate, } from './document-template-draft.js';
import { draftLineStockEdit, lineStockEditTargets, } from './line-stock-edit-draft.js';
import { draftLinkedDocument, draftReceiptPayable, draftSettlement, staffLineReferenceTargets, } from './linked-document-draft.js';
import { draftMadeTotal, madeTotalOffers } from './made-totals-draft.js';
import { parseCustomizationPatch, preparePatchForRecording } from './patch.js';
import { draftRecordAdditions, recordAdditionOffers, } from './record-additions.js';
import { sourceListTargets } from './source-list-targets.js';
import { oncePerRelease } from './release-authored.js';
import { documentOffers } from './targets.js';
const rows = (from, key) => {
    const found = from?.[key];
    return Array.isArray(found) ? found : [];
};
const target = (value) => value?.targetId;
const active = (row) => !!row && row.lifecycle !== 'retired';
const same = (left, right) => slug(String(left)) === slug(String(right));
class NotThere extends Error {
}
const givenName = ({ names }, which) => (names[which] ?? '').trim();
function typeOf(place, ref) {
    const found = ref.type !== undefined
        ? `${place.namespace}:entity.${ref.type}`
        : ref.own !== undefined
            ? recordTypeEntityId(place.namespace, givenName(place, ref.own))
            : place.live.get(ref.step ?? '')?.[ref.second ? 1 : 0];
    if (!found)
        throw new NotThere('A step it links to is not live.');
    return ref.lines ? lineTableEntityId(found) : found;
}
const member = (entity, kind, name) => `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
function nameOf(place, ref) {
    const entity = typeOf(place, ref);
    const local = entity.split(':entity.')[1];
    switch (ref.ref) {
        case 'type':
            return entity;
        case 'parent':
            return member(entity, 'relation', 'parent');
        case 'status':
            return `${place.namespace}:derived_state_field.machine.${local}`;
        case 'list':
            return `${place.namespace}:surface.${local}_list`;
        case 'view':
            return `${place.namespace}:list_view.custom_${local}_list_${slug(ref.name)}`;
        case 'field':
            return member(entity, 'field', slug(ref.name));
        case 'link':
            return member(entity, 'relation', slug(ref.name));
        case 'stage':
            return member(entity, 'state', slug(ref.name));
        case 'action':
            return `${member(entity, 'operation', 'action')}_${slug(ref.name)}`;
        case 'edit':
            return member(entity, 'operation', 'update');
        case 'makes': {
            const made = typeOf(place, ref.to).split(':entity.')[1];
            return `${member(entity, 'operation', made.replace(/^custom_/u, ''))}_generate`;
        }
    }
}
/** The data of a part with every name in it looked up. */
function filled(place, value) {
    if (Array.isArray(value))
        return value.map((one) => filled(place, one));
    if (typeof value !== 'object' || value === null)
        return value;
    const ref = value;
    if (ref.ref === 'given')
        return givenName(place, ref.name);
    if (ref.ref === 'pair')
        return ref.of.map((one) => nameOf(place, one)).join(' ');
    if (ref.ref !== undefined)
        return nameOf(place, ref);
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, filled(place, one)]));
}
const machineOf = (design, entity) => rows(design, 'stateMachines').find((m) => active(m) && target(m.entity) === entity);
const actionOf = (design, entity, action) => rows(machineOf(design, entity), 'transitions').find((t) => same(t.label, action));
const typeThere = (design, id) => rows(design, 'entities').some((one) => active(one) && one.entityId === id);
/** The parts of a step that count, given the steps that are live. */
export const partsNow = (live, parts) => parts.filter((part) => (part.with === undefined || live.has(part.with)) &&
    (part.without === undefined || !live.has(part.without)));
/** Whether a single change is in the design already, by what it adds. */
function changeThere(design, namespace, change) {
    const entity = String(change.entity);
    switch (change.kind) {
        case 'addField': {
            const label = change.field.label;
            return rows(design, 'fields').some((f) => active(f) &&
                f.fieldId === member(entity, 'field', slug(String(label))));
        }
        case 'addDerivedValue': {
            const value = change.value;
            return value.kind === 'createOnly'
                ? rows(design, 'createOnlyFields').some((one) => one.fieldId === value.fieldId)
                : [...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].some((one) => one.entityId === entity && same(one.label, value.label));
        }
        case 'declareStartingValue':
            return startingValues(rows(design, 'resolvedValues')).some((rule) => rule.fieldId === change.fieldId);
        case 'declareBuyingOrders':
            return buyingOrderHosts(design).some((host) => host.entityId === entity && host.ordering);
        case 'guardMove': {
            const kind = change.requires.kind;
            return rows(actionOf(design, entity, String(change.action)), 'conditions').some((one) => one.kind === kind);
        }
        // BILL-FIRST-1: a record type with its lines, links, stages and buttons.
        case 'changeSet':
            return rows(change, 'patches').every((one) => changeThere(design, namespace, one));
        case 'addRecordType':
            return typeThere(design, recordTypeEntityId(namespace, String(change.label)));
        case 'addLineTable':
            return typeThere(design, lineTableEntityId(entity));
        case 'addLink':
            return rows(design, 'relations').some((one) => active(one) &&
                one.relationId ===
                    member(entity, 'relation', slug(String(change.label))));
        case 'declareLifecycle':
            return !!machineOf(design, entity);
        case 'extendLifecycle':
            return rows(change, 'transitions').every(({ label }) => !!actionOf(design, entity, String(label)));
        case 'declareDocumentGeneration':
            return rows(design, 'documentGenerations').some((one) => active(one) &&
                one.sourceEntityId === change.source &&
                same(one.label, change.label));
        case 'addLinkedStep': {
            const fieldOf = (one) => one.setField?.fieldId;
            const move = actionOf(design, entity, String(change.action));
            return (move ? stepsOfMove(mergedSteps(design), move) : []).some((one) => one.operationId === change.operation &&
                fieldOf(one) === fieldOf(change));
        }
        default:
            throw new Error(`A starter's step cannot tell whether ${String(change.kind)} is there.`);
    }
}
/** The two changes of a card on Today that are not there yet. */
/** "Is today or within the last … days", as the form of a view says it. */
function lastDays(fieldId, days) {
    const schemaVersion = 'v6';
    const day = (add) => ({ kind: 'today', schemaVersion, of: 'day', add });
    const compared = (operator, add) => ({
        kind: 'comparison',
        schemaVersion,
        operator,
        left: { kind: 'field', schemaVersion, fieldId, select: 'value' },
        right: day(add),
    });
    return {
        kind: 'all',
        schemaVersion,
        terms: [
            compared('greaterThanOrEqual', -days),
            compared('lessThanOrEqual', 0),
        ],
    };
}
function cardChanges(design, place, part) {
    const surface = nameOf(place, { ...part.on, ref: 'list' });
    const list = rows(design, 'surfaces').find((one) => active(one) && one.surfaceId === surface)?.list;
    if (!list)
        return null;
    const status = nameOf(place, { ...part.on, ref: 'status' });
    const columns = part.columns.map((heading) => rows(list, 'columns').find((one) => same(one.label, heading)));
    if (columns.some((one) => !one))
        return null;
    const since = part.since &&
        lastDays(nameOf(place, { ...part.on, ref: 'field', name: part.since.field }), part.since.days);
    const view = rows(list, 'views').some((one) => same(one.label, part.label));
    const shown = rows(design, 'surfaces').some((one) => rows(one.launcher, 'metrics').some((card) => same(card.label, part.label)));
    return [
        ...(view
            ? []
            : [
                {
                    kind: 'saveListView',
                    surface,
                    label: part.label,
                    columns: columns.map((one) => one.columnId),
                    sort: [],
                    filters: part.stage
                        ? [
                            {
                                field: status,
                                value: nameOf(place, {
                                    ...part.on,
                                    ref: 'stage',
                                    name: part.stage,
                                }),
                            },
                        ]
                        : [],
                    ...(since && { conditions: since }),
                },
            ]),
        ...(shown
            ? []
            : [
                {
                    kind: 'addMetricCard',
                    surface,
                    label: part.label,
                    view: nameOf(place, { ...part.on, ref: 'view', name: part.label }),
                },
            ]),
    ];
}
/** Where goods are taken: as the company chose, else all but the named ones. */
function takenAt({ states }, notTaken) {
    const chosen = states.filter((one) => one.take).map((one) => one.label);
    return chosen.length
        ? { now: chosen, chosen: true }
        : {
            now: states
                .map((one) => one.label)
                .filter((label) => !notTaken?.some((name) => same(name, label))),
            chosen: false,
        };
}
/**
 * What waits for no approval of the record: every take and every hold that an
 * approval the company has does not stand before. That one keeps its place.
 */
const beforeApproval = ({ states, moves }, taken, holding) => ({
    take: taken.filter((label) => !states.some((one) => one.approved && one.label === label)),
    hold: holding.filter((label) => !moves.some((one) => one.approved && one.label === label)),
});
function wantedHolds(design, place, part) {
    const entity = typeOf(place, part.on);
    const found = lineStockEditTargets(design).find((one) => one.recordType === entity);
    if (!found)
        return undefined;
    const does = (one) => 
    // What ends the record lets its stock go: the platform asks for it.
    one.ends || part.releases.some((name) => same(name, one.label))
        ? 'releases'
        : part.holds.some((name) => same(name, one.label)) ||
            // A second action between the same stages holds as the first does.
            found.moves.some((first) => part.holds.some((name) => same(name, first.label)) &&
                first.from === one.from &&
                first.to === one.to)
            ? 'holds'
            : one.does;
    return {
        found,
        moves: Object.fromEntries(found.moves.map((one) => [one.label, does(one)])),
    };
}
/** Whether a list over this source is there, whatever the company calls it. */
const listedOver = (design, source) => rows(design, 'surfaces').some((one) => {
    const from = one.list?.source;
    return active(one) && from?.sourceId === source;
});
const paperOffers = (design) => documentOffers(catalogDefinition(design))
    .documentTemplateTargets ?? [];
/** The record types a part's names make, or none for a part that makes none. */
export function starterPartMakes(place, part) {
    const { name, second = '' } = place.names;
    const made = part.form === 'settlement' || part.form === 'refund'
        ? [name, second]
        : part.form === 'document' || makesItsType(part)
            ? [name]
            : part.form === 'receiptBill'
                ? [second]
                : [];
    return made.map((label) => recordTypeEntityId(place.namespace, label.trim()));
}
const makesItsType = (part) => part.form === 'change' &&
    membersOfChange(part.change)[0]?.kind === 'addRecordType';
/** Whether what this part adds stands in the design already. */
export function starterPartThere(design, place, part) {
    try {
        switch (part.form) {
            case 'change':
                return changeThere(design, place.namespace, filled(place, part.change));
            case 'additions': {
                const entity = typeOf(place, part.on);
                const offer = oncePerRelease(design, `starter.boxes.${entity}`, () => recordAdditionOffers(design, entity));
                return Object.keys(part.boxes).every((box) => offer?.[box]
                    ?.state === 'present');
            }
            case 'holds': {
                const wanted = wantedHolds(design, place, part);
                return (!!wanted &&
                    wanted.found.moves.every((one) => one.cancels || wanted.moves[one.label] === one.does) &&
                    wanted.found.moves.some((one) => one.does === 'holds'));
            }
            case 'action': {
                const found = actionOf(design, typeOf(place, part.on), part.action);
                return !!found && (!part.approval || !!found.approval);
            }
            case 'settlement':
            case 'refund':
            case 'document':
            case 'receiptBill':
                return starterPartMakes(place, part).every((id) => typeThere(design, id));
            case 'made': {
                const entity = typeOf(place, part.on);
                return rows(design, 'rollups').some((one) => one.entityId === entity && same(one.label, part.label));
            }
            case 'card':
                return cardChanges(design, place, part)?.length === 0;
            case 'readyList':
                return listedOver(design, part.source);
            case 'paper': {
                const entity = typeOf(place, part.on);
                const current = new Set(rows(design, 'documentTemplatePointers').map((one) => one.activeRevisionId));
                return rows(design, 'documentTemplateRevisions').some((one) => one.entityId === entity &&
                    current.has(one.revisionId) &&
                    same(one.label, part.edit.label));
            }
        }
    }
    catch (error) {
        if (error instanceof NotThere)
            return false;
        throw error;
    }
}
/** What the form behind a part drafts on this design; null when it offers nothing. */
function drafted(design, place, part) {
    switch (part.form) {
        case 'change':
            return filled(place, part.change);
        case 'additions':
            return draftRecordAdditions(design, typeOf(place, part.on), filled(place, part.boxes));
        case 'holds': {
            const wanted = wantedHolds(design, place, part);
            if (!wanted)
                return undefined;
            const { found, moves } = wanted;
            const edit = (taken) => draftLineStockEdit([found], {
                lines: found.lines,
                moves,
                takeIn: taken,
                ...(!found.waits?.from && { waitsFrom: part.waitsFrom }),
                ...(found.approval && {
                    beforeApproval: beforeApproval(found, taken, Object.keys(moves).filter((name) => moves[name] === 'holds')),
                }),
            });
            const { now, chosen } = takenAt(found, part.notTaken);
            const change = edit(now);
            const put = putOnDesign(design, change);
            if (!('refusal' in put))
                return change;
            // The platform says what is wrong; where to say it is on this page.
            const where = `under “How ${found.label} holds stock for its ${found.linesLabel}” on the Customize page`;
            const loose = chosen
                ? []
                : now.filter((label) => label !== part.waitsFrom &&
                    'refusal' in putOnDesign(design, edit([part.waitsFrom, label])));
            throw new Error(loose.length &&
                !('refusal' in putOnDesign(design, edit([part.waitsFrom])))
                ? `First choose the stages where goods are taken, ${where}: at ${loose.join(' and ')} nothing would be held for them yet.`
                : `${put.refusal} Say so ${where}, then take this step.`);
        }
        case 'action': {
            const { does } = part;
            const entity = typeOf(place, part.on);
            const beside = rows(machineOf(design, entity), 'transitions').find((one) => one.approval &&
                target(one.fromState) ===
                    nameOf(place, { ...part.on, ref: 'stage', name: part.from }) &&
                target(one.toState) ===
                    nameOf(place, { ...part.on, ref: 'stage', name: part.to }));
            // A second way without the approval would go round it, and who approves
            // is not a starter's to say.
            if (beside && !part.approval)
                throw new Error(`“${String(beside.label)}” needs an approval here, and “${part.action}” would go round it. Leave this step out, or first add the action “${part.action}” from ${part.from} to ${part.to} yourself and choose who approves it.`);
            const stock = lineStockEditTargets(design).find((one) => one.recordType === entity);
            const holding = (stock?.moves ?? [])
                .filter((one) => one.does === 'holds')
                .map((one) => one.label);
            const taken = stock && takenAt(stock, part.notTaken);
            // The approval stands before it is said what does not wait for it.
            const early = stock &&
                taken && {
                ...(!taken.chosen && { takeIn: taken.now }),
                beforeApproval: beforeApproval(stock, taken.now, [
                    ...holding,
                    ...(holding.length && does === 'holds' ? [part.action] : []),
                ]),
            };
            const extend = (transitions, change) => ({
                kind: 'extendLifecycle',
                entity,
                states: [],
                transitions,
                ...(stock &&
                    Object.keys(change).length > 0 && {
                    stock: { lines: stock.lines, ...change },
                }),
            });
            const added = [{ label: part.action, from: part.from, to: part.to }];
            const moves = holding.length
                ? { moves: [{ action: part.action, does }] }
                : {};
            if (!part.approval)
                return extend(added, {
                    ...moves,
                    ...(stock?.approval && holding.length && early),
                });
            return {
                kind: 'changeSet',
                patches: [
                    extend(added, stock?.approval ? { ...moves, ...early } : moves),
                    { kind: 'requireApproval', entity, action: part.action },
                    ...(early && !stock.approval ? [extend([], early)] : []),
                ],
            };
        }
        case 'settlement':
            return draftSettlement(design, place.names.name, {
                target: typeOf(place, part.target),
                applicationLabel: place.names.second ?? '',
                prefix: place.names.prefix ?? '',
                creditRole: part.creditRole,
            });
        case 'document':
            return draftLinkedDocument(design, typeOf(place, part.on), givenName(place, 'name'), 'exactDecimal', filled(place, part.document));
        case 'receiptBill':
            return draftReceiptPayable(design, givenName(place, 'second'), {
                ...filled(place, part.charge),
                prefix: place.names.prefix ?? '',
            });
        case 'refund': {
            const credit = typeOf(place, part.credit);
            if (!customerCreditRefundTargets(design, staffLineReferenceTargets(design)).some((one) => one.credit === credit))
                return null;
            const made = draftCustomerCreditRefund(design, place.names.name, {
                credit,
                applicationLabel: place.names.second ?? '',
                prefix: place.names.prefix ?? '',
                // As the form drafts it: issued from the credit it pays back.
                targetIssue: true,
            });
            return made.status === 'drafted' ? made.change : null;
        }
        case 'made':
            return draftMadeTotal(madeTotalOffers(catalogDefinition(design)), {
                entityId: typeOf(place, part.on),
                madeEntityId: typeOf(place, part.made),
                measure: 'amount',
                label: part.label,
                leftOf: part.leftOf,
                leftLabel: part.leftLabel,
            });
        case 'card': {
            const changes = cardChanges(design, place, part);
            return changes?.length === 1
                ? changes[0]
                : changes && { kind: 'changeSet', patches: changes };
        }
        case 'readyList': {
            const definition = catalogDefinition(design);
            const ready = sourceListTargets(definition, engineCatalogue(definition)).find(({ surfaceId }) => surfaceId === part.source)?.ofSource
                ?.ready?.[0];
            return ready && { kind: 'changeSet', patches: ready.patches };
        }
        case 'paper': {
            const made = draftDocumentTemplate(paperOffers(design), DocumentTemplateDraftSchema.parse({
                kind: 'addDocumentTemplateRevision',
                entity: typeOf(place, part.on),
                templateEdit: filled(place, part.edit),
            }));
            // The form gives a revision a random number; the same step sent twice
            // must be the same change, so here the number comes from the content.
            const { revisionId, ...content } = made;
            const digest = createHash('sha256')
                .update(canonicalize([
                content,
                rows(design, 'documentTemplateRevisions').length,
            ]))
                .digest('hex');
            return {
                ...made,
                revisionId: `${revisionId.slice(0, -36)}${[8, 4, 4, 4, 12]
                    .map((size, index, sizes) => {
                    const from = sizes
                        .slice(0, index)
                        .reduce((sum, one) => sum + one, 0);
                    return digest.slice(from, from + size);
                })
                    .join('-')}`,
            };
        }
    }
}
export const membersOfChange = (change) => {
    const set = change;
    return set.kind === 'changeSet' && Array.isArray(set.patches)
        ? set.patches
        : [set];
};
/** One change put on a design, or the sentence that says why it cannot be. */
export function putOnDesign(design, change) {
    const parsed = parseCustomizationPatch(change);
    if (parsed.status !== 'parsed')
        return {
            refusal: parsed.status === 'invalid' ? parsed.issues.join(' ') : parsed.message,
        };
    const applied = applyCustomizationPatches(design, [parsed.patch], undefined, true);
    return applied.status === 'applied'
        ? {
            members: membersOfChange(parsed.patch),
            design: applied.authored,
        }
        : { refusal: applied.message };
}
const NOT_OFFERED = 'The design has changed, so this step no longer fits. What it would add can be drafted on its own form below.';
/** The parts of a step that are not there yet, put on the design in order. */
export function draftStarterParts(design, place, parts) {
    let at = design;
    const members = [];
    for (const part of partsNow(place.live, parts)) {
        if (starterPartThere(at, place, part))
            continue;
        let change;
        try {
            change = drafted(at, place, part);
        }
        catch (error) {
            return { refusal: error.message };
        }
        if (!change)
            return { refusal: NOT_OFFERED };
        const put = putOnDesign(at, change);
        if ('refusal' in put)
            return put;
        members.push(...put.members);
        at = put.design;
    }
    return { members, design: at };
}
/** A posting's own shape is worked out when it is recorded: not compared. */
const bytes = (change) => canonicalize(Object.fromEntries(Object.entries(change).filter(([key]) => key !== 'shape')));
/**
 * The two record types a part makes, read back from the change that made them
 * (`change` begins with them): the first is settled against the part's target
 * by the second, in the way this part does it. A form drafts such a pair one
 * time only, so it cannot be drafted again to compare.
 */
export function starterPartMadeBy(place, part, change) {
    if (part.form !== 'settlement' && part.form !== 'refund')
        return true;
    const members = membersOfChange(change);
    const [entity, uses] = starterPartMakes(place, part);
    const against = typeOf(place, part.form === 'refund' ? part.credit : part.target);
    const links = (from, to) => members.some((one) => one.kind === 'addLink' && one.entity === from && one.target === to);
    if (!links(uses, entity) || !links(uses, against))
        return false;
    const lined = members.some((one) => one.kind === 'addLineTable' && one.entity === entity);
    if (part.form === 'refund')
        return !lined;
    // A credit names what it takes back on lines; money that is paid has none.
    return (lined &&
        (part.creditRole === CREDIT_INVOICE_LINES
            ? links(entity, against)
            : members.some((one) => one.kind === 'declareOpenItemPosting' &&
                one.entity === entity &&
                Array.isArray(one.allowedRoleIds) &&
                one.allowedRoleIds.includes(part.creditRole))));
}
/**
 * What the parts still have to add, to be looked for in saved changes; null
 * when nothing is left or it cannot be drafted. It hangs on the design alone,
 * so it is worked out once for all the changes that wait.
 */
export function starterPartsLeft(design, place, parts) {
    const mine = draftStarterParts(design, place, parts);
    if ('refusal' in mine || !mine.members.length)
        return null;
    const left = [];
    for (const member of mine.members) {
        const parsed = parseCustomizationPatch(member);
        if (parsed.status !== 'parsed')
            return null;
        left.push(bytes(preparePatchForRecording(parsed.patch)));
    }
    return left;
}
/** The members of a saved change, as `starterPartsLeft` writes them. */
export const savedMembers = (change) => new Set(membersOfChange(change).map(bytes));
