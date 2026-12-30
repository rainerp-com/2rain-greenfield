/**
 * GOING-OUT-1: an action waits until the bills of its record are paid, all of
 * them or a share the company names. This module holds what can be chosen, what
 * it compiles to and what a person reads; the figures come from the database
 * (`bills-paid-fact.ts`).
 *
 * What counts is what a button or a price rule billed from the record, on any
 * type of customer invoice, and of the money held for the record the kinds the
 * rule names: a security that comes back pays nothing.
 */
import { percentText, percentUnits } from './bill-share.js';
import { creditAmountText } from './credit-limit.js';
import { heldForRelationId } from './held-for.js';
import { active, recordGetOf, rows, target } from './record-fact.js';
const ALL = 100n * 10000n;
/** A share between nothing and all, as it is stored; null for any other. */
export function paidShareText(value) {
    const units = percentUnits(value);
    return units !== null && units > 0n && units < ALL
        ? percentText(units)
        : null;
}
const labelOf = (revision, entityId) => String(rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
    entityId);
/** Whether a button or a price rule of the design bills a customer from it. */
function billedFrom(revision, entityId) {
    const invoices = new Set(customerBills(revision).map((item) => String(item.entityId)));
    return (rows(revision, 'documentGenerations').some((button) => {
        const bill = button.target;
        return (invoices.has(String(bill?.documentEntityId)) &&
            (bill?.kind === 'collect'
                ? rows(bill, 'sources').some((one) => one.entityId === entityId)
                : bill?.kind === 'bill' && button.sourceEntityId === entityId));
    }) ||
        rows(revision, 'billingPlans').some((plan) => {
            const quote = plan.bindings?.quoteQueryId;
            return (quote !== undefined &&
                rows(revision, 'queries').some((one) => one.queryId === quote &&
                    (one.sourceEntityId ?? target(one.sourceEntity)) === entityId));
        }));
}
const customerBills = (revision) => rows(revision, 'openItems').filter((item) => item.direction === 'receivable' &&
    item.side === 'debit' &&
    item.lines !== undefined);
/** The kinds of a customer's money the design can hold for this record type.
 * What a supplier was paid ahead is none, whatever its link is called. */
const heldFor = (revision, entityId) => rows(revision, 'openItems').filter((item) => item.direction === 'receivable' &&
    rows(revision, 'relations').some((r) => active(r) &&
        r.relationId === heldForRelationId(String(item.entityId)) &&
        target(r.targetEntity) === entityId));
/** Whether something of a record of this type can go out: a booking of it is
 * handed over, or its lines are taken from stock. */
const goesOut = (revision, entityId) => rows(revision, 'operations').some((op) => {
    const booking = op.booking;
    const host = op.lineStock?.host;
    return (active(op) &&
        ((booking?.operation === 'start' && booking.ownerEntity === entityId) ||
            host?.entity === entityId));
});
export function billsPaidOffer(revision, entityId) {
    if (rows(revision, 'entities').find((e) => e.entityId === entityId)
        ?.companyOwnership !== 'entityOwned' ||
        !billedFrom(revision, entityId))
        return null;
    return {
        bills: customerBills(revision).map((item) => labelOf(revision, String(item.entityId))),
        held: heldFor(revision, entityId).map((item) => ({
            entityId: String(item.entityId),
            label: labelOf(revision, String(item.entityId)),
            partOfPrice: item.heldAs === 'partOfPrice',
        })),
        goesOut: goesOut(revision, entityId),
    };
}
/** Every rule of this kind in a design, with the type and move it stands on. */
export const billsPaidIn = (revision) => rows(revision, 'stateMachines')
    .filter(active)
    .flatMap((machine) => rows(machine, 'transitions').flatMap((move) => rows(move, 'conditions').flatMap((one) => one.kind === 'billsPaid'
    ? [
        {
            move,
            entityId: target(machine.entity),
            condition: one,
        },
    ]
    : [])));
export const declaresBillsPaid = (revision) => billsPaidIn(revision).length > 0;
/** Why the condition cannot be decided for this record type, or null. */
export function billsPaidProblem(revision, entityId, c) {
    const offer = billsPaidOffer(revision, entityId);
    if (!offer)
        return 'only a record type of one company, from which a button or a price rule bills a customer, can wait until its bills are paid';
    if (c.share !== undefined && paidShareText(c.share) !== c.share)
        return 'the share that has to be paid is a percentage between 0 and 100';
    if (c.held?.some((id) => !offer.held.some((one) => one.entityId === id)))
        return 'only a kind of money that is held for this record type can count as paid';
    if (c.atOut && !offer.goesOut)
        return 'only a record type whose booking is handed over, or whose lines are taken from stock, can be asked again when something goes out';
    if (c.atOut && c.otherwise !== 'refuse')
        return 'only an action that is refused can be asked again when something goes out';
    return null;
}
/** Whether the yes to `let` was a yes to all that `rule` asks: no smaller share,
 * and no kind of held money counted that the rule leaves out. */
