import { sourceTitleFieldId } from './due-again-title.js';
import { active, rows, stateFieldIdOf, target, } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
const PARTY_LIMIT = ':field.party_credit_limit';
const PARTY_CURRENCY = ':field.party_default_currency';
const labelOf = (revision, entityId) => String(rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
    entityId);
const getOf = (revision, entityId) => recordReadQuery({
    operations: rows(revision, 'operations'),
    queries: rows(revision, 'queries'),
}, entityId);
/** The money fields of a type, each with its declared currency. `header` is
 * the type its lines read their currency from. */
function moneyOf(revision, entityId, header) {
    const entity = rows(revision, 'entities').find((e) => active(e) && e.entityId === entityId);
    return rows(entity?.reportSource, 'amounts').flatMap((amount) => {
        const field = rows(revision, 'fields').find((f) => active(f) && f.fieldId === amount.fieldId);
        const declared = amount.currency;
        const via = Array.isArray(declared?.via) ? declared.via : [];
        if (!field || !declared)
            return [];
        const currency = declared.kind === 'fixed'
            ? { code: String(declared.currencyCode) }
            : via.length === (header === undefined ? 0 : 1)
                ? { fieldId: String(declared.fieldId) }
                : null;
        return currency
            ? [
                {
                    fieldId: String(amount.fieldId),
                    label: String(field.label),
                    currency,
                },
            ]
            : [];
    });
}
/** The fields of a customer type that can be its limit. The built-in customer
 * has one limit and keeps it: there is one rule, not two. */
export function creditLimitFieldsOf(revision, entityId) {
    const builtIn = rows(revision, 'fields').find((f) => active(f) &&
        target(f.entity) === entityId &&
        String(f.fieldId).endsWith(PARTY_LIMIT));
    if (builtIn)
        return [
            {
                fieldId: String(builtIn.fieldId),
                label: String(builtIn.label),
                currency: {
                    fieldId: String(builtIn.fieldId).replace(PARTY_LIMIT, PARTY_CURRENCY),
                },
            },
        ];
    // A limit must be able to stay empty, which is no limit.
    return moneyOf(revision, entityId).filter(({ fieldId }) => rows(revision, 'fields').some((f) => f.fieldId === fieldId && f.presence !== 'required'));
}
export const isBuiltInLimit = (fieldId) => fieldId.endsWith(PARTY_LIMIT);
/** The credit hold that stands beside this limit on the customer. A rule that
 * reads the limit reads the hold too, whether or not a limit is filled in. */
export const creditHoldBeside = (limitFieldId) => isBuiltInLimit(limitFieldId)
    ? limitFieldId.replace(/_limit$/u, '_hold')
    : null;
/** The line tables of a record type. */
const linesOf = (revision, entityId) => rows(revision, 'relations').flatMap((r) => active(r) &&
    r.ownership === 'parentScopedChild' &&
    target(r.targetEntity) === entityId
    ? [
        {
            relationId: String(r.relationId),
            entityId: target(r.sourceEntity),
        },
    ]
    : []);
