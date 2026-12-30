/**
 * CROSS-RECORD-RULES S1 (design note §2): `guardMove`, a move that waits for
 * a linked record. The member is a Customize block with no runtime concept of
 * its own: it compiles to ONE X3 `formulaRules` guard bound to every active
 * move into the action's target state (X3 A3), TRUE-only, whose predicate is
 * "the record this one links to through `link` is in one of `states`" (a
 * one-hop lifecycle-state path operand, X3 A8). Only `linkedIn` is in S1;
 * `everyIn`, `noneIn` and `ownIn` are S2. SIGNED-MOVE-1 adds `signed`: the
 * move waits until the record's own signature slot is signed on a document
 * printed from the record as it is now. The guard reads the signature; it
 * never moves a record.
 *
 * The rule ID is derived once from the authored state at apply
 * (`<ns>:rule.custom_guard_<type>_<action>_<n>`), so a replay of the same chain
 * derives the same ID; the runtime recognises a guard this member wrote by that
 * prefix and only then names the blocking record (note §2.5, A8).
 */
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
import { clockedLines, LINE_HOURS_SENTENCES, } from './line-hours.js';
import { doneByOwnStep, isBookedType, isClockedType, lineAnswersOf, linkedStatesOf, MAX_MOVE_CONDITIONS, StockLeaves, takenBillingOf, takeOperationOf, } from '../../canonical-model/src/move-condition.js';
import { blockedStatesOf, mutualWaitUnchecked, stepDoes, } from '../../canonical-model/src/record-hold.js';
import { stateFieldIdOf, stockOfType, } from '../../canonical-model/src/record-fact.js';
import { z } from 'zod';
import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import { requiredFieldOfRule } from '../../canonical-model/src/formula-validation-bindings.js';
import { keptByPeople, stagesBehind, } from '../../canonical-model/src/record-stays.js';
import { directlyWrittenEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import { guardableMachineIds } from '../../compiler/src/workflows.js';
import { creditLimitOffer, } from '../../canonical-model/src/credit-limit.js';
import { applyCreditLimit, creditLimitSentence, CreditLimitRequirement, } from './credit-limit-draft.js';
import { billsPaidOffer, } from '../../canonical-model/src/bills-paid.js';
import { applyBillsPaid, billsPaidSentence, BillsPaidRequirement, } from './bills-paid-draft.js';
import { settleEditLimits } from './apply/document.js';
import { CountedRequirement, HasLineRequirement, LinkedActiveRequirement, LinkedHereRequirement, LinksAgreeRequirement, NoOtherRequirement, NumberGivenRequirement, TextGivenRequirement, recordFactCondition, recordFactOffers, recordFactSentence, staysSentence, } from './record-fact-draft.js';
import { asksMore, factAnchor, factOffers, linkedReader, WhenThen, whenThenPredicate, whenThenRefusal, whenThenSentence, whenThenWords, } from './when-then.js';
import { relationLabels } from './relation-labels.js';
import { noLongerWaitsWords, signedTermsWords } from './signed-terms.js';
import { localOf, namespaceOf, refusal, slug, } from './apply/shared.js';
const canonicalId = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);
export const GUARD_MOVE_REQUIREMENT_KINDS = ['linkedIn', 'signed'];
const signedRequirement = z.strictObject({
    kind: z.literal('signed'),
    /** An active signature slot (field ID) of the type itself. */
    field: canonicalId,
});
/** JOB-GAPS-276: a files field of the record holds a file, such as a photo. */
const filesRequirement = z.strictObject({
    kind: z.literal('filesGiven'),
    /** An active files field (field ID) of the type itself. */
    field: canonicalId,
});
export const GuardMovePatch = z.strictObject({
    kind: z.literal('guardMove'),
    /** The record type whose move is guarded. */
    entity: canonicalId,
    /** A declared move label of the type; every move into its target state is
     * bound, except by `textGiven` and `numberGiven`, which this one action asks
     * for. */
    action: label,
    requires: z.discriminatedUnion('kind', [
        z.strictObject({
            kind: z.literal('linkedIn'),
            /** A link (relation ID) from the type to a record type with stages. */
            link: canonicalId,
            /** Stage labels of the linked record type. */
            states: z.array(label).min(1).max(12),
            /** BOOKING-EDGES-1: a record that links to none may still move. */
            whenEmpty: z.literal('allow').optional(),
        }),
        /** BOOKING-EDGES-1: no booking of the record is held, confirmed or out. */
        z.strictObject({
            kind: z.literal('notBooked'),
            /** SELL-HOME-1: nor has anything else it now. */
            nobodyHas: z.literal(true).optional(),
            /** How its stock leaves then; only for a type that is also stock. */
            stockLeaves: StockLeaves.optional(),
        }),
        /** GREEN-TAG-1: lines of the record have one of the named answers. */
        z.strictObject({
            kind: z.literal('linesIn'),
            /** A line table of the type (the line's link to the record). */
            lines: canonicalId,
            /** A yes/no field of the lines: only the lines where it is yes. */
            when: canonicalId.optional(),
            /** A choice field of the lines, and the labels of the good answers. */
            field: canonicalId,
            answers: z.array(label).min(1).max(12),
            /** A record without any line may still move. */
            whenNone: z.literal('allow').optional(),
            /** EVERY-LINKED-1: and it stays so while the record is finished. */
            stays: z.literal(true).optional(),
        }),
        /** GREEN-TAG-1: everything the lines ask for was taken from stock. */
        z.strictObject({ kind: z.literal('partsTaken') }),
        /** GREEN-TAG-1: nobody is clocked in on the record. */
        z.strictObject({ kind: z.literal('clocksStopped') }),
        /** JOB-RIGHT-1: nothing taken is still out, or on no issued invoice. */
        z.strictObject({ kind: z.literal('partsBack') }),
        z.strictObject({ kind: z.literal('partsBilled') }),
        /** FACTS-1: the records that link here, and a count of the lines. */
        LinkedHereRequirement,
        CountedRequirement,
        /** FORM-GAPS-1: a text this one action asks for, such as a reason. */
        TextGivenRequirement,
        /** SMALL-GAPS-275: the linked record is still there; two links agree. */
        LinkedActiveRequirement,
        LinksAgreeRequirement,
        /** JOB-GAPS-276: a number such as a price, a line in a named list. */
        NumberGivenRequirement,
        HasLineRequirement,
        /** BILL-FIRST-1: no other record of the type says the same. */
        NoOtherRequirement,
        filesRequirement,
        /** FACTS-OF-DATES-1: "when “For” is “Customer”, “Customer” is filled in". */
        WhenThen.extend({ kind: z.literal('whenThen') }),
        /** CREDIT-LIMIT-2: the customer stays within the credit limit. */
        CreditLimitRequirement,
        /** GOING-OUT-1: what its bills owe is paid. */
        BillsPaidRequirement,
        signedRequirement,
    ]),
    /** BOOKING-EDGES-1: what happens otherwise; absent, the move is refused. */
    otherwise: z.enum(['refuse', 'warn']).optional(),
    /** The owner's own sentence; replaces the default (note §2.5). */
    message: z.string().trim().min(1).max(240).optional(),
});
/**
 * SIGNED-MOVE-1: the guard a change set may hold, so a design never goes live
 * with its signature slot and without the rule that waits for it. A move that
 * waits for a linked record keeps its own draft.
 */
