import { chooseItems, hasStageMeaning, } from '../../../packages/canonical-model/src/bill-stages.js';
import { BILLED_STANDS, } from '../../../packages/canonical-model/src/billed-moves.js';
import { BY_HAND, billButtonsOf, billStop, collectButtonsOf, issueStagesOf, stageFieldOf, stageRoute, } from '../../../packages/runtime/src/bill-stages.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
/** The stage as this person reads it; undefined when they may not. */
function stageOf(view, record) {
    const field = stageFieldOf(view, record.entityId);
    const value = field === undefined ? undefined : record.values[field];
    return typeof value === 'string' ? value : undefined;
}
/**
 * BILL-LINES-STAGE-1: what the page and the confirmation of a billing button
 * say while the record is in a stage it is not billed in: the sentence of the
 * press itself. The buttons are the ones this person is offered.
 */
export function billStopSentences(view, record, label, offered) {
    const buttons = billButtonsOf(view, record.entityId).filter((button) => offered(button.operationId));
    if (!buttons.length)
        return [];
    const stage = stageOf(view, record);
    if (stage === undefined)
        return [];
    return [
        ...new Set(buttons.flatMap((button) => billStop(view, button, stage)?.sentence(`This ${label}`) ?? [])),
    ];
}
/** A stage marked as a success, or one that no action leads on from. */
const isEnd = (view, entityId, state) => hasStageMeaning(view.projections.surface.payload
    .surfaces, state, 'success') ||
    !parsePinnedOperationCatalog(view.projections.operation.payload).some(({ lifecycle, effect }) => lifecycle === 'active' &&
        effect.kind === 'transitionStateEffect' &&
        effect.entity.targetId === entityId &&
        effect.fromStateId === state);
/**
 * Before a person confirms a move: everything it makes impossible to bill.
 * What no button has billed yet, when the move ends their billing for good;
 * and a draft of this record that can no longer be issued after it, because
 * its lines are held to stages the owner chose. Nothing is said when nothing
 * is lost; a number or an amount only to a person who may read it. It advises
 * only what works, warns and never refuses.
 */
