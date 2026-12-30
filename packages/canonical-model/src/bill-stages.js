export function isCancelledEnd(state, moves, blocked) {
    const real = moves.filter((move) => move.from !== move.to);
    if (real.some((move) => move.from === state))
        return false;
    const into = real.filter((move) => move.to === state);
    return blocked || (into.length > 0 && into.every((move) => move.cancels));
}
/** BILLED-STANDS-1: a cancelled end, or a stage that only cancelling actions
 * lead to, also where a record may be brought back from there. The first stage
 * is none of the latter: every new record stands there, and an action that
 * cancels a record by taking it back makes it a new one again. `first`:
 * undefined where it is not known (a page); then a stage that leads on needs
 * the mark Blocked as well. */
export function isCalledOff(state, moves, blocked, first) {
    const into = moves.filter((move) => move.from !== move.to && move.to === state);
    return (isCancelledEnd(state, moves, blocked) ||
        (state !== first &&
            (first !== undefined || blocked) &&
            into.length > 0 &&
            into.every((move) => move.cancels)));
}
const rows = (value) => Array.isArray(value) ? value : [];
const targetOf = (value) => String(value?.targetId ?? '');
/** The meaning the owner gave a stage, as the record's lists carry it. */
export function hasStageMeaning(surfaces, state, meaning) {
    return rows(surfaces).some((surface) => rows(surface.list?.columns).some((column) => rows(column.statusRoles).some((entry) => entry.value === state && entry.role === meaning)));
}
/** The stages of a record type in the lifecycle's order; none without one. */
export function billStagesOf(definition, entityId, 
/** `isCancelledEnd` where compile refuses: a change that was accepted before
 * a record could come back from "Cancelled" still gives its bytes. */
is = isCalledOff) {
    const { stateMachines, surfaces } = (definition ?? {});
    const machine = rows(stateMachines).find((m) => m.lifecycle !== 'retired' && targetOf(m.entity) === entityId);
    const moves = rows(machine?.transitions).map((t) => ({
        from: targetOf(t.fromState),
        to: targetOf(t.toState),
        cancels: t.meaning === 'cancels',
    }));
    return rows(machine?.states).map((state) => {
        const id = String(state.stateId);
        const blocked = hasStageMeaning(surfaces, id, 'blocked');
        const cancelled = is(id, moves, blocked, targetOf(machine?.initialState));
        return {
            id,
            label: String(state.label ?? id),
            cancelled,
            blockedEnd: blocked && isCancelledEnd(id, moves, blocked),
            unmarkedEnd: !cancelled &&
                !moves.some((move) => move.from === id && move.to !== id) &&
                !hasStageMeaning(surfaces, id, 'success'),
        };
    });
}
/** The stages a button names itself; undefined when its design says nothing. */
export function chosenBillStages(button) {
    const { lines } = button.target;
    const approved = lines?.kind === 'time' && lines.approvedStateIds?.length
        ? lines.approvedStateIds
        : undefined;
    const gate = button.gateStateIds?.length ? button.gateStateIds : undefined;
    return gate && approved
        ? gate.filter((state) => approved.includes(state))
        : (gate ?? approved);
}
export const listOr = (names) => names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
/** LINES-FOLLOW-1: the lines no bill takes, and what they wait for. */
export const chooseItems = (lines) => `${lines.join(' and ')}: choose ${lines.length === 1 ? 'its item' : 'their items'} first, no bill takes ${lines.length === 1 ? 'it' : 'them'} before.`;