export function creditLimitOffer(revision, entityId) {
    if (rows(revision, 'entities').find((e) => e.entityId === entityId)
        ?.companyOwnership !== 'entityOwned')
        return null;
    const customers = rows(revision, 'relations').flatMap((r) => {
        if (!active(r) ||
            r.cardinality !== 'manyToOne' ||
            r.ownership === 'parentScopedChild' ||
            target(r.sourceEntity) !== entityId)
            return [];
        const customer = target(r.targetEntity);
        const limits = creditLimitFieldsOf(revision, customer);
        const type = labelOf(revision, customer);
        const local = String(r.relationId).split(':relation.')[1] ?? '';
        return limits.length && getOf(revision, customer)
            ? [
                {
                    relationId: String(r.relationId),
                    entityId: customer,
                    label: `${type} (${local.replaceAll('_', ' ')})`,
                    limits,
                },
            ]
            : [];
    });
    // The price of one unit is what a billing button multiplies: no line is
    // worth that.
    const unitPrices = new Set(rows(revision, 'documentGenerations').map((button) => String(button.target?.lines
        ?.priceFieldId)));
    const amounts = [
        ...moneyOf(revision, entityId),
        ...linesOf(revision, entityId).flatMap((lines) => moneyOf(revision, lines.entityId, entityId).flatMap((amount) => unitPrices.has(amount.fieldId)
            ? []
            : [
                {
                    ...amount,
                    relationId: lines.relationId,
                    lineEntityId: lines.entityId,
                    linesLabel: labelOf(revision, lines.entityId),
                },
            ])),
    ];
    return customers.length && amounts.length && getOf(revision, entityId)
        ? { customers, amounts }
        : null;
}
export const sameAmount = (a, b) => a.fieldId === b.fieldId && a.relationId === b.relationId;
/** Every rule of this kind in a design, with the type and move it stands on. */
export function creditLimitsIn(revision) {
    return rows(revision, 'stateMachines')
        .filter(active)
        .flatMap((machine) => rows(machine, 'transitions').flatMap((move) => rows(move, 'conditions').flatMap((one) => one.kind === 'creditLimit'
        ? [
            {
                machine,
                move,
                entityId: target(machine.entity),
                condition: one,
            },
        ]
        : [])));
}
export const declaresCreditLimit = (revision) => creditLimitsIn(revision).length > 0;
const customerOf = (revision, relationId) => target(rows(revision, 'relations').find((r) => active(r) && r.relationId === relationId)?.targetEntity);
/** Why the condition cannot be decided for this record type, or null. */
export function creditLimitProblem(revision, entityId, condition) {
    const offer = creditLimitOffer(revision, entityId);
    const customer = offer?.customers.find((one) => one.relationId === condition.relationId);
    const machine = rows(revision, 'stateMachines').find((m) => active(m) && target(m.entity) === entityId);
    const states = rows(machine, 'states').map((s) => String(s.stateId));
    if (!customer?.limits.some((one) => one.fieldId === condition.limitFieldId) ||
        !offer?.amounts.some((one) => sameAmount(one, condition.amount)) ||
        !condition.agreedStateIds.every((id) => states.includes(id)))
        return 'a credit limit names a link to a customer, the limit of that customer, a money amount of the record or of its lines, and stages of the record';
    if (condition.agreedStateIds.includes(target(machine?.initialState)))
        return 'a record cannot be agreed work in its first stage, where nothing asks for the limit';
    // A customer's own decision is made by the database, which asks no limit.
    const decided = rows(revision, 'customerLinks').flatMap((link) => {
        const purpose = link.purpose;
        return active(link) && purpose?.kind === 'decide'
            ? [purpose.approveOperationId, purpose.declineOperationId]
            : [];
    });
    const byCustomer = rows(machine, 'transitions').some((move) => condition.agreedStateIds.includes(target(move.toState)) &&
        !condition.agreedStateIds.includes(target(move.fromState)) &&
        rows(revision, 'operations').some((op) => active(op) &&
            target(op.effect?.transition) ===
                move.transitionId &&
            decided.includes(op.operationId)));
    if (byCustomer)
        return 'a customer does not decide an action that leads into a stage which counts against a credit limit';
    const others = creditLimitsIn(revision).filter((one) => customerOf(revision, one.condition.relationId) === customer.entityId);
    if (others.some((one) => one.condition.limitFieldId !== condition.limitFieldId))
        return 'every rule about one kind of customer reads the same credit limit';
    if (others.some((one) => one.entityId === entityId &&
        (!sameAmount(one.condition.amount, condition.amount) ||
            one.condition.relationId !== condition.relationId ||
            JSON.stringify(one.condition.agreedStateIds) !==
                JSON.stringify(condition.agreedStateIds))))
        return 'one record type is counted in one way against the credit limit';
    return null;
}
/** STAGE-BILLS-1: what the lines that count say they are, where their bill
 * button knows an agreed total or lines that are never billed. */
