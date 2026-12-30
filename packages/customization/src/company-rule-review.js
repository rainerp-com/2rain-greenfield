import { relationLabels } from './relation-labels.js';
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
import { isCompanyRule } from '../../canonical-model/src/logic-block.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { codeLines, describedLines, visible } from './logic-block-review.js';
import { stepEdge } from './linked-step.js';
import { ruleDecides, storedStepPlace, } from './step-list-words.js';
const refOf = (value) => value?.targetId;
const both = (words) => words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const named = (labels) => both(labels.map((label) => `“${visible(label)}”`));
/** 2510 with one decimal place is 251, and 2505 is 250.5. */
function figure(value, places) {
    if (value === null)
        return 'empty';
    if (typeof value === 'boolean')
        return value ? 'yes' : 'no';
    if (typeof value !== 'number' || !places)
        return typeof value === 'string' ? visible(value) : String(value);
    const digits = String(Math.abs(value)).padStart(places + 1, '0');
    const fraction = digits.slice(-places).replace(/0+$/u, '');
    return `${value < 0 ? '-' : ''}${digits.slice(0, -places)}${fraction ? `.${fraction}` : ''}`;
}
function actionOf(design, use) {
    for (const machine of design.stateMachines ?? [])
        for (const transition of (machine.transitions ?? []))
            if (transition.transitionId === use.proposes.transitionId)
                return { machine, transition };
    return null;
}
function useLines(from, to, block, use) {
    const found = actionOf(to, use);
    if (!found)
        return [];
    const { machine, transition } = found;
    const label = (rows, key, id) => String(rows?.find((row) => row[key] === id)?.label ?? id);
    const type = label(to.entities, 'entityId', use.entityId);
    const action = String(transition.label);
    const steps = stepsOfMove(to, transition);
    const place = (step) => storedStepPlace(to, use.entityId, step, steps);
    const mine = steps.filter((step) => step.rule?.logicBlockId === block.logicBlockId);
    const reads = use.inputs.map(({ port, fieldId, decimals, link }) => ({
        port,
        // FACTS-OF-DATES-1: a link is asked only whether it is filled in.
        label: link
            ? `whether ${relationLabels(to)(fieldId)} is filled in`
            : label(to.fields, 'fieldId', fieldId),
        places: decimals ?? 0,
    }));
    const presses = (to.operations ?? [])
        .filter((op) => op.lifecycle !== 'retired' &&
        refOf(op.effect?.transition) ===
            transition.transitionId)
        .map((op) => String(op.operationId));
    // What the move of a linked record brings with it, for the approver of the
    // rule and of a later change to that move alike: the line changes with it.
    const moved = mine.flatMap((step) => {
        if (step.operationKind !== 'move')
            return [];
        const edge = stepEdge(to, step.operationId);
        const relation = to.relations?.find((row) => row.relationId === step.relationId);
        const target = label(to.entities, 'entityId', refOf(relation?.targetEntity));
        const id = refOf((to.operations ?? []).find((op) => op.operationId === step.operationId)
            ?.effect?.transition);
        const asked = (to.stateMachines ?? [])
            .flatMap((one) => (one.transitions ?? []))
            .find((one) => one.transitionId === id);
        const own = Array.isArray(asked?.conditions) ? asked.conditions.length : 0;
        return [
            ...(own
                ? [
                    `“${String(asked.label)}” on the ${target} has ${own === 1 ? 'a rule' : `${String(own)} rules`} of its own. When one of them refuses it, “${action}” does not happen either.`,
                ]
                : []),
            ...(edge && (edge.stopped.has(edge.from) || edge.stopped.has(edge.to))
                ? [
                    `After “${String(asked?.label)}” the ${type} does not have the ${target}: anybody who may moves the ${target} on.`,
                ]
                : []),
        ];
    });
    const old = actionOf(from, use);
    const newlyRead = !old || !stepsOfMove(from, old.transition).length;
    const workflows = newlyRead
        ? (to.workflows ?? []).filter((workflow) => workflow.grants.operations.some((one) => presses.includes(one)))
        : [];
    const elsewhere = (machine.transitions ?? []).filter((other) => other.transitionId !== transition.transitionId &&
        refOf(other.toState) === refOf(transition.toState));
    return [
        `It runs when a person presses “${action}” on a ${type}, and at no other time: not on a save, not on a timer, and not for a workflow, an import or the assistant.`,
        `It can ask for ${mine.length === 1 ? 'this step' : 'these steps'} and no others: ${mine.map((step, at) => `${String(at + 1)}. ${place(step)}`).join('; ')}.`,
        ...(steps.length > mine.length
            ? [
                `“${action}” does its steps in this order: ${steps.map((step, at) => `${String(at + 1)}. ${place(step)}${ruleDecides(to, step)}`).join('; ')}.`,
            ]
            : []),
        `It reads only ${named(reads.map((one) => one.label))} of the ${type}, as stored.`,
        `The person reads the exact steps and figures and says yes or no. The steps then happen under that person’s own rights, all of them or none. If a step it asks for is refused, “${action}” does not happen either.`,
        `If one of these fields is empty and the rule needs it, “${action}” waits until it is filled in. If the rule itself cannot be worked out, the person is told so and may go on with “${action}” without its steps; the history says so.`,
        ...moved,
        ...(workflows.length
            ? [
                `From now on “${action}” is refused to ${workflows.length === 1 ? 'the workflow' : 'the workflows'} ${named(workflows.map(({ workflowId }) => workflowId))}, because a person must read the steps.`,
            ]
            : []),
        ...(elsewhere.length
            ? [
                `${named(elsewhere.map((other) => String(other.label)))} ${elsewhere.length === 1 ? 'leads' : 'lead'} to the same stage, and the rule does not run there.`,
            ]
            : []),
        ...block.examples.map((example) => {
            const asked = mine.filter((step) => example.output[step.rule.port] === true);
            return `Example “${visible(example.label)}”: ${reads.map((one) => `${visible(one.label)} ${figure(example.input[one.port], one.places)}`).join(', ')}: ${asked.length ? `asks for ${both(asked.map(place))}` : 'nothing to add'}.`;
        }),
    ];
}
/** The lines for every rule this change adds, changes or takes off. */
export function companyRuleReviewLines(from, to) {
    const [before, after] = [mergedSteps(from), mergedSteps(to)];
    const rulesOf = (design) => (design.logicBlocks ?? []).filter(isCompanyRule);
    const lines = [];
    for (const block of rulesOf(after)) {
        const previous = rulesOf(before).find(({ logicBlockId }) => logicBlockId === block.logicBlockId);
        const told = block.uses.flatMap((use) => useLines(before, after, block, use));
        // The rule may stand as it was while the action, or a name it reads, moves.
        if (previous &&
            canonicalize(previous) === canonicalize(block) &&
            canonicalize(told) ===
                canonicalize(previous.uses.flatMap((use) => useLines(before, before, previous, use))))
            continue;
        lines.push(`${previous ? 'Updates' : 'Adds'} company rule “${visible(block.label)}” (${block.logicBlockId}), for this application only.`, ...describedLines(block), ...told, 'It cannot post, issue, approve or act by itself; it only answers yes or no to the steps above, and every example must pass again at approval and at every update of the platform.', ...codeLines(block));
    }
    for (const block of rulesOf(before))
        if (!rulesOf(after).some(({ logicBlockId }) => logicBlockId === block.logicBlockId))
            lines.push(`Takes off company rule “${visible(block.label)}” (${block.logicBlockId}): ${block
                .uses.map((use) => {
                const found = actionOf(before, use);
                return `“${String(found?.transition.label ?? 'its action')}” no longer asks for its steps`;
            })
                .join(', and ')}. Records it already moved or made stay as they are.`);
    return lines;
}