export const SignedMoveMember = GuardMovePatch.extend({
    requires: signedRequirement,
});
/** The prefix of every rule ID this member derives (runtime marker). */
export const GUARD_MOVE_RULE_LOCAL_PREFIX = 'rule.custom_guard_';
const ref = (value) => String(value?.targetId);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function entityLabel(source, entityId) {
    return String(source.entities.find((e) => e.entityId === entityId)?.label ?? entityId);
}
function activeMachine(source, entityId) {
    return (source.stateMachines ?? []).find((m) => m.lifecycle !== 'retired' && ref(m.entity) === entityId);
}
/** The derived state field of a machine (`lifecycle.ts`). */
export function stateFieldOf(machineId) {
    const [namespace, local] = machineId.split(':');
    return `${String(namespace)}:derived_state_field.${String(local)}`;
}
/** "Done", "Done or Closed", "Open, Done or Closed". */
export function stagesInWords(labels) {
    return labels.length <= 1
        ? (labels[0] ?? '')
        : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)}`;
}
/** A move label as a verb phrase: "Start" -> "start". */
export function actionInWords(action) {
    return action.trim().toLowerCase();
}
/** Note §2.5 / A9: the sentence that names no record (also the empty link). */
export function guardMoveDefaultMessage(typeLabel, action, targetLabel, stateLabels) {
    return `${typeLabel} cannot ${actionInWords(action)} yet: it needs the linked ${targetLabel} to be ${stagesInWords(stateLabels)}.`;
}
/** Note §2.4: the preview sentence. */
export function guardMovePreview(typeLabel, actions, targetLabel, stateLabels) {
    const named = [...new Set(actions)];
    const moves = named.length <= 1
        ? (named[0] ?? '')
        : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`;
    return `${moves} on ${typeLabel} will be refused unless the linked ${targetLabel} is ${stagesInWords(stateLabels)}.`;
}
/** Note §2.4 / A9 / Q2: the empty cases in words, said on the form. */
export function guardMoveEmptyLinkSentence(action, targetLabel) {
    return `If no ${targetLabel} is linked, ${actionInWords(action)} is refused.`;
}
/** SIGNED-MOVE-1: the way out when an earlier version was signed. */
export const SIGNED_MOVE_WAY_OUT = 'If it was signed before the last change or move, void that signature, make a new PDF and ask again.';
/**
 * SIGNED-MOVE-1: the refusal, naming the action, who has to sign, and the way
 * out. Two very long names leave no room for the way out (240 characters).
 */