function workMarks(revision, entityId, relationId) {
    const marks = rows(revision, 'documentGenerations')
        .filter((button) => button.sourceEntityId === entityId)
        .flatMap((button) => {
        const { target, rules } = button;
        return relationId !== undefined &&
            target?.lines?.relationId === relationId &&
            rules?.marks
            ? [rules.marks]
            : [];
    })[0];
    return marks && (marks.agreed ?? marks.never)
        ? {
            marks: {
                fieldId: marks.fieldId,
                agreed: [...(marks.agreed ?? [])],
                extra: [...(marks.extra ?? [])],
                never: [...(marks.never ?? [])],
            },
        }
        : {};
}
/** The compiled rule: all that counts for this customer type. */
export function compileCreditLimit(revision, entityId, c) {
    const offer = creditLimitOffer(revision, entityId);
    const customer = offer?.customers.find((o) => o.relationId === c.relationId);
    const limit = customer?.limits.find((o) => o.fieldId === c.limitFieldId);
    if (!customer || !limit)
        return null;
    const seen = new Set();
    const works = creditLimitsIn(revision).flatMap((one) => {
        if (seen.has(one.entityId) ||
            customerOf(revision, one.condition.relationId) !== customer.entityId)
            return [];
        seen.add(one.entityId);
        const amount = creditLimitOffer(revision, one.entityId)?.amounts.find((a) => sameAmount(a, one.condition.amount));
        const get = getOf(revision, one.entityId);
        if (!amount || !get)
            return [];
        const lineGet = amount.lineEntityId
            ? getOf(revision, amount.lineEntityId)
            : undefined;
        return [
            {
                entityId: one.entityId,
                label: labelOf(revision, one.entityId),
                customerRelationId: one.condition.relationId,
                stateFieldId: stateFieldIdOf(one.machine),
                stateIds: [...one.condition.agreedStateIds].sort(),
                amount: {
                    fieldId: amount.fieldId,
                    label: amount.label,
                    ...(amount.relationId && amount.lineEntityId
                        ? {
                            relationId: amount.relationId,
                            lineEntityId: amount.lineEntityId,
                        }
                        : {}),
                },
                ...workMarks(revision, one.entityId, amount.relationId),
                currency: amount.currency,
                /** Invoices are made from the record or from any of its lines. */
                lines: linesOf(revision, one.entityId),
                readQueryIds: [
                    String(get.queryId),
                    ...(lineGet ? [String(lineGet.queryId)] : []),
                ],
            },
        ];
    });
    const charges = rows(revision, 'openItems').flatMap((item) => {
        const link = String(item.counterpartyRelationId);
        const get = getOf(revision, String(item.entityId));
        if (item.direction !== 'receivable' ||
            customerOf(revision, link) !== customer.entityId)
            return [];
        const states = item.states;
        const machine = rows(revision, 'stateMachines').find((m) => m.machineId === states.machineId);
        const lines = item.lines;
        const lineEntityId = linesOf(revision, String(item.entityId)).find((one) => one.relationId === lines?.relationId)?.entityId;
        return [
            {
                entityId: String(item.entityId),
                label: labelOf(revision, String(item.entityId)),
                side: item.side,
                customerRelationId: link,
                stateFieldId: machine
                    ? stateFieldIdOf(machine)
                    : String(states.machineId).replace(':', ':derived_state_field.'),
                draft: String(states.draft),
                void: String(states.void),
                balanceFieldId: String(item.balanceFieldId),
                currencyFieldId: String(item.currencyFieldId),
                numberFieldId: String(item.numberFieldId),
                ...(lines && lineEntityId
                    ? {
                        lines: {
                            entityId: lineEntityId,
                            amountFieldId: String(lines.amountFieldId),
                        },
                    }
                    : {}),
                ...(get ? { readQueryId: String(get.queryId) } : {}),
            },
        ];
    });
    const name = sourceTitleFieldId(rows(revision, 'fields'), customer.entityId);
    // The built-in orders and invoices name the built-in customer.
    const namespace = customer.entityId.split(':')[0];
    const builtInReads = ['customer_invoice', 'sales_order'].flatMap((local) => {
        const get = getOf(revision, `${namespace}:entity.${local}`);
        return get ? [String(get.queryId)] : [];
    });
    return {
        kind: 'creditLimit',
        relationId: c.relationId,
        customerEntityId: customer.entityId,
        limitFieldId: limit.fieldId,
        limitCurrency: limit.currency,
        ...(name ? { customerNameFieldId: name } : {}),
        customerReadQueryId: String(getOf(revision, customer.entityId).queryId),
        works,
        charges,
        ...(isBuiltInLimit(limit.fieldId) && builtInReads.length
            ? { builtIn: { readQueryIds: builtInReads } }
            : {}),
        otherwise: c.otherwise,
    };
}
/**
 * PRICES-HOME-1: the reads the built-in part of the figures rests on. The rule
 * names the invoice and the order; what an order is worth is worked out from
 * its lines, which have a right of their own. The page of the customer
 * declares every one of them, so they are asked from there, and a rule that is
 * published already keeps its bytes.
 */
