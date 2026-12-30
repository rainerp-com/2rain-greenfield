/**
 * HOLD-EDIT-1: the catalog the Customize form "How <record> holds stock"
 * and the AI drafter share for changing an existing "Lines take stock"
 * setting. One target per lines table that takes stock: each move of the
 * record with what it does to held stock today (holds, releases or leaves
 * it), the steps where Take works, and the names allowed before an
 * approval. The change is an ordinary `extendLifecycle` member with `stock`
 * (no new change kind), which the AI drafter proposes with the same labels.
 */
import { lineStockApprovalGate, lineStockCancellingMoves, lineStockEndingMoves, lineStockWaits, returnsByLine, } from '../../canonical-model/src/line-stock.js';
import { HOLD_EDIT_SENTENCES } from './apply/line-stock-edit.js';
import { isTenantId } from './apply/shared.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const targetOf = (value) => value && typeof value === 'object'
    ? value.targetId
    : undefined;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const FOLLOW = ['held', 'putBack', 'help'];
const followOf = (host) => {
    const said = isObject(host.linesFollow) ? host.linesFollow : {};
    return {
        held: said.held === true,
        putBack: said.putBack === true,
        help: said.help === true,
    };
};
const sameFollow = (a, b) => FOLLOW.every((key) => a[key] === b[key]);
/** The words for what a move does to held stock. */
export const LINE_STOCK_ROLE_WORDS = Object.freeze({
    holds: 'holds stock',
    releases: 'releases held stock',
    leaves: 'leaves held stock as it is',
});
export function lineStockEditTargets(source) {
    const entities = new Map(rows(source, 'entities').map((e) => [String(e.entityId), e]));
    const operations = rows(source, 'operations');
    const targets = [];
    for (const operation of operations) {
        const binding = operation.lineStock;
        if (operation.lifecycle === 'retired' ||
            !isObject(binding) ||
            !isObject(binding.host))
            continue;
        const host = binding.host;
        const recordType = String(host.entity);
        const record = entities.get(recordType);
        const machine = rows(source, 'stateMachines').find((m) => targetOf(m.entity) === recordType && m.lifecycle !== 'retired');
        if (!record || record.lifecycle === 'retired' || !isTenantId(recordType))
            continue;
        if (!machine)
            continue;
        const hold = isObject(host.hold) ? host.hold : {};
        const place = hold.placeMoves ?? [];
        const release = hold.releaseMoves ?? [];
        const take = isObject(host.takeIn)
            ? (host.takeIn.states ?? [])
            : [];
        const stateLabel = (stateId) => String(rows(machine, 'states').find((st) => st.stateId === stateId)?.label ??
            stateId);
        const ending = lineStockEndingMoves(machine, operations);
        const cancelling = lineStockCancellingMoves(machine, operations);
        const gate = lineStockApprovalGate(operations, machine, undefined, operations.map((o) => String(o.operationId)));
        const moveLabel = new Map();
        const moves = operations.flatMap((o) => {
            const effect = isObject(o.effect) ? o.effect : {};
            if (o.lifecycle === 'retired' || effect.kind !== 'transitionStateEffect')
                return [];
            const t = rows(machine, 'transitions').find((x) => x.transitionId === targetOf(effect.transition));
            if (!t)
                return [];
            const m = String(o.operationId);
            moveLabel.set(m, String(t.label));
            return [
                {
                    label: String(t.label),
                    from: stateLabel(targetOf(t.fromState)),
                    to: stateLabel(targetOf(t.toState)),
                    does: (place.includes(m)
                        ? 'holds'
                        : release.includes(m)
                            ? 'releases'
                            : 'leaves'),
                    cancels: cancelling.includes(m),
                    ends: ending.includes(m),
                    toStart: targetOf(t.toState) === targetOf(machine.initialState),
                    approved: gate.approval && !gate.holdMoves.includes(m),
                },
            ];
        });
        const stored = isObject(host.beforeApproval) ? host.beforeApproval : {};
        targets.push({
            recordType,
            label: String(record.label ?? recordType),
            lines: String(host.lines),
            linesLabel: String(entities.get(String(host.lineEntity))?.label ?? host.lineEntity),
            moves,
            states: rows(machine, 'states').map((st) => ({
                label: String(st.label),
                take: take.includes(String(st.stateId)),
                approved: gate.after.includes(String(st.stateId)),
            })),
            approval: gate.approval,
            ...(isObject(host.orderedOn) && {
                waits: {
                    steps: rows(machine, 'states')
                        .map((st) => String(st.stateId))
                        .filter((id) => lineStockWaits(machine, operations, id, {
                        arrivalStates: host.orderedOn
                            .arrivalStates,
                        releaseMoves: host.orderedOn.releaseMoves,
                    }).includes(id))
                        .map(stateLabel),
                    from: isObject(host.orderedOn.waits)
                        ? stateLabel(String(host.orderedOn.waits.from))
                        : null,
                },
            }),
            follow: followOf(host),
            mayFollow: {
                held: place.length > 0,
                putBack: returnsByLine(source, String(isObject(binding.return) ? binding.return.returnOperation : '')),
                help: place.length > 0,
            },
            itemLater: isObject(host.itemLater)
                ? String(rows(source, 'fields').find((f) => f.fieldId === host.itemLater.words)?.label)
                : null,
            beforeApproval: {
                take: (stored.takeStates ?? []).map((s) => stateLabel(s)),
                hold: (stored.holdMoves ?? []).map((m) => moveLabel.get(m) ?? m),
            },
        });
    }
    return targets.sort((a, b) => `${a.label} ${a.linesLabel}`.localeCompare(`${b.label} ${b.linesLabel}`));
}
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/**
 * The `extendLifecycle` member for a submitted form: `stock` with each move
 * whose answer changed, and the take steps and approval names when they
 * changed. Throws the sentence the form shows when nothing changed or a
 * name is not listed.
 */