export function signedMoveDefaultMessage(action, signerLabel) {
    const waits = `${action.trim()} waits for the ${signerLabel.trim().toLowerCase()}'s signature on this version.`;
    const whole = `${waits} ${SIGNED_MOVE_WAY_OUT}`;
    return whole.length > 240 ? waits : whole;
}
/** SIGNED-MOVE-1: the preview and the reviewer's sentence. */
export function signedMovePreview(typeLabel, actions, slotLabel, signerLabel) {
    const named = [...new Set(actions)];
    const moves = named.length <= 1
        ? (named[0] ?? '')
        : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`;
    return `${moves} on ${typeLabel} will be refused until “${slotLabel}” is signed by the ${signerLabel.trim().toLowerCase()} on a document made from the record as it is then. A voided signature does not count. After a change to the record itself or to lines the document prints, or after another action on it, it must be signed again.`;
}
/** The files fields of a type that an action can need a file in. */
const filesOf = (source, entityId) => (source.documentFields ?? []).flatMap((field) => field.type === 'files' &&
    field.lifecycle !== 'retired' &&
    field.entityId === entityId
    ? [{ fieldId: String(field.fieldId), label: String(field.label) }]
    : []);
function guardable(source) {
    return guardableMachineIds(source);
}
/** A link from `entityId` the guard can read: one hop, to a type with stages and a get. */
function linkedLifecycles(source, entityId) {
    const companyOwned = (id) => source.entities.find((e) => e.entityId === id)?.companyOwnership ===
        'entityOwned';
    return (source.relations ?? []).flatMap((relation) => {
        if (relation.lifecycle === 'retired' ||
            relation.cardinality !== 'manyToOne' ||
            ref(relation.sourceEntity) !== entityId)
            return [];
        const targetEntityId = ref(relation.targetEntity);
        const machine = activeMachine(source, targetEntityId);
        if (!machine ||
            !source.entities.some((e) => e.entityId === targetEntityId && e.lifecycle !== 'retired'))
            return [];
        if ((companyOwned(targetEntityId) && !companyOwned(entityId)) ||
            !linkedReader(source, relation))
            return [];
        const relationId = String(relation.relationId);
        const targetLabel = entityLabel(source, targetEntityId);
        return [
            {
                link: relationId,
                label: `${targetLabel} (${(relationId.split(':relation.')[1] ?? relationId).replaceAll('_', ' ')})`,
                targetEntityId,
                targetLabel,
                states: machine.states.map((state) => ({
                    stateId: String(state.stateId),
                    label: String(state.label),
                })),
            },
        ];
    });
}
/** The active signature slots of a type, as a guard or a form names them. */
function signaturesOf(source, entityId) {
    return (source.documentFields ?? []).flatMap((field) => field.type === 'signature' &&
        field.lifecycle !== 'retired' &&
        field.entityId === entityId
        ? [
            {
                field: String(field.fieldId),
                label: String(field.label),
                signerLabel: String(field.signers?.[0]?.label ?? 'customer'),
            },
        ]
        : []);
}
function firstStateLabel(source, entityId) {
    const machine = activeMachine(source, entityId);
    return String((machine?.states ?? []).find((state) => state.stateId === ref(machine?.initialState))?.label ?? '');
}
function movesOf(source, entityId) {
    const machine = activeMachine(source, entityId);
    if (!machine || !guardable(source).has(String(machine.machineId)))
        return [];
    const states = machine.states;
    const stateLabel = (id) => String(states.find((s) => s.stateId === id)?.label ?? id);
    return (source.operations ?? []).flatMap((operation) => {
        const effect = operation.effect;
        if (operation.lifecycle === 'retired' ||
            effect?.kind !== 'transitionStateEffect')
            return [];
        const transition = machine.transitions.find((t) => t.transitionId === ref(effect.transition));
        return transition
            ? [
                {
                    operationId: String(operation.operationId),
                    label: String(transition.label),
                    to: stateLabel(ref(transition.toState)),
                },
            ]
            : [];
    });
}
/** Note §2.4: the catalog the screen form and the drafter choose from. */
export function guardMoveTargets(source) {
    let label;
    return source.entities.flatMap((entity) => {
        if (entity.lifecycle === 'retired')
            return [];
        const entityId = String(entity.entityId);
        const moves = movesOf(source, entityId);
        const links = moves.length ? linkedLifecycles(source, entityId) : [];
        const booked = isBookedType(source, entityId);
        const lineAnswers = (moves.length ? lineAnswersOf(source, entityId) : []).map((table) => canStay(source, table.lineEntityId)
            ? { ...table, stays: true }
            : table);
        const parts = takeOperationOf(source, entityId) !== null;
        const clocks = isClockedType(source, entityId);
        const partsBill = takenBillingOf(source, entityId).length > 0;
        const signatures = moves.length ? signaturesOf(source, entityId) : [];
        const files = moves.length ? filesOf(source, entityId) : [];
        const credit = moves.length ? creditLimitOffer(source, entityId) : null;
        const billsPaid = moves.length ? billsPaidOffer(source, entityId) : null;
        const facts = moves.length
            ? recordFactOffers(source, entityId, (type) => canStay(source, type))
            : {};
        const asked = moves.length
            ? factOffers(source, entityId, (label ??= relationLabels(source)))
            : null;
        return moves.length &&
            (links.length ||
                booked ||
                lineAnswers.length ||
                parts ||
                clocks ||
                Object.keys(facts).length ||
                credit ||
                billsPaid ||
                (asked && asksMore(asked)) ||
                files.length ||
                signatures.length)
            ? [
                {
                    entityId,
                    label: String(entity.label),
                    moves: signatures.length
                        ? moves.map((move) => ({
                            ...move,
                            signedTerms: signedTermsWords(source, entityId, [
                                move.operationId,
                            ]),
                        }))
                        : moves,
                    ...(booked
                        ? {
                            booked: true,
                            holders: holdersSentence(source, entityId),
                        }
                        : {}),
                    ...(booked && stockOfType(source.operations ?? [], entityId)
                        ? { stocked: true }
                        : {}),
                    ...(lineAnswers.length ? { lineAnswers } : {}),
                    ...(parts ? { parts: true } : {}),
                    ...(clocks ? { clocks: true } : {}),
                    ...(partsBill ? { partsBill: true } : {}),
                    ...(credit
                        ? {
                            creditLimit: {
                                ...credit,
                                stages: (activeMachine(source, entityId)?.states ?? []).map((state) => String(state.label)),
                            },
                        }
                        : {}),
                    ...(billsPaid ? { billsPaid } : {}),
                    linkedLifecycles: links,
                    ...facts,
                    ...(asked && asksMore(asked) ? { facts: asked } : {}),
                    ...(files.length ? { files } : {}),
                    ...(signatures.length ? { signatures } : {}),
                },
            ]
            : [];
    });
}
const invalid = (message) => refusal('CUSTOMIZE_GUARD_MOVE_INVALID', message);
/**
 * Apply (note §2.2, §2.3): resolve the labels, refuse in one sentence, and add
 * the compiled guard. The X3 binder still admits or refuses it at compile.
 */
export function applyGuardMove(authored, patch) {
    const source = authored;
    const typeLabel = entityLabel(source, patch.entity);
    const entity = source.entities.find((e) => e.entityId === patch.entity && e.lifecycle !== 'retired');
    if (!entity)
        return invalid(`There is no record type "${patch.entity}" to put a rule on.`);
    const machine = activeMachine(source, patch.entity);
    const transitions = (machine?.transitions ?? []);
    const transition = transitions.find((t) => same(String(t.label), patch.action));
    if (!machine || !transition)
        return invalid(`"${typeLabel}" has no action "${patch.action}". Its actions are: ${transitions.map((t) => String(t.label)).join(', ') || 'none'}.`);
    if (!guardable(source).has(String(machine.machineId)))
        return invalid(`"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`);
    const target = ref(transition.toState);
    const entering = new Set(transitions
        .filter((t) => ref(t.toState) === target)
        .map((t) => String(t.transitionId)));
    const bound = (source.operations ?? []).filter((operation) => operation.lifecycle !== 'retired' &&
        operation.effect?.kind === 'transitionStateEffect' &&
        entering.has(ref(operation.effect.transition)));
    const boundIds = bound.map((operation) => String(operation.operationId));
    // A10: a customer decision moves the record in SQL and runs no guard
    // (0127); the compiler refuses a guard on it (documents.ts:305-317).
    const decided = (source.customerLinks ?? []).some((link) => {
        const purpose = link.purpose;
        return (purpose?.kind === 'decide' &&
            [purpose.approveOperationId, purpose.declineOperationId].some((id) => boundIds.includes(String(id))));
    });
    if (decided)
        return invalid(`"${String(transition.label)}" on ${typeLabel} is decided by the customer, so it cannot wait for other records. Remove the customer decision first.`);
    if (!boundIds.length || boundIds.length > 16)
        return invalid(`"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`);
    const requires = patch.requires;
    if (requires.kind === 'signed') {
        // A warning lets the move go ahead, so it could never wait.
        if (patch.otherwise === 'warn')
            return invalid(`A warning cannot wait for a signature. Let "${String(transition.label)}" on ${typeLabel} be refused until it is signed.`);
        return applySignedMove(authored, patch, requires.field, {
            typeLabel,
            action: String(transition.label),
            target,
            boundIds,
        });
    }
    if (requires.kind === 'filesGiven') {
        const action = String(transition.label);
        const field = filesOf(source, patch.entity).find((one) => one.fieldId === requires.field);
        if (!field)
            return invalid(`${typeLabel} has no such place for files. Add a files field first.`);
        if (patch.otherwise === 'warn')
            return invalid(`“${action}” on ${typeLabel} either needs “${field.label}” or it does not. A warning cannot ask for it.`);
        if ((source.formulaRules ?? []).some((rule) => signedGuardField(rule) === field.fieldId &&
            rule.boundOperationIds.some((id) => boundIds.includes(id))))
            return invalid(`“${action}” on ${typeLabel} already needs “${field.label}”.`);
        addFieldGuard(authored, patch, action, boundIds, field.fieldId, patch.message ??
            `“${field.label}” is empty. Add a file there first, then press “${action}”.`);
        return null;
    }
    if (requires.kind === 'whenThen') {
        const action = String(transition.label);
        if (patch.otherwise === 'warn')
            return invalid(`“${action}” on ${typeLabel} either waits for this or it does not. A warning cannot ask for it.`);
        const rule = {
            ...(requires.when ? { when: requires.when } : {}),
            then: requires.then,
        };
        const offers = factOffers(source, patch.entity);
        const wrong = whenThenRefusal(offers, rule, 'action');
        if (wrong)
            return invalid(wrong);
        const words = whenThenWords(offers, rule);
        const message = patch.message ??
            `“${action}” waits: ${rule.when ? `${words[0].toLowerCase()}${words.slice(1)}` : words}`;
        if (message.length > 240)
            return invalid('Write your own shorter sentence: the names are too long for this one.');
        addGuardRule(authored, patch, action, {
            boundOperationIds: boundIds,
            message,
            fieldAnchors: [factAnchor(rule.then)],
            predicate: whenThenPredicate(offers, rule),
        });
        return null;
    }
    const otherwise = patch.otherwise ?? 'refuse';
    if (requires.kind === 'creditLimit') {
        if (otherwise === 'warn')
            return invalid(`The credit limit stops “${String(transition.label)}”. Name another action that lets a ${typeLabel} through instead of a warning everybody can pass.`);
        if (patch.message !== undefined)
            return invalid('This rule says what it found by itself; leave your own sentence empty.');
        const wrong = applyCreditLimit(source, machine, transition, requires);
        return wrong ? invalid(wrong) : null;
    }
    if (requires.kind === 'billsPaid') {
        if (otherwise === 'warn')
            return invalid(`“${String(transition.label)}” waits until the bills are paid. Name another action that lets a ${typeLabel} go unpaid instead of a warning everybody can pass.`);
        if (patch.message !== undefined)
            return invalid('This rule says what it found by itself; leave your own sentence empty.');
        const wrong = applyBillsPaid(source, machine, transition, requires);
        return wrong ? invalid(wrong) : null;
    }
    if (requires.kind !== 'linkedIn') {
        const condition = ownCondition(source, patch.entity, requires, otherwise, {
            action: String(transition.label),
            from: ref(transition.fromState),
            stage: String((machine.states ?? []).find((state) => state.stateId === ref(transition.fromState))?.label),
        });
        if (typeof condition === 'string')
            return invalid(condition);
        const loose = staysRefusal(source, typeLabel, machine, transition, condition);
        return loose
            ? invalid(loose)
            : addMoveCondition(source, machine, transition, condition, patch.message);
    }
    const link = linkedLifecycles(source, patch.entity).find((candidate) => candidate.link === requires.link);
    if (!link) {
        const relation = (source.relations ?? []).find((r) => r.relationId === requires.link &&
            ref(r.sourceEntity) === patch.entity &&
            r.lifecycle !== 'retired');
        const targetId = relation ? ref(relation.targetEntity) : null;
        return invalid(relation && targetId && activeMachine(source, targetId)
            ? `${entityLabel(source, targetId)} cannot be read here, so a move cannot wait for it.`
            : `${typeLabel} has no link "${requires.link}" to a record type with stages.`);
    }
    const stateIds = [];
    const stateLabels = [];
    for (const wanted of requires.states) {
        const state = link.states.find((s) => same(s.label, wanted));
        if (!state)
            return invalid(`${link.targetLabel} has no stage "${wanted}". Its stages are: ${link.states.map((s) => s.label).join(', ')}.`);
        if (stateIds.includes(state.stateId))
            continue;
        stateIds.push(state.stateId);
        stateLabels.push(state.label);
    }
    // BOOKING-EDGES-1: a warning, or a rule an empty link passes, is a
    // condition of the move; the rule that always refuses stays an X3 guard.
    if (requires.whenEmpty || patch.otherwise === 'warn') {
        if (!requires.whenEmpty)
            return invalid(`A warning looks at the linked ${link.targetLabel} only where there is one. Allow ${actionInWords(String(transition.label))} when none is linked.`);
        return addMoveCondition(source, machine, transition, {
            kind: 'linkedIn',
            relationId: link.link,
            stateIds,
            otherwise: patch.otherwise ?? 'refuse',
        }, patch.message);
    }
    const message = patch.message ??
        guardMoveDefaultMessage(typeLabel, String(transition.label), link.targetLabel, stateLabels);
    if (message.length > 240)
        return invalid('Choose fewer stages: the sentence would be too long.');
    const operand = {
        schemaVersion: VALIDATION_NODE_VERSION,
        kind: 'path',
        relationIds: [link.link],
        fieldId: stateFieldOf(String(activeMachine(source, link.targetEntityId).machineId)),
    };
    const comparisons = stateIds.map((stateId) => ({
        schemaVersion: VALIDATION_NODE_VERSION,
        kind: 'comparison',
        operator: 'equal',
        left: operand,
        right: {
            schemaVersion: VALIDATION_NODE_VERSION,
            kind: 'literal',
            scalar: { kind: 'text', value: stateId },
        },
    }));
    addGuardRule(authored, patch, String(transition.label), {
        boundOperationIds: boundIds,
        message,
        // X3 A8: a path-only guard anchors on the link it reads through.
        fieldAnchors: [link.link],
        predicate: comparisons.length === 1
            ? comparisons[0]
            : {
                schemaVersion: VALIDATION_NODE_VERSION,
                kind: 'any',
                terms: comparisons,
            },
    });
    return null;
}
/** A guard whose whole predicate is "this place of the record is filled". */
function addFieldGuard(authored, patch, action, boundOperationIds, field, message) {
    addGuardRule(authored, patch, action, {
        boundOperationIds,
        message,
        fieldAnchors: [field],
        predicate: {
            schemaVersion: VALIDATION_NODE_VERSION,
            kind: 'required',
            operand: {
                schemaVersion: VALIDATION_NODE_VERSION,
                kind: 'field',
                fieldId: field,
                select: 'value',
            },
        },
    });
}
/** Adds one TRUE-only guard under the next free derived rule ID. */
function addGuardRule(authored, patch, action, rule) {
    const namespace = namespaceOf(authored);
    const rules = (authored.formulaRules ?? []);
    const prefix = `${namespace}:${GUARD_MOVE_RULE_LOCAL_PREFIX}${localOf(patch.entity).replace(/^custom_/u, '')}_${slug(action)}_`;
    let n = 1;
    while (rules.some((rule) => rule.ruleId === `${prefix}${String(n)}`))
        n += 1;
    authored.formulaRules = [
        ...rules,
        {
            kind: 'validationRule',
            schemaVersion: VALIDATION_NODE_VERSION,
            ruleId: `${prefix}${String(n)}`,
            targetId: patch.entity,
            boundOperationIds: rule.boundOperationIds,
            trigger: {
                kind: 'afterDefaultsOrChangedFields',
                schemaVersion: VALIDATION_NODE_VERSION,
            },
            absence: {
                kind: 'validationThreeValued',
                schemaVersion: VALIDATION_NODE_VERSION,
            },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: rule.message,
            fieldAnchors: rule.fieldAnchors,
            predicate: rule.predicate,
        },
    ];
}
/**
 * SIGNED-MOVE-1: the guard whose whole predicate is "this slot is signed".
 * The record's edits stop with it in the state the move reaches and after it
 * (signed-terms.ts); the compiler checks that the move lands where the record
 * cannot be edited.
 */
