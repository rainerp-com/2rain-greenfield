import { canonicalize, normalizeApplicationPackage, } from '@north-star/canonical-model';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import { lineStockApprovalProblem } from '../../canonical-model/src/line-stock.js';
import { approvalAmountChoices, } from '../../canonical-model/src/approval-amount.js';
import { LINE_LIMIT_AMOUNT, LINE_LIMIT_PERCENT, lineLimitOffers, unitsStand, } from '../../canonical-model/src/approval-lines.js';
import { issueOperations } from '../../canonical-model/src/move-approval.js';
import { APPROVAL_LIMIT } from '../../canonical-model/src/schemas.js';
import { slug } from '../../canonical-model/src/record-field.js';
import { moveApprovalProblem, newNamedApproverProblem, } from '../../compiler/src/move-approvals.js';
import { applyCustomizationPatches } from './apply.js';
import { parseCustomizationPatch, } from './patch.js';
import { plainWords } from './refused-words.js';
import { approvalSentences } from './render.js';
import { lineStockChangeSentences, lineStockEditTargets, } from './line-stock-edit-draft.js';
/**
 * The record types with a lifecycle of their own and the moves a person
 * presses on them. A move whose label another move of the record shares is
 * left out: a change names a move by its label, so it could reach the other.
 */
export function moveApprovalTargets(definition) {
    const source = definition;
    const lines = new Set(source.relations
        .filter((relation) => relation.lifecycle !== 'retired' &&
        relation.ownership === 'parentScopedChild')
        .map((relation) => relation.sourceEntity.targetId));
    const pressed = new Set(source.operations.flatMap(({ lifecycle, effect }) => lifecycle !== 'retired' &&
        effect.kind === 'transitionStateEffect' &&
        effect.transition
        ? [effect.transition.targetId]
        : []));
    // BILL-CONTROL-1: Issue of a document is pressed too; the books make it.
    for (const transitionId of issueOperations(definition).keys())
        pressed.add(transitionId);
    return (source.stateMachines ?? [])
        .flatMap((machine) => {
        const entity = machine.entity.targetId;
        const type = source.entities.find((one) => one.entityId === entity);
        const read = recordReadQuery(source, entity);
        if (machine.lifecycle === 'retired' ||
            !type ||
            type.lifecycle === 'retired' ||
            lines.has(entity) ||
            !read)
            return [];
        const uses = new Map();
        for (const { label } of machine.transitions)
            uses.set(slug(label), (uses.get(slug(label)) ?? 0) + 1);
        const moves = machine.transitions
            .filter(({ transitionId, label }) => pressed.has(transitionId) && uses.get(slug(label)) === 1)
            .map(({ label, approval }) => ({
            action: label,
            ...(approval && {
                approval: {
                    ...(approval.approver && { roleKey: approval.approver.roleKey }),
                    requesterMayDecide: approval.requesterMayDecide === true,
                    ...(approval.steps && { byAmount: true }),
                    ...(approval.lines !== undefined && { byLines: true }),
                },
            }),
        }));
        const amounts = approvalAmountChoices(definition, entity).map((choice) => ({
            ...choice,
            label: choice.fieldId === undefined
                ? 'Total with taxes and charges'
                : amountLabel(definition, choice.fieldId),
        }));
        const compared = lineLimitOffers(definition, entity);
        return moves.length
            ? [
                {
                    entity,
                    label: type.label,
                    queryId: read.queryId,
                    moves,
                    ...(amounts.length && { amounts }),
                    ...(compared.length && { lines: compared }),
                },
            ]
            : [];
    })
        .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}
/** What the pages call an amount or a total of a record. */
function amountLabel(definition, fieldId) {
    const from = definition;
    const label = String([from.fields, from.rollups, from.derivedTotals]
        .flatMap((all) => all ?? [])
        .find((one) => one.fieldId === fieldId)?.label ?? fieldId);
    // The figure is written at Issue; before that it is what the lines add up to.
    return from.openItems?.some((one) => one.subtotalFieldId === fieldId && one.lines)
        ? `${label}, what its lines add up to before tax`
        : label;
}
/** The one change these settings are: the member the AI drafter also writes. */
export function draftMoveApproval(choice) {
    return {
        kind: 'requireApproval',
        entity: choice.entity,
        action: choice.action,
        ...(choice.required
            ? {
                ...(choice.requesterMayDecide && { requesterMayDecide: true }),
                ...(choice.roleKey !== undefined && {
                    approver: { kind: 'role', roleKey: choice.roleKey },
                }),
                ...(choice.byAmount && {
                    amount: {
                        ...(choice.byAmount.fieldId !== undefined && {
                            fieldId: choice.byAmount.fieldId,
                        }),
                        ...(choice.byAmount.currencyCode !== undefined && {
                            currencyCode: choice.byAmount.currencyCode,
                        }),
                    },
                    steps: choice.byAmount.steps,
                }),
                ...(choice.byLines && {
                    lines: {
                        relationId: choice.byLines.relationId,
                        checks: choice.byLines.checks,
                        approver: choice.byLines.approver,
                    },
                }),
            }
            : { required: false }),
    };
}
/**
 * APPROVAL-FORM-2 (review finding S2): one approval has one spelling. What a
 * setting means when it is left out is never recorded, whoever wrote the
 * draft: two spellings compile to one release, and a release two saved changes
 * name can be sent for review by neither.
 */