export function draftLineStockEdit(targets, choice) {
    const target = targets.find((t) => t.lines === choice.lines);
    if (!target)
        throw new Error('Choose lines that take stock.');
    const unknown = Object.keys(choice.moves).find((label) => !target.moves.some((m) => m.label === label));
    if (unknown !== undefined)
        throw new Error(HOLD_EDIT_SENTENCES.noAction(unknown));
    const badStep = [
        ...(choice.takeIn ?? []),
        ...(choice.beforeApproval?.take ?? []),
    ].find((st) => !target.states.some((s) => s.label === st));
    if (badStep !== undefined)
        throw new Error(HOLD_EDIT_SENTENCES.noState(badStep));
    const stale = (what) => new Error(HOLD_EDIT_SENTENCES.stale(what));
    const moves = [];
    for (const m of target.moves) {
        const now = choice.moves[m.label];
        const shown = choice.shown?.[m.label];
        // A cancelling move always releases; its answer is fixed. A move the
        // owner did not change is left alone.
        if (now === undefined || now === m.does || m.cancels)
            continue;
        if (choice.shown !== undefined && shown === now)
            continue;
        if (shown !== undefined && shown !== m.does)
            throw stale(`what ${m.label} does to held stock`);
        moves.push({ action: m.label, does: now });
    }
    // Review H1 (owner ruling 2): the hold stays while records may hold.
    const holdsNow = target.moves.some((m) => m.does === 'holds');
    const holdsAfter = target.moves.some((m) => (moves.find((x) => x.action === m.label)?.does ?? m.does) === 'holds');
    if (holdsNow && !holdsAfter)
        throw new Error(HOLD_EDIT_SENTENCES.holdRemoved(target.label));
    const takeNow = target.states.filter((s) => s.take).map((s) => s.label);
    let takeIn;
    if (choice.takeIn !== undefined || choice.shownTakeIn !== undefined) {
        const submitted = choice.takeIn ?? [];
        const changed = choice.shownTakeIn === undefined
            ? !sameSet(submitted, takeNow)
            : !sameSet(submitted, choice.shownTakeIn);
        if (changed) {
            if (choice.shownTakeIn !== undefined &&
                !sameSet(choice.shownTakeIn, takeNow))
                throw stale('the steps where Take works');
            // Review L7: unticking every step is not dropped without a word.
            if (!submitted.length)
                throw new Error(HOLD_EDIT_SENTENCES.takeEverywhere);
            if (!sameSet(submitted, takeNow))
                takeIn = [...submitted];
        }
    }
    let before;
    if (choice.beforeApproval !== undefined) {
        const same = (a, b) => sameSet(a.take, b.take) && sameSet(a.hold, b.hold);
        const changed = !same(choice.beforeApproval, choice.shownBeforeApproval ?? target.beforeApproval);
        if (changed) {
            if (choice.shownBeforeApproval !== undefined &&
                !same(choice.shownBeforeApproval, target.beforeApproval))
                throw stale('what is allowed before the approval');
            if (!same(choice.beforeApproval, target.beforeApproval))
                before = {
                    take: [...choice.beforeApproval.take],
                    hold: [...choice.beforeApproval.hold],
                };
        }
    }
    let waitsFrom;
    if (choice.waitsFrom !== undefined &&
        choice.waitsFrom !==
            (choice.shownWaitsFrom === undefined
                ? (target.waits?.from ?? null)
                : choice.shownWaitsFrom)) {
        const now = target.waits?.from ?? null;
        if (choice.shownWaitsFrom !== undefined && choice.shownWaitsFrom !== now)
            throw stale('the step lines wait for stock from');
        if (choice.waitsFrom !== null &&
            !target.waits?.steps.includes(choice.waitsFrom))
            throw new Error(HOLD_EDIT_SENTENCES.noState(choice.waitsFrom));
        waitsFrom = choice.waitsFrom;
    }
    let linesFollow;
    if (choice.linesFollow !== undefined &&
        !sameFollow(choice.linesFollow, choice.shownLinesFollow ?? target.follow)) {
        if (choice.shownLinesFollow !== undefined &&
            !sameFollow(choice.shownLinesFollow, target.follow))
            throw stale('what happens when a line is changed');
        linesFollow = choice.linesFollow;
    }
    const itemLater = choice.itemLater === true && target.itemLater === null;
    if (!moves.length &&
        !takeIn &&
        !before &&
        waitsFrom === undefined &&
        !linesFollow &&
        !itemLater)
        throw new Error('Change what a move does to held stock, or the steps where Take works.');
    return {
        kind: 'extendLifecycle',
        entity: target.recordType,
        states: [],
        transitions: [],
        stock: {
            lines: target.lines,
            ...(moves.length && { moves }),
            ...(takeIn && { takeIn }),
            ...(before && { beforeApproval: before }),
            ...(waitsFrom !== undefined && { waitsFrom }),
            ...(linesFollow && { linesFollow }),
            ...(itemLater && { itemLater: true }),
        },
    };
}
/**
 * The sentence for one move whose answer changes (`before` undefined for a
 * move the change adds).
 */