function applySignedMove(authored, patch, field, move) {
    const source = authored;
    const { typeLabel, action } = move;
    const signatures = signaturesOf(source, patch.entity);
    const signature = signatures.find((slot) => slot.field === field);
    if (!signature)
        return invalid(signatures.length
            ? `${typeLabel} has no signature slot "${field}". Its signature slots are: ${signatures.map((slot) => slot.label).join(', ')}.`
            : `${typeLabel} has no signature slot, so a move cannot wait for a signature. Add one first.`);
    if ((source.formulaRules ?? []).some((rule) => signedGuardField(rule) === field &&
        rule.boundOperationIds.some((id) => move.boundIds.includes(id))))
        return invalid(`"${action}" on ${typeLabel} already waits for “${signature.label}”.`);
    if (move.target === ref(activeMachine(source, patch.entity)?.initialState))
        return invalid(`"${action}" returns ${typeLabel} to “${firstStateLabel(source, patch.entity)}”, where it can still be edited, so it cannot wait for a signature.`);
    const message = patch.message ?? signedMoveDefaultMessage(action, signature.signerLabel);
    addFieldGuard(authored, patch, action, move.boundIds, field, message);
    settleEditLimits(authored, patch.entity);
    return null;
}
/** EVERY-LINKED-1: whether only people make and move records of this type. */
const canStay = (source, entityId) => {
    try {
        return keptByPeople(source, entityId, guardable(source), directlyWrittenEntityIds(source));
    }
    catch {
        return false;
    }
};
function staysRefusal(source, type, machine, transition, condition) {
    if (!('stays' in condition) || !condition.stays)
        return null;
    const action = `"${String(transition.label)}" on ${type}`;
    if (condition.otherwise !== 'refuse')
        return `${action} only warns, so nothing can be kept so afterwards. Let it refuse, or leave that out.`;
    if (!stagesBehind(machine, transition).length)
        return `${action} leads to the first stage, so ${type} is not finished by it and nothing can be kept so afterwards.`;
    const from = (source.relations ?? []).find((r) => r.relationId === condition.relationId);
    const child = ref(from?.sourceEntity);
    return canStay(source, child)
        ? null
        : `${entityLabel(source, child)} records are also made or moved by the system or by a customer, so they cannot be kept so on a finished ${type}.`;
}
/** A condition on the record itself, or why it cannot be asked of this type. */
function ownCondition(source, entityId, requires, otherwise, move) {
    const type = entityLabel(source, entityId);
    switch (requires.kind) {
        case 'linkedHereIn':
        case 'countedInFull':
        case 'textGiven':
        case 'linkedActive':
        case 'linksAgree':
        case 'numberGiven':
        case 'hasLine':
        case 'noOther':
            return recordFactCondition(source, entityId, type, requires, otherwise, move);
        case 'notBooked':
            if (!isBookedType(source, entityId))
                return `No record books a ${type}, so it is never booked.`;
            if (requires.stockLeaves && !requires.nobodyHas)
                return `How the stock of a ${type} leaves is said only for an action that waits until nothing has it.`;
            if (requires.stockLeaves &&
                !stockOfType(source.operations ?? [], entityId))
                return `A ${type} is not stock here, so no slip takes it out of stock.`;
            return {
                kind: 'notBooked',
                ...(requires.nobodyHas ? { nobodyHas: true } : {}),
                ...(requires.stockLeaves ? { stockLeaves: requires.stockLeaves } : {}),
                otherwise,
            };
        case 'partsTaken':
            return takeOperationOf(source, entityId)
                ? { kind: 'partsTaken', otherwise }
                : `The lines of ${type} are not taken from stock.`;
        case 'partsBack':
            return takeOperationOf(source, entityId)
                ? { kind: 'partsBack', otherwise }
                : `The lines of ${type} are not taken from stock.`;
        case 'partsBilled':
            return takenBillingOf(source, entityId).length
                ? { kind: 'partsBilled', otherwise }
                : `No button of ${type} bills what was taken from stock.`;
        case 'clocksStopped':
            return isClockedType(source, entityId)
                ? { kind: 'clocksStopped', otherwise }
                : `Nobody clocks in on ${type}.`;
        case 'linesIn': {
            const table = lineAnswersOf(source, entityId).find((one) => one.relationId === requires.lines);
            const choice = table?.choices.find((c) => c.fieldId === requires.field);
            if (!table || !choice)
                return `${type} has no line table with that choice.`;
            if (requires.when &&
                !table.flags.some((flag) => flag.fieldId === requires.when))
                return `${table.label} has no such yes/no field.`;
            const values = [];
            for (const wanted of requires.answers) {
                const option = choice.options.find((o) => same(o.label, wanted));
                if (!option)
                    return `${choice.label} has no answer "${wanted}". Its answers are: ${choice.options.map((o) => o.label).join(', ')}.`;
                if (!values.includes(option.id))
                    values.push(option.id);
            }
            return {
                kind: 'linesIn',
                relationId: table.relationId,
                ...(requires.when ? { whenFieldId: requires.when } : {}),
                fieldId: choice.fieldId,
                values,
                ...(requires.whenNone ? { whenNone: requires.whenNone } : {}),
                ...(requires.stays ? { stays: requires.stays } : {}),
                otherwise,
            };
        }
    }
}
/** JOB-GAPS-276: the preview and the approver's sentence. */
export function filesGivenPreview(typeLabel, actions, fieldLabel) {
    const named = [...new Set(actions)];
    return `${named.length <= 1 ? (named[0] ?? '') : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`} on ${typeLabel} is refused while “${fieldLabel}” on the record holds no file. It is asked wherever the action is made: on the page, from a list or a board, as a step of another action, or by the assistant.`;
}
/** The slot or the files field a guard this member wrote waits for, or null
 * for any other rule. */
export function signedGuardField(rule) {
    return String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`)
        ? requiredFieldOfRule(rule)
        : null;
}
/** Which link or count a condition asks about, where it names one. */
const askedOf = (one) => one.kind === 'linksAgree'
    ? [one.relationId, one.theirRelationId, one.ownRelationId].join('|')
    : 'relationId' in one
        ? one.relationId
        : one.kind === 'countedInFull'
            ? one.measureId
            : one.kind === 'textGiven'
                ? one.fieldId
                : '';