const asksAsMuch = (letting, rule) => {
    const share = (c) => (c.share === undefined ? null : percentUnits(c.share)) ?? ALL;
    return (share(letting) >= share(rule) &&
        (letting.held ?? []).every((id) => rule.held?.includes(id)));
};
/** What else brings a record of this type into the stage than the actions of
 * `lets`, in words: another action, or an engine, a customer's own answer or an
 * import, whichever action's edge it takes. Nobody was asked by any of them. */
function otherWaysInto(revision, machine, stateId, lets) {
    const entityId = target(machine.entity);
    const operations = rows(revision, 'operations').filter(active);
    const label = (one, id) => `“${String(one?.label ?? id)}”`;
    const into = rows(machine, 'transitions').filter((move) => target(move.toState) === stateId);
    const answers = new Set(rows(revision, 'customerLinks')
        .filter(active)
        .flatMap((link) => {
        const purpose = link.purpose;
        return purpose?.kind === 'decide'
            ? [
                String(purpose.approveOperationId),
                String(purpose.declineOperationId),
            ]
            : [];
    }));
    const ways = new Set();
    for (const move of into) {
        const own = rows(revision, 'operations').filter((op) => op.effect?.kind === 'transitionStateEffect' &&
            target(op.effect.transition) === move.transitionId);
        // An action that was taken off moves nothing any more.
        if (!lets.includes(move) && (!own.length || own.some(active)))
            ways.add(label(move, move.transitionId));
        if (own.some((op) => answers.has(String(op.operationId))))
            ways.add(`the customer’s answer by ${label(move, move.transitionId)}`);
    }
    for (const op of operations) {
        const effect = op.effect;
        if (effect?.kind !== 'registeredCapabilityEffect')
            continue;
        const moves = (effect.transitions ?? []).map(target);
        if (into.some((move) => moves.includes(String(move.transitionId))) ||
            writesStage(op.documentPosting, entityId, stateId) ||
            writesStage(op.openItem, entityId, stateId))
            ways.add(label(op, op.operationId));
    }
    if (rows(revision, 'openItems').some((i) => writesStage(i, entityId, stateId)))
        ways.add('the engine that keeps its open amount');
    return [...ways].sort();
}
/** Whether what an engine is bound to puts a record of this type into the
 * stage: the stage it posts to, or one its open amount leads to. */
function writesStage(bound, entityId, stateId) {
    if (Array.isArray(bound))
        return bound.some((one) => writesStage(one, entityId, stateId));
    if (bound === null || typeof bound !== 'object')
        return false;
    const one = bound;
    const states = one.states;
    return ((one.entityId === entityId &&
        Object.entries(states ?? {}).some(([name, state]) => name !== 'draft' && (state === stateId || target(state) === stateId))) ||
        (one.header?.entity === entityId &&
            one.state?.to === stateId) ||
        Object.values(one).some((part) => writesStage(part, entityId, stateId)));
}
/**
 * The stages in which nothing is asked when something goes out: those that only
 * actions lead to that let a record go by this rule. Everything else that leads
 * there, added first or last, closes the way by itself; and nothing is let go
 * in the first stage, where every new record stands.
 */
export function letThroughStages(revision, entityId, rule) {
    const lets = billsPaidIn(revision)
        .filter((one) => one.entityId === entityId &&
        one.condition.otherwise === 'warn' &&
        asksAsMuch(one.condition, rule))
        .map((one) => one.move);
    return [
        ...new Set(rows(revision, 'stateMachines')
            .filter((m) => active(m) && target(m.entity) === entityId)
            .flatMap((machine) => lets
            .map((move) => target(move.toState))
            .filter((state) => state !== target(machine.initialState) &&
            !otherWaysInto(revision, machine, state, lets).length))),
    ].sort();
}
/**
 * Why nobody could tell afterwards which record was let go unpaid: another way
 * leads to the stage of the action that lets one go, or it is the first one.
 * Asked when the rule is made and of every later change; `also`: an action that
 * is about to let one go. A stage that this names is asked all the same.
 */