export async function moveBillStopWarning(view, unbilled, move) {
    const { entityId, recordId, company } = move;
    const effect = parsePinnedOperationCatalog(view.projections.operation.payload).find((o) => o.lifecycle === 'active' && o.operationId === move.operationId)?.effect;
    if (effect?.kind !== 'transitionStateEffect' ||
        effect.entity.targetId !== entityId)
        return undefined;
    const { fromStateId: from, toStateId: to } = effect;
    const said = [];
    const buttons = billButtonsOf(view, entityId);
    for (const button of buttons) {
        const here = billStop(view, button, from);
        // STAGE-BILLS-1: finished, with a line that still waits: it is billed later
        // by this button, and by nobody who does not know of it.
        if (!here?.deadEnd &&
            !billStop(view, button, to)?.deadEnd &&
            button.rules?.marks?.waits &&
            unbilled &&
            recordId &&
            company &&
            isEnd(view, entityId, to)) {
            const left = await unbilled.lines(view, company, button, recordId);
            if (left.status === 'open' && left.waits)
                said.push(`${left.waits.join(' ')} Press “${button.label}” then.${left.unchosen ? ` ${chooseItems(left.unchosen)}` : ''}`);
        }
        if (here?.deadEnd || !billStop(view, button, to)?.deadEnd)
            continue;
        const target = button.target;
        const time = target.lines?.kind === 'time';
        const open = unbilled && recordId && company
            ? await unbilled.lines(view, company, button, recordId)
            : { status: 'withheld' };
        if (open.status === 'none')
            continue;
        const name = `“${button.label}”`;
        const limit = issueStagesOf(button);
        said.push(`${open.status === 'open' && open.amount !== null ? `Not billed yet: ${open.amount} before tax. ` : ''}` +
            `${open.status === 'open' && open.unchosen ? `${chooseItems(open.unchosen)} ` : ''}` +
            `After this ${name} bills nothing more for this record${time ? ', time clocked on it included' : ''}. ` +
            (here
                ? ''
                : limit && !limit.includes(to)
                    ? `Press ${name} and issue the invoice first if something is still owed.`
                    : `Press ${name} first if something is still owed.`));
    }
    if (unbilled && recordId && company) {
        const drafts = await unbilled
            .drafts(view, company, { entityId, recordId })
            .catch(() => null);
        for (const { states, shown } of drafts ?? []) {
            if (states.includes(to))
                continue;
            const before = stageRoute(view, entityId, from, states).way;
            const after = stageRoute(view, entityId, to, states);
            // It could not be issued before this move either.
            if (!before || (before.length && after.way))
                continue;
            const first = before.length
                ? `Press ${before.join(', then ')} and issue it first`
                : 'Issue it first';
            said.push((shown === 'withheld'
                ? 'This record is on a draft invoice that is not issued yet. '
                : `${shown.amount} before tax is on ${shown.number
                    ? `the draft invoice “${shown.number}”`
                    : 'a draft invoice without a number yet'}, not issued. `) +
                (after.way
                    ? `${first}: after this it cannot be issued until this record is ${after.names} again.`
                    : `${first}: after this it can never be issued.`));
        }
        // Never silent about a draft that could not be looked for.
        if (!drafts &&
            buttons.some((button) => {
                const limit = issueStagesOf(button);
                return limit?.length && !limit.includes(to);
            }))
            said.push('Whether a draft invoice of this record still waits to be issued could not be looked up. Check that first: after this it could not be issued.');
    }
    return said.length
        ? `${said.map((s) => s.trim()).join(' ')} You can still confirm.`
        : undefined;
}
const suits = ({ states }, stage) => !states || states.includes(stage);
/**
 * Before a person issues a draft, and when Issue is refused: the records it
 * bills that are in a stage they are not billed in now, named with why. Asked
 * of what stands on this draft alone, button by button: the stages stored with
 * its own lines, as Issue compares them, and the button that drafted them;
 * never of another button of the same record. What can no longer be issued is
 * taken off by the press of its own button, which is named when something is
 * left to issue then; only a draft no press frees is called dead. One
 * cancelled after it was drafted can still be issued when nothing holds it. A
 * record this person may not open is not named, nor its stage.
 *
 * After a refusal the reason that stopped it comes first: a stage, or a line
 * that is no longer as it was drafted, each with its way out. `told`: the
 * refusal said for itself which line changed and what to do (INVOICE-WORDS-1),
 * so only what is known of stages and cancelled records is added here.
 */