/**
 * BOOKING-EDGES-1: writes the condition on every move into the same stage, as
 * the guard rule does. FORM-GAPS-1: a text is asked for by its own action
 * alone, so it is written on that one move. A move whose own linked step brings the linked record
 * into a wanted stage does not wait: the compiler decides that from the design
 * as it stands (`doneByOwnStep`), so the order of two changes never matters.
 */
function addMoveCondition(source, machine, transition, condition, message) {
    const entityId = ref(machine.entity);
    const typeLabel = entityLabel(source, entityId);
    if (message !== undefined)
        return invalid('This rule says what it found by itself; leave your own sentence empty.');
    const moves = (machine.transitions ?? []).filter((move) => condition.kind === 'textGiven'
        ? move === transition
        : ref(move.toState) === ref(transition.toState));
    for (const move of moves) {
        const had = (move.conditions ?? []);
        // SELL-HOME-1: the wider question takes the place of the older one, and
        // never makes a refusal a warning.
        const older = had.findIndex((one) => condition.kind === 'notBooked' &&
            condition.nobodyHas &&
            one.kind === 'notBooked' &&
            !one.nobodyHas &&
            (condition.otherwise === 'refuse' || one.otherwise === 'warn'));
        if (older >= 0) {
            move.conditions = had.with(older, condition);
            continue;
        }
        if (had.some((one) => one.kind === condition.kind && askedOf(one) === askedOf(condition)))
            return invalid(`"${String(move.label)}" on ${typeLabel} already looks at this.`);
        if (had.length >= MAX_MOVE_CONDITIONS)
            return invalid(`"${String(move.label)}" on ${typeLabel} already looks at ${String(MAX_MOVE_CONDITIONS)} things.`);
        move.conditions = [...had, condition];
    }
    return null;
}
/**
 * SELL-HOME-1: by which actions another record can have one of these, and which
 * actions move it and do not count, with the reason. Read from the steps alone,
 * by the same question the runtime asks (`stepDoes`), never from a name.
 */