export function letGoStageProblem(revision, about) {
    const all = billsPaidIn(revision);
    for (const machine of rows(revision, 'stateMachines').filter(active)) {
        const entityId = target(machine.entity);
        if (about ? about.entityId !== entityId : false)
            continue;
        const own = all.filter((one) => one.entityId === entityId);
        if (!about && !own.some((one) => one.condition.atOut))
            continue;
        const lets = [
            ...own
                .filter((one) => one.condition.otherwise === 'warn')
                .map((one) => one.move),
            ...(about ? [about.also] : []),
        ];
        const type = labelOf(revision, entityId);
        for (const move of lets) {
            const stateId = target(move.toState);
            const stage = String(rows(machine, 'states').find((one) => one.stateId === stateId)?.label ??
                stateId);
            const name = `“${String(move.label)}”`;
            const cure = `Let ${name} lead to a stage of its own, which nothing else leads to.`;
            if (stateId === target(machine.initialState))
                return {
                    subject: entityId,
                    rule: `${name} lets a ${type} go unpaid and leads to “${stage}”, where every new ${type} begins, so nobody could tell afterwards which one was let go. ${cure}`,
                };
            const others = otherWaysInto(revision, machine, stateId, lets);
            if (others.length)
                return {
                    subject: entityId,
                    rule: `${name} lets a ${type} go unpaid and leads to “${stage}”, and so does ${listed(others)}, which asks nobody. Nobody could tell afterwards which ${type} was let go, and one that is not paid would go out. ${cure}`,
                };
        }
    }
    return null;
}
export function compileBillsPaid(revision, entityId, c) {
    if (billsPaidProblem(revision, entityId, c))
        return null;
    const reads = (items) => items
        .flatMap((item) => {
        const get = recordGetOf(revision, String(item.entityId));
        return get ? [String(get.queryId)] : [];
    })
        .sort();
    return {
        kind: 'billsPaid',
        ...(c.share === undefined ? {} : { share: c.share }),
        billReadQueryIds: reads(customerBills(revision)),
        heldReadQueryIds: reads(heldFor(revision, entityId)),
        held: heldFor(revision, entityId).map((item) => ({
            itemId: String(item.entityId),
            label: labelOf(revision, String(item.entityId)),
            ...(c.held?.includes(String(item.entityId))
                ? { counts: true }
                : {}),
        })),
        ...(c.atOut
            ? {
                atOut: {
                    letThroughStateIds: letThroughStages(revision, entityId, c),
                },
            }
            : {}),
        otherwise: c.otherwise,
    };
}
/** The compiled moves of a catalog that wait for bills. */
const waiting = (catalog) => rows(catalog, 'operations').flatMap((op) => active(op)
    ? rows(op.effect, 'conditions').flatMap((one) => one.kind === 'billsPaid' ? [{ op, one }] : [])
    : []);
/** Whether something is asked when a record of this type goes out. */
export const asksAtOut = (catalog, entityId) => waiting(catalog).some(({ op, one }) => one.atOut !== undefined &&
    target(op.effect.entity) === entityId);
/** Whether this action looks at the bills of its record. */
export const waitsForBills = (catalog, operationId) => waiting(catalog).some(({ op }) => op.operationId === operationId);
const money = (currency, value) => `${currency} ${creditAmountText(value)}`;
const listed = (names) => `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${String(names.length - 3)} more` : ''}`;
const heldAs = (currency, all) => all
    .map((one) => `${money(currency, one.amount)} (${one.label})`)
    .join(' and ');
const wanted = (share) => share === undefined
    ? 'all of it has to be paid'
    : `${share} % of it has to be paid`;
export const BILLS_PAID_SENTENCES = Object.freeze({
    figures: (subject, share, f) => [
        f.missing === null
            ? `The bills of ${subject} in ${f.currency} are paid as far as they have to be.`
            : `${subject} is not paid yet: ${money(f.currency, f.missing)} is missing.`,
        `Its bills come to ${money(f.currency, f.billed)}, and ${wanted(share)}${share === undefined ? '' : `, ${money(f.currency, f.needed)}`}. Paid ${money(f.currency, f.paid)}, held for it ${f.held.length ? heldAs(f.currency, f.held) : money(f.currency, '0')}.`,
        ...(f.apart.length
            ? [
                `${heldAs(f.currency, f.apart)} is held for it and does not count as paid.`,
            ]
            : []),
        ...(f.missing !== null && f.open.length
            ? [
                `Open: ${listed(f.open.map((one) => `${one.name ?? 'a bill'} with ${money(f.currency, one.owes)}`))}.`,
                `Record the payment and use it on the bill${f.counting.length ? `, or hold it for this record as ${f.counting.join(' or ')}` : ''}.`,
            ]
            : []),
    ].join(' '),
    none: (subject) => `Nothing is billed for ${subject} yet, so nothing of it can be paid. Make its bill and issue it first.`,
    draft: (subject, drafts) => {
        const named = drafts.filter((one) => one !== null);
        const many = drafts.length > 1;
        return `${many ? `${String(drafts.length)} bills` : 'A bill'} of ${subject} ${many ? 'are' : 'is'} a draft${named.length ? ` (${listed(named)})` : ''}, and a draft is owed by nobody yet. Issue ${many ? 'them' : 'it'}, or remove ${many ? 'them' : 'it'}, first.`;
    },
    /** To a person who may not read the bills or the money held. */
    hidden: (subject) => `The bills of ${subject} are not paid as far as they have to be. You cannot see the figures. Ask somebody who may.`,
    unseen: (subject) => `The bills of ${subject} are not paid, and you cannot see the figures. Somebody who may see them has to let it go.`,
    unreviewed: (subject) => `${subject} can be let go unpaid only from its own page, where the figures are shown before you confirm.`,
    changed: (subject, now) => `The figures of ${subject} are not the ones you confirmed. ${now ?? `The bills of ${subject} are paid now.`} Look at them and do it again.`,
    busy: (subject) => `Somebody is changing a bill of ${subject}, or money held for it, at this moment. Nothing was changed. Try again.`,
});