export function recordedApprovals(patch) {
    const one = (member) => {
        if (member.kind !== 'requireApproval')
            return member;
        const { required, requesterMayDecide, ...rest } = member;
        return {
            ...rest,
            ...(required === false && { required }),
            ...(requesterMayDecide === true && { requesterMayDecide }),
        };
    };
    return patch.kind === 'changeSet'
        ? { ...patch, patches: patch.patches.map(one) }
        : one(patch);
}
/**
 * The same approval as drafts from before that rule stored it, with the
 * asker's default written out; undefined where there is no such spelling.
 */
export function olderApprovalSpelling(patch) {
    return patch.kind === 'requireApproval' &&
        patch.requesterMayDecide === undefined
        ? { ...patch, requesterMayDecide: false }
        : undefined;
}
/** Whether a stored change is this one, in the older spelling too. */
export function storedAs(change, stored) {
    const bytes = canonicalize(stored);
    const older = olderApprovalSpelling(change);
    return (canonicalize(change) === bytes ||
        (older !== undefined && canonicalize(older) === bytes));
}
/** The settings a saved change stores, or undefined when it is another change. */
export function savedMoveApproval(change) {
    const parsed = parseCustomizationPatch(change);
    if (parsed.status !== 'parsed')
        return undefined;
    const members = parsed.patch.kind === 'changeSet' ? parsed.patch.patches : [parsed.patch];
    const [patch, takes, ...more] = members;
    if (patch?.kind !== 'requireApproval' || more.length)
        return undefined;
    // Edits, and values the asker enters for review, are not on this form.
    if (patch.action === undefined || patch.argumentFields)
        return undefined;
    if (takes &&
        (takes.kind !== 'extendLifecycle' ||
            takes.entity !== patch.entity ||
            !takes.stock?.takeIn ||
            takes.stock.moves))
        return undefined;
    return {
        entity: patch.entity,
        action: patch.action,
        required: patch.required !== false,
        ...(patch.approver && { roleKey: patch.approver.roleKey }),
        requesterMayDecide: patch.requesterMayDecide === true,
        ...(patch.steps && {
            byAmount: {
                of: patch.entity,
                ...(patch.amount?.fieldId && { fieldId: patch.amount.fieldId }),
                ...(patch.amount?.currencyCode && {
                    currencyCode: patch.amount.currencyCode,
                }),
                steps: patch.steps,
            },
        }),
        ...(patch.lines && { byLines: { of: patch.entity, ...patch.lines } }),
        ...(takes?.kind === 'extendLifecycle' && {
            stock: {
                takeIn: takes.stock.takeIn,
                early: takes.stock.beforeApproval?.take ?? [],
            },
        }),
    };
}
/** The one lines table of a record that takes stock, with this approval on. */
function stockUnder(authored, choice) {
    const { entity, action, required, requesterMayDecide } = choice;
    const parsed = parseCustomizationPatch(draftMoveApproval({ entity, action, required, requesterMayDecide }));
    if (!required || parsed.status !== 'parsed')
        return undefined;
    const applied = applyCustomizationPatches(authored, [parsed.patch]);
    if (applied.status !== 'applied')
        return undefined;
    const takes = lineStockEditTargets(applied.authored).filter((t) => t.recordType === entity);
    return takes.length === 1
        ? {
            takes: takes[0],
            open: lineStockApprovalProblem(applied.authored, entity) !== undefined,
        }
        : undefined;
}
/**
 * PAIRS-FIX-1: in which stages Take works, asked where the approval is set.
 * Undefined when nothing is open: the record takes no stock, or its answer
 * already fits the approval.
 */