export function lineStockMoveSentence(move, before, after) {
    return before === undefined
        ? `${move} (new): ${LINE_STOCK_ROLE_WORDS[after]}.`
        : `${move}: ${LINE_STOCK_ROLE_WORDS[before]} → ${LINE_STOCK_ROLE_WORDS[after]}.`;
}
/** WAITING-STOCK-1: from which step the lines wait, before and after. */
export function waitsSentence(label, was, now) {
    return now === null
        ? `Lines of ${label} no longer wait for stock from ${was ?? 'a step'} on, only where a move holds stock. What is held for them now stays held.`
        : `Lines of ${label} wait for stock from ${now} on${was === null ? '' : ` (until now from ${was} on)`}. Goods that name no line, or more than a line needs, are held for them by themselves when they come in, are put back or are let go: for the line that was made first and still needs them and has none on order, then the next. At ${now} already nobody else can take them. A person can let them go. Nothing else is held, taken or ordered by this, and what is in stock now stays free.`;
}
/** LINES-FOLLOW-1: what a changed line does to its stock, for the approver. */
export function linesFollowSentences(label, was, now) {
    const words = {
        held: [
            `A line of ${label} can be changed while stock is held for it, in every stage in which its lines can be edited. The hold follows in the same save: lowered, the rest is free for others; raised, more is held as far as it is free; removed, all of it is free.`,
            `A line of ${label} is no longer changed while a move holds stock for it. The hold is released first.`,
        ],
        putBack: [
            `When a line of ${label} is lowered below what was taken for it, or removed, the page asks which of it goes back and where. One yes puts it back in stock at the cost it left at and changes the line, or does neither. It asks for the rights to put back that are there today.`,
            `A line of ${label} is no longer lowered below what was taken for it. The parts are put back from their slip first.`,
        ],
        help: [
            `The lines of one ${label} help each other: what one line gives up is held for its other lines first, and taking for a line may use what another line of the same record holds beyond its own need. The review names that line. Never the stock of another record.`,
            `The lines of one ${label} no longer use each other’s held stock.`,
        ],
    };
    return FOLLOW.flatMap((key) => was[key] === now[key] ? [] : [words[key][now[key] ? 0 : 1]]);
}
/** LINES-FOLLOW-1: a line without its item, for the approver. */
export const itemLaterSentence = (label, words) => `A line of ${label} may be written in words alone${words ? ` (“${words}”)` : ''}, and its item chosen later on the same line. Until then nothing is held or taken for it, it has no cost, and no bill takes it: the page and the bill button name it. Whoever may edit the line chooses the item on its page, under the same refusals as any edit of it; the assistant, links and automatic steps cannot. This is not taken back, and no permission is added.`;
/** Review L3: the take steps, before and after; none means every step. */
function takeSentence(was, now) {
    const words = (l) => l.join(', ') || 'every step';
    return `Take works at: ${words(was)} → ${words(now)}.`;
}
/**
 * Review L6: the steps and the hold moves allowed before the approval are
 * compared and said apart, so a step and a move with one label never hide
 * a change.
 */