export function builtInCreditReads(rule, queries) {
    if (!rule.builtIn)
        return [];
    const declared = queries.flatMap((query) => {
        const reads = query.readModel?.queries;
        return query.sourceEntityId === rule.customerEntityId && reads?.companies
            ? Object.entries(reads).flatMap(([key, read]) => key === 'companies' ? [] : [target(read)])
            : [];
    });
    return [...new Set([...rule.builtIn.readQueryIds, ...declared])];
}
/**
 * What the page of the customer says of its limit and its hold. Both count only
 * where the company set the rule on a type of its own, so the types that have it
 * are named, and without one it says that nothing reads them. A description holds
 * 240 characters, so long names are cut and more than two types are counted.
 */
export function creditPageWords(types) {
    const nothing = 'Nothing reads this yet. In Customize, “Rule on an action” makes a record type of your own stop at the credit limit.';
    const short = types.map((one) => one.length > 24 ? `${one.slice(0, 23).trimEnd()}…` : one);
    const named = short.length > 2
        ? `${short[0]} and ${String(short.length - 1)} more types`
        : short.join(' and ');
    return named === ''
        ? {
            set_credit_limit: `${nothing} 0 sets none.`,
            hold_credit: `${nothing} A hold then stops it too.`,
            release_credit: `Takes the hold off. ${nothing}`,
        }
        : {
            set_credit_limit: `Counts for ${named}: open invoices, agreed work not yet invoiced and the new record together stay within it. 0 is nothing on credit; empty is no limit.`,
            hold_credit: `Stops ${named} for this customer, with a limit or without one, and nobody can let one through until the hold is released. What is agreed stays, but cannot become worth more.`,
            release_credit: `${named} can go on for this customer again, within its credit limit.`,
        };
}
/** The types of a design with the rule on the built-in customer's limit. */
export const typesAtCustomerLimit = (revision) => [
    ...new Set(creditLimitsIn(revision)
        .filter(({ condition }) => isBuiltInLimit(condition.limitFieldId))
        .map(({ entityId }) => labelOf(revision, entityId))),
];
/** 1234.5 as 1,234.50; digits after the cents are kept, never rounded. */
export function creditAmountText(value) {
    const [, sign, whole, fraction = ''] = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
    return `${sign}${whole.replace(/\B(?=(\d{3})+$)/gu, ',')}.${fraction.padEnd(2, '0')}`;
}
const elsewhereWords = (all) => all.length
    ? ` Not counted, because it is in another currency: ${all
        .slice(0, 5)
        .map((one) => `${one.name}, ${one.amount}`)
        .join('; ')}${all.length > 5 ? `; and ${String(all.length - 5)} more` : ''}.`
    : '';