export function moveApprovalStockQuestion(authored, choice) {
    const under = stockUnder(authored, choice);
    if (!under?.open)
        return undefined;
    const { label, states } = under.takes;
    return {
        label,
        stages: states.map((state) => ({
            label: state.label,
            approved: state.approved,
        })),
    };
}
/** Ten ordered, six and six billed is over by two: a quantity counts together
 * unless somebody says otherwise. Two prices are never added up. */
function countedAsUsual(definition, choice) {
    if (!choice.byLines?.asUsual)
        return choice;
    const { asUsual, ...lines } = choice.byLines;
    const offer = lineLimitOffers(definition, choice.entity).find(({ relationId }) => relationId === lines.relationId);
    return {
        ...choice,
        byLines: {
            ...lines,
            checks: lines.checks.map((check, at) => asUsual.includes(at) &&
                !offer?.figures.find(({ fieldId }) => fieldId === check.fieldId)?.money
                ? { ...check, together: true }
                : check),
        },
    };
}
/** What a person can put right in the limits of the lines. */
function byLinesProblem(definition, entity, { of, relationId, checks, approver }) {
    const offer = of === entity
        ? lineLimitOffers(definition, entity).find((one) => one.relationId === relationId)
        : undefined;
    if (!offer)
        return 'Choose a figure of the lines of the record this move belongs to.';
    if (!checks.length)
        return 'Say which figure of the lines is compared, and with what.';
    for (const check of checks) {
        if (!offer.figures.some(({ fieldId }) => fieldId === check.fieldId) ||
            !offer.against.some((one) => one.fieldId === check.againstFieldId &&
                one.through.join() === check.through.join()))
            return 'Compare each figure with a figure of a record that the same lines name.';
        if (!unitsStand(offer, check))
            return 'Choose a unit that stands on the same line, and one of the record the figure is compared with.';
        if (check.percent === undefined && check.amount === undefined)
            return 'Say how far above it a line may be: as a percentage, as an amount, or both. 0 lets nothing more through.';
        if (check.percent !== undefined && !LINE_LIMIT_PERCENT.test(check.percent))
            return 'Write how far above as a percentage from 0 to 999, such as 5 or 2.5.';
        if (check.amount !== undefined && !LINE_LIMIT_AMOUNT.test(check.amount))
            return 'Write how far above as a number, such as 0.50.';
    }
    if (approver.kind === 'role' && approver.roleKey === '')
        return 'Choose who may let a line through that is above its limit.';
    return undefined;
}
/** What a person can put right in the amounts, in words, before anything runs. */
function byAmountProblem(definition, { byAmount, byLines, entity, requesterMayDecide, required, roleKey, }) {
    if ((!byAmount && !byLines) || !required)
        return undefined;
    if (roleKey !== undefined)
        return byAmount
            ? 'Say who approves in the steps by amount only: leave “Who approves” on anyone.'
            : 'Say who lets a line through beside the limit of the lines only: leave “Who approves” on anyone.';
    if (requesterMayDecide)
        return 'In an approval by amount or by its lines the person who asks does not decide. Untick that box.';
    if (byLines) {
        const wrong = byLinesProblem(definition, entity, byLines);
        if (wrong)
            return wrong;
    }
    if (!byAmount)
        return undefined;
    const amount = byAmount.of === entity
        ? approvalAmountChoices(definition, entity).find(({ fieldId }) => fieldId === byAmount.fieldId)
        : undefined;
    if (!amount)
        return 'Choose an amount of the record this move belongs to.';
    if (amount.asksCurrency && byAmount.currencyCode === undefined)
        return 'Records of this type name their own currency, so say which currency the limits are in.';
    if (!byAmount.steps.length)
        return 'Say from which amount somebody must approve, and who.';
    for (const { above, approver } of byAmount.steps) {
        if (!APPROVAL_LIMIT.test(above))
            return 'Write each limit as an amount with at most two decimals, such as 1,000.00.';
        if (approver.kind === 'role' && approver.roleKey === '')
            return 'Choose who approves above each limit.';
    }
    return undefined;
}
/**
 * Build the change and check it as a publication would: the engine's own
 * application and the compiler's own approval rule, in their own words. The
 * full compile still runs when the draft is saved.
 */