export function holdersSentence(source, entityId) {
    const design = mergedSteps(source);
    const type = entityLabel(source, entityId);
    const machine = activeMachine(source, entityId);
    const moves = (machine?.transitions ?? []);
    const stage = (id) => String((machine?.states ?? []).find((state) => state.stateId === id)
        ?.label ?? id);
    const stopped = machine
        ? blockedStatesOf(source.operations ?? [], entityId, stateFieldIdOf(machine))
        : new Set();
    const counted = new Set();
    const not = new Set();
    const links = new Set();
    for (const own of design.stateMachines ?? []) {
        if (own.lifecycle === 'retired')
            continue;
        for (const move of (own.transitions ?? []))
            for (const step of stepsOfMove(design, move)) {
                const operation = (source.operations ?? []).find((one) => one.operationId === step.operationId);
                const moved = step.operationKind === 'move' && operation?.lifecycle !== 'retired'
                    ? moves.find((one) => one.transitionId ===
                        ref(operation?.effect?.transition))
                    : undefined;
                if (!moved)
                    continue;
                const [from, to] = [ref(moved.fromState), ref(moved.toState)];
                const does = stepDoes({ from, to, keeps: step.keeps, asked: step.rule !== undefined }, move.cancels === true, stopped);
                const action = `“${String(move.label)}” on ${entityLabel(source, ref(own.entity))}`;
                if (does === 'keeps')
                    counted.add(action);
                else if (does === 'other')
                    not.add(`${action}, because neither “${stage(from)}” nor “${stage(to)}” stops bookings`);
                else if (does === 'asked' && stopped.has(to))
                    not.add(`${action}, because a company rule decides about it`);
                if (does === 'keeps' || does === 'lets')
                    links.add(String(step.relationId));
            }
    }
    // A record an action opens takes over what the first one had (`holdLinks`).
    for (let grown = links.size > 0; grown;) {
        grown = false;
        for (const { lifecycle, opens, label: action } of source.operations ?? []) {
            const { entityId: opened, header } = (opens ?? {});
            if (lifecycle === 'retired' || !opened)
                continue;
            for (const { from, to } of header ?? [])
                if (links.has(from)) {
                    counted.add(`a ${entityLabel(source, opened)} record that “${String(action)}” opens`);
                    if (links.has(to))
                        continue;
                    links.add(to);
                    grown = true;
                }
        }
    }
    return [
        counted.size
            ? `Beside a booking, these count as having a ${type}: ${[...counted].sort().join('; ')}.`
            : `Only bookings are looked at: no action of another record takes a ${type} into a stage that stops bookings.`,
        ...(not.size ? [`These do not count: ${[...not].sort().join('; ')}.`] : []),
        `A record that only links to a ${type} does not count either; a rule that waits for the records that link to it looks at those.`,
    ].join(' ');
}
/** SELL-HOME-1: the stages these actions lead to in which it can be booked. */
function stillBookable(source, entityId, actions) {
    const machine = activeMachine(source, entityId);
    if (!machine)
        return [];
    const stopped = blockedStatesOf(source.operations ?? [], entityId, stateFieldIdOf(machine));
    const states = (machine.states ?? []);
    const to = new Set((machine.transitions ?? [])
        .filter((move) => actions.includes(String(move.label)))
        .map((move) => ref(move.toState)));
    return states
        .filter(({ stateId }) => to.has(String(stateId)) && !stopped.has(String(stateId)))
        .map(({ label: stage }) => String(stage));
}
/** The sentence the form, the assistant and the approver read. */
export function moveConditionSentence(source, entityId, actions, condition, 
/** Actions that bring the linked record there with their own step. */
itself = []) {
    const type = entityLabel(source, entityId);
    const both = (labels) => labels.length <= 1
        ? (labels[0] ?? '')
        : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
    const moves = both(actions);
    if (condition.kind === 'creditLimit')
        return creditLimitSentence(source, entityId, actions, condition);
    if (condition.kind === 'billsPaid')
        return billsPaidSentence(source, entityId, actions, condition);
    const ends = condition.otherwise === 'warn'
        ? 'warns the person, who may still confirm,'
        : 'is refused';
    if (condition.kind === 'linkedHereIn' ||
        condition.kind === 'countedInFull' ||
        condition.kind === 'textGiven' ||
        condition.kind === 'linkedActive' ||
        condition.kind === 'linksAgree' ||
        condition.kind === 'hasLine' ||
        condition.kind === 'noOther')
        return recordFactSentence(source, entityId, type, moves, condition);
    if (condition.kind === 'notBooked') {
        if (!condition.nobodyHas)
            return `${moves} on ${type} ${ends} while the ${type} is booked (held, confirmed or handed over).`;
        return [
            `${moves} on ${type} ${ends} while a ${type} is booked (held, confirmed or handed over) or anything else has it. Each is named with its day, only to a person who may read it. A booking of any one of a kind is not looked at.`,
            holdersSentence(source, entityId),
            ...(stockOfType(source.operations ?? [], entityId)
                ? [
                    condition.stockLeaves
                        ? `This takes nothing out of stock. Before the yes the person reads that, and which slip does: ${condition.stockLeaves === 'sale' ? 'that of the sale' : 'a stock adjustment'}.`
                        : 'This takes nothing out of stock, and it is not said by which slip the stock leaves, so the person reads nothing about stock.',
                ]
                : []),
            ...stillBookable(source, entityId, actions).map((stage) => `A ${type} in “${stage}” can still be booked: that stage does not stop bookings.`),
        ].join(' ');
    }
    if (condition.kind === 'partsTaken')
        return `${moves} on ${type} ${ends} while its lines ask for parts not yet taken from stock, or hold parts to put back.`;
    if (condition.kind === 'partsBack')
        return `${moves} on ${type} ${ends} while something taken from stock for its lines is not put back, or a slip waits. The parts are named with their value to a person who may read them.`;
    if (condition.kind === 'partsBilled')
        return `${moves} on ${type} ${ends} while something taken from stock for its lines, and not put back, is on no issued invoice, or a slip waits. A draft invoice does not count. The parts are named with their value to a person who may read them.`;
    if (condition.kind === 'clocksStopped')
        return [
            `${moves} on ${type} ${ends} while anybody is clocked in on it.`,
            ...clockedLines(source)
                .filter((lines) => lines.parent.entityId === entityId)
                .map((lines) => LINE_HOURS_SENTENCES.asked(lines.label, type)),
        ].join(' ');
    if (condition.kind === 'linesIn') {
        const table = lineAnswersOf(source, entityId).find((one) => one.relationId === condition.relationId);
        const choice = table?.choices.find((c) => c.fieldId === condition.fieldId);
        const flag = table?.flags.find((f) => f.fieldId === condition.whenFieldId);
        const answers = condition.values.map((value) => choice?.options.find((o) => o.id === value)?.label ?? value);
        return `${moves} on ${type} ${ends} while a line of ${table?.label ?? 'its lines'}${flag ? ` marked ${flag.label}` : ''} has no ${choice?.label ?? 'answer'}, or one other than ${stagesInWords(answers)}. The lines are named. A ${type} without any line ${condition.whenNone ? 'is not affected' : `${ends} too`}.${condition.stays ? ` ${staysSentence(type, table?.label ?? 'its lines')}` : ''}`;
    }
    const relation = (source.relations ?? []).find((r) => r.relationId === condition.relationId);
    const targetId = ref(relation?.targetEntity);
    const states = (activeMachine(source, targetId)?.states ?? []);
    const linked = entityLabel(source, targetId);
    const wanted = stagesInWords(condition.stateIds.map((id) => String(states.find((s) => s.stateId === id)?.label ?? id)));
    return [
        ...(actions.length
            ? [
                `${moves} on ${type} ${ends} while the linked ${linked} is not ${wanted}. A ${type} that links to none is not affected.`,
            ]
            : []),
        ...(itself.length
            ? [
                `${both(itself)} on ${type} does not wait: its own linked step makes the ${linked} ${wanted}, unless another record still holds it. If that step is taken off, it waits too.`,
            ]
            : []),
    ].join(' ');
}
/** FACTS-1: said to the approver, never left out. */
export const MUTUAL_WAIT_UNCHECKED = 'Not checked: whether actions of these record types could wait for each other for good. There are too many rules and linked steps between them to follow. Try each action once with two open records before you rely on it.';
/** The conditions a change adds or takes off, in words (render.ts). */
export function moveConditionLines(from, to) {
    const listed = (source) => {
        const found = new Map();
        for (const machine of source.stateMachines ?? [])
            if (machine.lifecycle !== 'retired')
                for (const move of (machine.transitions ?? []))
                    for (const condition of (move.conditions ??
                        [])) {
                        const entityId = ref(machine.entity);
                        const key = JSON.stringify([
                            entityId,
                            ref(move.toState),
                            condition,
                        ]);
                        const one = found.get(key) ?? {
                            entityId,
                            actions: [],
                            itself: [],
                            condition,
                        };
                        (doneByOwnStep(source, move, condition)
                            ? one.itself
                            : one.actions).push(String(move.label));
                        found.set(key, one);
                    }
        return found;
    };
    /** EVERY-LINKED-1: an action into the same stage that does not look. */
    const roundabout = (source, one, key) => {
        if (!('stays' in one.condition) || !one.condition.stays)
            return '';
        const [, end] = JSON.parse(key);
        const others = (activeMachine(source, one.entityId)?.transitions ?? []).filter((move) => ref(move.toState) === end &&
            !(move.conditions ?? []).some((c) => JSON.stringify(c) === JSON.stringify(one.condition)));
        return others.length
            ? ` ${others.map((move) => `“${String(move.label)}”`).join(' and ')} on ${entityLabel(source, one.entityId)} leads to the same stage and does not look, so an unfinished one can still stand there.`
            : '';
    };
    const before = listed(from);
    const said = (one) => JSON.stringify([one?.actions, one?.itself]);
    /** FACTS-1: a rule or a linked step changed, and there are too many. */
    const waits = (source) => {
        const design = mergedSteps(source);
        return JSON.stringify((design.stateMachines ?? [])
            .filter((machine) => machine.lifecycle !== 'retired')
            .flatMap((machine) => (machine.transitions ?? []).map((move) => [
            move.transitionId,
            move.conditions ?? [],
            stepsOfMove(design, move),
        ])));
    };
    const unchecked = waits(from) !== waits(to) && mutualWaitUnchecked(to)
        ? [MUTUAL_WAIT_UNCHECKED]
        : [];
    const lines = [...listed(to)].flatMap(([key, one]) => said(before.get(key)) === said(one) &&
        roundabout(from, one, key) === roundabout(to, one, key)
        ? []
        : [
            moveConditionSentence(to, one.entityId, one.actions, one.condition, one.itself) + roundabout(to, one, key),
        ]);
    return [...lines, ...unchecked];
}
/**
 * The shape of a guard this member wrote, read back from a compiled rule (the
 * preview, and the runtime that names the blocking record): one link, one
 * target state field, the wanted state IDs. Anything else is not ours.
 */