function beforeApprovalSentences(was, now) {
    const out = [];
    if (!sameSet(was.take, now.take))
        out.push(`Take before the approval at: ${was.take.join(', ') || 'no step'} → ${now.take.join(', ') || 'no step'}.`);
    if (!sameSet(was.hold, now.hold))
        out.push(`Holds before the approval on: ${was.hold.join(', ') || 'no move'} → ${now.hold.join(', ') || 'no move'}.`);
    return out;
}
/** The plain sentences for a drafted stock change, before and after. */
export function lineStockEditSentences(target, stock) {
    const lines = [
        `How the ${target.label} holds stock for its ${target.linesLabel}, move by move:`,
        ...(stock.moves ?? []).map((m) => lineStockMoveSentence(m.action, target.moves.find((x) => x.label === m.action)?.does, m.does)),
    ];
    if (stock.takeIn)
        lines.push(takeSentence(target.states.filter((s) => s.take).map((s) => s.label), stock.takeIn));
    if (stock.beforeApproval)
        lines.push(...beforeApprovalSentences(target.beforeApproval, stock.beforeApproval));
    if (stock.waitsFrom !== undefined)
        lines.push(waitsSentence(target.label, target.waits?.from ?? null, stock.waitsFrom));
    if (stock.linesFollow)
        lines.push(...linesFollowSentences(target.label, target.follow, stock.linesFollow));
    if (stock.itemLater)
        lines.push(itemLaterSentence(target.label));
    const holdsNow = target.moves.filter((m) => m.does === 'holds');
    const holding = (stock.moves ?? [])
        .filter((m) => m.does === 'holds')
        .map((m) => m.action);
    if (!holdsNow.length && holding.length)
        lines.push(HOLD_EDIT_SENTENCES.firstHold(target.label, holding));
    lines.push(HOLD_EDIT_SENTENCES.inFlightCard);
    return lines;
}
/**
 * The review card: for every "Lines take stock" setting a change alters,
 * what each move does to held stock before and after (one sentence per
 * move whose answer changes, a move the change adds included), the take
 * steps and the approval names when they change, the default a new move
 * that nobody answered for takes, and what publishing does to records in
 * flight.
 */
export function lineStockChangeSentences(from, to) {
    const before = new Map(lineStockEditTargets(from).map((t) => [`${t.recordType} ${t.lines}`, t]));
    const out = [];
    for (const target of lineStockEditTargets(to)) {
        const was = before.get(`${target.recordType} ${target.lines}`);
        if (!was)
            continue;
        const changed = target.moves.flatMap((m) => {
            const prior = was.moves.find((x) => x.label === m.label);
            return prior?.does === m.does ? [] : [{ m, prior: prior?.does }];
        });
        const takeWas = was.states.filter((s) => s.take).map((s) => s.label);
        const takeNow = target.states.filter((s) => s.take).map((s) => s.label);
        const takeChanged = !sameSet(takeWas, takeNow);
        const names = beforeApprovalSentences(was.beforeApproval, target.beforeApproval);
        // Review L2: what moves do to held stock is said only when a hold is
        // there before or after.
        const heldWas = was.moves.filter((m) => m.does === 'holds');
        const heldNow = target.moves.filter((m) => m.does === 'holds');
        const moves = heldWas.length || heldNow.length ? changed : [];
        const waitWas = was.waits?.from ?? null;
        const waitNow = target.waits?.from ?? null;
        const follows = linesFollowSentences(target.label, was.follow, target.follow);
        if (target.itemLater !== null && was.itemLater === null)
            follows.push(itemLaterSentence(target.label, target.itemLater));
        if (!moves.length &&
            !takeChanged &&
            !names.length &&
            !follows.length &&
            waitWas === waitNow)
            continue;
        out.push(`How the ${target.label} holds stock for its ${target.linesLabel}, move by move:`, ...moves.map(({ m, prior }) => lineStockMoveSentence(m.label, prior, m.does)));
        if (takeChanged)
            out.push(takeSentence(takeWas, takeNow));
        if (waitWas !== waitNow)
            out.push(waitsSentence(target.label, waitWas, waitNow));
        out.push(...follows, ...names);
        const leaving = moves
            .filter(({ m, prior }) => prior === undefined && m.does === 'leaves')
            .map(({ m }) => m.label);
        if (leaving.length)
            out.push(HOLD_EDIT_SENTENCES.leavesByDefault(leaving));
        // Review M2 (owner ruling 4): the first hold on a live record type.
        if (!heldWas.length && heldNow.length)
            out.push(HOLD_EDIT_SENTENCES.firstHold(target.label, heldNow.map((m) => m.label)));
        out.push(HOLD_EDIT_SENTENCES.inFlightCard);
    }
    return out;
}