export function stoppedSources(view, invoiceEntityId, draft, refused = false, told = false) {
    const ended = [];
    const held = [];
    const never = [];
    const off = [];
    const later = [];
    const changed = [];
    /** Records of which nothing can be issued any more, and what takes them off. */
    const gone = [];
    let left = draft.typed;
    for (const { entityId, stage, parts, name } of draft.records) {
        const buttons = [
            ...billButtonsOf(view, entityId),
            ...collectButtonsOf(view, invoiceEntityId, entityId),
        ];
        const by = (operationId) => buttons.find((button) => button.operationId === operationId);
        const isTime = ({ operationId }) => by(operationId)?.target?.lines?.kind === 'time';
        /** Each button of some parts, and where it is pressed. */
        const presses = (of) => [
            ...new Set(of.flatMap(({ operationId }) => {
                const button = by(operationId);
                return button
                    ? [
                        `“${button.label}” on ${button.sourceEntityId === invoiceEntityId
                            ? 'this draft'
                            : (name ?? 'that record')}`,
                    ]
                    : [];
            })),
        ];
        /** Not billed in this stage any more: a line that changed only goes off. */
        const stopOf = ({ operationId, states }) => {
            const button = states ? undefined : by(operationId);
            const found = button?.target.kind === 'bill' && billStop(view, button, stage);
            return found && found.ended ? found : undefined;
        };
        const emptied = (part) => part.changed && !!stopOf(part);
        let staying = parts;
        const blocked = parts.filter(({ states }) => states && !states.includes(stage ?? ''));
        if (blocked.length) {
            if (name === null) {
                held.push('A record this bills, which is not shown to you, is not in a stage in which this draft can be issued.');
                continue;
            }
            // A stage that suits every line of the record on this draft.
            const limits = parts.flatMap(({ states }) => (states ? [states] : []));
            const { is, names, way } = stageRoute(view, entityId, stage, limits[0].filter((state) => limits.every((states) => states.includes(state))));
            if (way) {
                left = true;
                held.push(`${name} is ${is}; bill ${blocked.every(isTime) ? 'its time' : 'it'} once it is ${names}. Press ${way.join(', then ')} first.`);
            }
            else {
                // None does: what can still be issued, now or in the nearest stage.
                const nearest = blocked.length < parts.length
                    ? undefined
                    : [...new Set(limits.flat())]
                        .map((state) => ({
                        state,
                        ...stageRoute(view, entityId, stage, [state]),
                    }))
                        .filter((route) => route.way)
                        .sort((a, b) => a.way.length - b.way.length)[0];
                const goes = nearest
                    ? parts.filter((part) => !suits(part, nearest.state))
                    : blocked;
                staying = parts.filter((part) => !goes.includes(part));
                // Button by button: what goes, whether an action still leads to where
                // it is billed (on another draft then), and the press that takes it off.
                const takenOff = [
                    ...new Set(goes.map(({ operationId }) => operationId)),
                ].map((id) => {
                    const mine = goes.filter(({ operationId }) => operationId === id);
                    const [press] = presses(mine);
                    if (!press)
                        return undefined;
                    const [words, them] = isTime(mine[0])
                        ? ['its time', 'it']
                        : by(id).target.kind === 'collect'
                            ? ['it', 'it']
                            : ['its lines', 'them'];
                    const later = stageRoute(view, entityId, stage, mine[0].states);
                    return later.way
                        ? `${name} is ${is}: ${words} can be issued only once ${name} is ${later.names}, not on one draft with the rest. Press ${press} to take ${them} off this draft.`
                        : `${name} is ${is}: ${words} can no longer be billed by a button. Press ${press} to take ${them} off this draft. To bill ${words} all the same, type an invoice for its customer by hand.`;
                });
                const takeOff = takenOff.includes(undefined)
                    ? undefined
                    : takenOff.join(' ');
                if (nearest || goes.length < parts.length) {
                    if (!takeOff) {
                        never.push(`${name} is ${is}.`);
                        continue;
                    }
                    left = true;
                    off.push(takeOff);
                    if (nearest)
                        later.push(`The rest of ${name} can be issued once it is ${nearest.names}. Press ${nearest.way.join(', then ')} first.`);
                }
                else {
                    gone.push({ dead: `${name} is ${is}.`, off: takeOff });
                    continue;
                }
            }
        }
        else
            left ||= !parts.every(emptied);
        // What stays was changed since: the press of its button puts it right.
        for (const part of staying.filter((part) => part.changed)) {
            const [press] = presses([part]);
            changed.push({
                what: `Something this draft bills for ${name ?? 'a record which is not shown to you'} was changed or taken off after it was drafted`,
                then: press && (name !== null || press.endsWith('this draft'))
                    ? `Press ${press} first, then issue this draft.`
                    : name === null
                        ? 'Ask someone who may open that record to press its billing button first.'
                        : 'Press the button that billed it again, then issue this draft.',
            });
        }
        const stop = staying.map(stopOf).find((found) => found);
        if (stop)
            ended.push(name === null
                ? 'A record this bills, which is not shown to you, is not billed any more.'
                : stop.stageOnly(name));
    }
    // With something left to issue, a record of which nothing is only goes off.
    for (const { dead, off: takeOff } of gone)
        if (left && takeOff)
            off.push(takeOff);
        else
            never.push(dead);
    const dead = never.length > 0;
    const waits = held.length > 0 || later.length > 0;
    // Every line that is left changed since, on records billed no more: the
    // press takes them off and drafts nothing, so there is nothing to issue.
    const empty = !dead && !left && changed.length > 0;
    const reasons = [
        ...never,
        ...(dead ? [`This draft can no longer be issued. ${BY_HAND}`] : []),
        // The move first: a press before it takes off what the move would save.
        ...held,
        ...(dead ? [] : off),
        ...(dead ? [] : later),
        ...(held.length && !dead
            ? ['This draft cannot be issued before that.']
            : []),
        ...(off.length && !dead && !waits ? ['The rest can then be issued.'] : []),
        ...(dead || told
            ? []
            : new Set(changed.map(({ what, then }) => empty ? `${what}.` : `${what}. ${then}`))),
        ...(empty ? [`Nothing is left on this draft to issue. ${BY_HAND}`] : []),
        ...(draft.readdressed && !dead && !told
            ? [
                'The customer or currency of this draft is not the one its lines were billed for. Set it back, then issue this draft.',
            ]
            : []),
    ];
    if (refused && !told && !reasons.length)
        reasons.push('Something this draft bills was changed or taken off after it was drafted. Press the button that billed it again, then issue this draft.');
    return ([
        ...reasons,
        ...ended,
        // Said only of a draft that can still be issued.
        ...(ended.length && !waits && !dead && !empty
            ? [
                `This draft was made before that. Issue ${off.length ? 'the rest' : 'it'} only if the customer still owes it.`,
            ]
            : []),
    ].join(' ') || undefined);
}
/**
 * BILLED-STANDS-1: the bill buttons an agreed price of this record leaves
 * nothing to do but to take back what they drafted before, of those this person is offered, and why. Null where there is
 * no such price or it may not be told: the press then says it.
 */