/** CREDIT-LIMIT-2: what the yes to let a record through was given to: one name
 * for the figures as they were shown. It travels with the confirmed input. */
export const FIGURES_SEEN = 'figuresSeen';
/** Held, beside the reads, by who may be told every amount that counts: one that
 * is worked out from an agreed rate is withheld from others (EXT-FIELDS-1). */
export const CREDIT_AMOUNTS = 'creditLimit:amounts';
/** Whether a compiled move lets a record through although the limit is reached;
 * GOING-OUT-1: or although it is not paid. */
export const letsThroughCredit = (effect) => rows(effect, 'conditions').some((one) => (one.kind === 'creditLimit' || one.kind === 'billsPaid') &&
    one.otherwise === 'warn');
export const CREDIT_LIMIT_SENTENCES = Object.freeze({
    figures: (subject, f) => {
        const money = (value) => `${f.currency} ${value}`;
        const whose = f.customer ?? 'the customer';
        return `${f.over === null
            ? `${subject} is within the credit limit of ${whose}.`
            : `${subject} goes over the credit limit of ${whose}.`} Open invoices less payments and credits ${money(f.open)}, agreed and not billed ${money(f.agreed)}, ${subject} ${money(f.own)}: together ${money(f.together)}. The limit is ${money(f.limit)}${f.over === null ? '' : `, so ${money(f.over)} is over`}.${elsewhereWords(f.elsewhere)}`;
    },
    /** To a person who may not read everything that counts. */
    hidden: (subject) => `${subject} goes over the credit limit of its customer. You cannot see the figures. Ask somebody who may.`,
    /** Said to everybody: no figure and no name is in it. No yes passes it. */
    onHold: (subject) => `The customer of ${subject} is on credit hold, and nobody can let it through while the hold stands. Somebody who may change the customer takes it off with “Release credit hold” on the page of the customer.`,
    noCustomer: (subject, customer) => `${subject} names no ${customer}, so there is no credit limit to look at. Choose the ${customer} first.`,
    otherCurrency: (subject, own, limit) => limit === null
        ? `The credit limit of the customer has no currency, so ${subject} cannot be compared with it. Set the currency of the customer first.`
        : own === null
            ? `${subject} has no currency, so it cannot be compared with the credit limit, which is in ${limit}. Nothing is converted.`
            : `${subject} is in ${own} and the credit limit of the customer is in ${limit}. Nothing is converted, so they cannot be compared.`,
    /** `where` is null when it may not be told which record it is. */
    unknown: (subject, where, field) => where === null
        ? `Whether ${subject} is within the credit limit cannot be worked out: an amount that counts is not filled in. You cannot see which. Ask somebody who may.`
        : `Whether ${subject} is within the credit limit cannot be worked out: “${field}” is not filled in on ${where}.`,
    tooMany: (subject) => `Whether ${subject} is within the credit limit cannot be worked out: too many agreed records of this customer are not billed yet. Bill or close some of them first.`,
    /** The figures moved between the review and the yes. */
    changed: (subject, now) => `The figures of ${subject} are not the ones you confirmed. ${now ?? `${subject} is within the credit limit now, or its customer has none.`} Look at them and do it again.`,
    /** The yes to go over a limit is a yes to figures; who sees none gives none. */
    unseen: (subject) => `${subject} goes over the credit limit of its customer, and you cannot see the figures. Somebody who may see them has to let it through.`,
    unreviewed: (subject) => `${subject} can be let through only from its own page, where the figures are shown before you confirm.`,
    busy: (subject) => `Somebody is working on the same customer as ${subject} at this moment. Nothing was changed. Try again.`,
});