export function composeMoveApproval(definition, authored, asked, 
/** READ-RIGHT-1: false for a change that is already recorded. */
saving = true) {
    const refused = (field, message) => ({ status: 'refused', field, message });
    const problem = byAmountProblem(definition, asked);
    if (problem)
        return refused('approver', problem);
    const choice = countedAsUsual(definition, asked);
    let draft = draftMoveApproval(choice);
    if (choice.stock) {
        // The review of both together reads no named role (0287): one step more.
        if (choice.byAmount || choice.byLines)
            return refused('approver', 'Put the approval on first, for anyone who may approve it, together with the stages where Take works. Set the amounts in the next change.');
        if (choice.roleKey !== undefined)
            return refused('approver', 'Put the approval on first, for anyone who may approve it, together with the stages where Take works. Name the role in the next change.');
        const under = stockUnder(authored, choice);
        if (under && !under.open)
            return refused('move', `${under.takes.label} already says in which stages Take works, and that fits this approval. Leave those answers out; they are changed under “How ${under.takes.label} holds stock”.`);
        const target = under?.takes;
        if (!target)
            return refused('move', 'Say in which stages Take works only for a record that takes stock.');
        if (!choice.stock.takeIn.length)
            return refused('move', `Choose at least one stage of ${target.label} in which Take works.`);
        const { hold } = target.beforeApproval;
        // One change: both go live, or neither does.
        draft = {
            kind: 'changeSet',
            patches: [
                draft,
                {
                    kind: 'extendLifecycle',
                    entity: choice.entity,
                    states: [],
                    transitions: [],
                    stock: {
                        lines: target.lines,
                        takeIn: choice.stock.takeIn,
                        ...((choice.stock.early.length || hold.length) && {
                            beforeApproval: { take: choice.stock.early, hold },
                        }),
                    },
                },
            ],
        };
    }
    const parsed = parseCustomizationPatch(draft);
    const stored = parsed.status === 'parsed' ? savedMoveApproval(parsed.patch) : undefined;
    if (parsed.status !== 'parsed' || !stored)
        return refused('move', 'Choose a move and what it needs.');
    // Off leaves the entered values on the move, which would then write them
    // with no approval (`apply/approval.ts`).
    if (!stored.required &&
        definition.stateMachines
            ?.filter(({ entity }) => entity.targetId === choice.entity)
            .some(({ transitions }) => transitions.some(({ label, approval }) => slug(label) === slug(choice.action) &&
            approval?.argumentFields?.length)))
        return refused('move', 'This approval also collects values, so it cannot be taken off here.');
    const attempt = (patch) => {
        const applied = applyCustomizationPatches(authored, [patch]);
        if (applied.status !== 'applied')
            return { message: plainWords(applied.message, { definition }) };
        const to = normalizeApplicationPackage(applied.authored);
        const problem = moveApprovalProblem(to) ??
            (saving ? newNamedApproverProblem(definition, to) : null);
        if (problem)
            return {
                message: plainWords(problem.rule, {
                    definition: to,
                    subject: problem.subject,
                }),
            };
        // TOTALS-KEPT-1: said here in words, where compile answers with a code.
        const stock = lineStockApprovalProblem(to, choice.entity);
        return stock ? { message: stock } : { to };
    };
    const result = attempt(parsed.patch);
    if ('message' in result) {
        // About the approver when these settings stand without that name.
        const target = moveApprovalTargets(definition)
            .find(({ entity }) => entity === choice.entity)
            ?.moves.find(({ action }) => slug(action) === slug(choice.action));
        let approver = stored.byAmount !== undefined || stored.byLines !== undefined;
        if (target && stored.roleKey !== undefined) {
            if (target.approval)
                approver =
                    target.approval.requesterMayDecide === stored.requesterMayDecide;
            else {
                const { entity, action, required, requesterMayDecide } = stored;
                const without = parseCustomizationPatch(draftMoveApproval({ entity, action, required, requesterMayDecide }));
                approver =
                    without.status === 'parsed' && 'to' in attempt(without.patch);
            }
        }
        return refused(approver ? 'approver' : 'move', result.message);
    }
    return {
        status: 'proposed',
        change: parsed.patch,
        stored,
        sentences: [
            ...approvalSentences(definition, result.to),
            // PAIRS-FIX-1: what the approver reads about Take, in the same words.
            ...(choice.stock ? lineStockChangeSentences(definition, result.to) : []),
        ],
    };
}
/**
 * APPROVAL-FORM-2: whether a stored change is exactly the one this form would
 * build from the live design: a move the form offers, and the same bytes (or
 * those of the older spelling of the same settings).
 */
export function matchesMoveApproval(definition, authored, stored) {
    const choice = savedMoveApproval(stored);
    if (!choice ||
        !moveApprovalTargets(definition).some(({ entity, moves }) => entity === choice.entity &&
            moves.some(({ action }) => action === choice.action)))
        return false;
    const composed = composeMoveApproval(definition, authored, choice, false);
    return composed.status === 'proposed' && storedAs(composed.change, stored);
}