export function linkedInGuardShape(rule) {
    if (!String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`))
        return null;
    return linkedStatesOf(rule.predicate);
}
/** The labels of the moves a rule holds, in the order of the lifecycle. */
function guardedActions(definition, rule) {
    const own = activeMachine(definition, rule.targetId);
    const order = (own?.transitions ?? []).map((t) => String(t.transitionId));
    const transitionOf = (operationId) => ref((definition.operations ?? []).find((o) => o.operationId === operationId)
        ?.effect?.transition);
    return [...rule.boundOperationIds]
        .sort((a, b) => order.indexOf(transitionOf(a)) - order.indexOf(transitionOf(b)))
        .map((operationId) => {
        const operation = (definition.operations ?? []).find((o) => o.operationId === operationId);
        const transition = (own?.transitions ?? []).find((t) => t.transitionId ===
            ref(operation?.effect?.transition));
        return String(transition?.label ?? operation?.label ?? operationId);
    });
}
/** A compiled signature guard that is taken off, in words (render.ts). */
export function signedGuardRemovedSentence(definition, rule) {
    const signed = signedGuardField(rule);
    const slot = signaturesOf(definition, rule.targetId).find(({ field }) => field === signed);
    return slot
        ? noLongerWaitsWords(entityLabel(definition, rule.targetId), guardedActions(definition, rule), slot.label)
        : null;
}
/** The preview of a compiled guard this member wrote (render.ts). */
export function guardMoveRuleSentence(definition, rule) {
    const shape = linkedInGuardShape(rule);
    const signed = signedGuardField(rule);
    const actions = guardedActions(definition, rule);
    if (!shape && !signed) {
        // FACTS-OF-DATES-1: a rule of "When …, then …" before an action.
        const words = String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`)
            ? whenThenSentence(definition, rule.targetId, rule.predicate)
            : null;
        return words
            ? `${stagesInWords(actions).replace(/ or ([^,]*)$/u, ' and $1')} on ${entityLabel(definition, rule.targetId)} is refused unless this holds: ${words}`
            : null;
    }
    if (!shape) {
        const slot = signaturesOf(definition, rule.targetId).find(({ field }) => field === signed);
        if (!slot) {
            const files = filesOf(definition, rule.targetId).find(({ fieldId }) => fieldId === signed);
            return files
                ? filesGivenPreview(entityLabel(definition, rule.targetId), actions, files.label)
                : null;
        }
        const typeLabel = entityLabel(definition, rule.targetId);
        return signedMovePreview(typeLabel, actions, slot.label, slot.signerLabel);
    }
    const relation = (definition.relations ?? []).find((r) => r.relationId === shape.relationId);
    if (!relation)
        return null;
    const targetId = ref(relation.targetEntity);
    const machine = activeMachine(definition, targetId);
    const states = (machine?.states ?? []);
    const labelOfState = (id) => String(states.find((s) => s.stateId === id)?.label ?? id);
    return `${guardMovePreview(entityLabel(definition, rule.targetId), actions, entityLabel(definition, targetId), shape.stateIds.map(labelOfState))} ${guardMoveEmptyLinkSentence(actions[0] ?? '', entityLabel(definition, targetId))}`;
}