export async function agreedPriceStop(view, gateway, record, company, label, offered) {
    const buttons = billButtonsOf(view, record.entityId);
    const others = buttons.filter(({ target, operationId }) => target.kind === 'bill' &&
        !(target.lines.kind === 'relation' && target.lines.share) &&
        offered(operationId));
    const button = buttons.find(({ target }) => target.kind === 'bill' &&
        target.lines.kind === 'relation' &&
        target.lines.share !== undefined);
    if (!others.length || !button || !company)
        return null;
    const agreed = (await billedSharesTold(view, gateway, record, company)).flatMap((lines) => (lines ?? []).filter((one) => one.agreedMinor > 0n))[0];
    if (!agreed)
        return null;
    // What was drafted before the price was agreed goes off by its own button.
    const drafted = (await gateway?.drafted?.(view, company, record).catch(() => [])) ?? [];
    const kept = others.filter(({ operationId }) => drafted.includes(operationId));
    return {
        operationIds: new Set(others.flatMap((one) => (kept.includes(one) ? [] : [one.operationId]))),
        sentence: [
            BILLED_STANDS.agreed(`This ${label}`, agreed.name, button.label, agreed.bills.some(({ number }) => number !== null)),
            ...(kept.length
                ? [BILLED_STANDS.onDraft(kept.map((one) => one.label))]
                : []),
        ].join(' '),
    };
}
/**
 * EVERY-LINKED-1: "billed so far" of a record whose lines a button bills in
 * shares, once for each table of lines; null in the place of one that this
 * person may not be told. Empty for every other record.
 */
export async function billedSharesTold(view, gateway, record, company) {
    const told = new Map();
    for (const button of billButtonsOf(view, record.entityId)) {
        const { target } = button;
        if (target.kind !== 'bill' || target.lines.kind !== 'relation')
            continue;
        const { relationId, amountFieldId, share } = target.lines;
        if (!share)
            continue;
        // Every bill of a line is told once, whichever button made it.
        const key = JSON.stringify([
            relationId,
            amountFieldId,
            share.depositFieldId,
        ]);
        if (!told.has(key))
            told.set(key, (await gateway
                ?.shares?.(view, company, button, record.recordId)
                .catch(() => null)) ?? null);
    }
    return [...told.values()];
}
