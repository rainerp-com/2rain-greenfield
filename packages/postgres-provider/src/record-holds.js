import { blockedStatesOf, stepDoes, } from '../../canonical-model/src/record-hold.js';
/** The refusal of a by-hand (or raced) move while a record still holds. */
export const RECORD_STILL_HELD = 'MODULE_RECORD_STILL_HELD';
/** The copies a step makes onto the record it opens, by the links' own IDs. */
const openingsOf = (catalog) => catalog.flatMap((operation) => operation.lifecycle !== 'retired' && operation.opens
    ? [
        {
            opens: operation.opens,
            opener: operation.effect.kind === 'transitionStateEffect'
                ? operation.effect.entity.targetId
                : null,
        },
    ]
    : []);
const linksByCatalog = new WeakMap();
/** Every link with a step into or out of a stage that stops bookings, and
 * every one onto which a step copies such a link when it opens a record: that
 * record has the other one from then on (`record_hold_links`, 0266). */
export function holdLinks(catalog) {
    const known = linksByCatalog.get(catalog);
    if (known)
        return known;
    const moves = catalog.flatMap((operation) => operation.lifecycle !== 'retired' &&
        operation.effect.kind === 'transitionStateEffect'
        ? [operation]
        : []);
    const links = new Map();
    for (const move of moves)
        for (const step of move.effect.linkedSteps ?? []) {
            // COMPANY-RULES-1: a rule's step never takes; the SQL does not read it.
            if (step.rule)
                continue;
            const effect = step.operationKind === 'move'
                ? moves.find((one) => one.operationId === step.operationId)?.effect
                : undefined;
            if (!effect || !step.relationId || links.has(step.relationId))
                continue;
            const stopped = blockedStatesOf(catalog, step.targetEntityId, effect.stateFieldId);
            if (stopped.has(effect.fromStateId) || stopped.has(effect.toStateId))
                links.set(step.relationId, {
                    entityId: move.effect.entity.targetId,
                    relationId: step.relationId,
                    heldEntityId: step.targetEntityId,
                    heldStateFieldId: effect.stateFieldId,
                    stopped,
                    readQueryId: move.readBackQueryId,
                });
        }
    const openings = openingsOf(catalog);
    for (let grown = true; grown;) {
        grown = false;
        for (const { opens, opener } of openings)
            for (const { from, to } of opens.header ?? []) {
                const over = links.get(from);
                // READ-RIGHT-1: the read its own create answers with.
                const get = catalog.find((one) => one.lifecycle !== 'retired' &&
                    one.effect.kind === 'createRecordEffect' &&
                    one.effect.entity.targetId === opens.entityId);
                if (!get || over?.entityId !== opener || links.has(to))
                    continue;
                links.set(to, {
                    ...over,
                    entityId: opens.entityId,
                    relationId: to,
                    readQueryId: get.readBackQueryId,
                });
                grown = true;
            }
    }
    const found = [...links.values()].map((link) => openings.some(({ opens }) => opens.entityId === link.entityId &&
        (opens.header?.some(({ to }) => to === link.relationId) ||
            opens.links.some(({ relationId, to }) => to === 'booked' && relationId === link.relationId)))
        ? { ...link, opened: true }
        : link);
    if (Object.isFrozen(catalog))
        linksByCatalog.set(catalog, found);
    return found;
}
/**
 * GREEN-TAG-1: over which links the record this move opens takes over what the
 * record of the move has. Whoever is asked decides with `takesOver` for each.
 */
export function passedLinks(catalog, operation) {
    const { effect, opens } = operation;
    if (!opens?.header || effect.kind !== 'transitionStateEffect')
        return [];
    const own = effect;
    return opens.header.flatMap(({ from, to }) => {
        const link = holdLinks(catalog).find((one) => one.relationId === from && one.entityId === own.entity.targetId);
        if (!link)
            return [];
        const step = own.linkedSteps?.find((one) => one.operationKind === 'move' && one.relationId === from);
        const moved = catalog.find((one) => one.operationId === step?.operationId);
        return [
            {
                from: link,
                to,
                ...(step &&
                    moved?.effect.kind === 'transitionStateEffect' && {
                    step: {
                        from: moved.effect.fromStateId,
                        to: moved.effect.toStateId,
                    },
                }),
            },
        ];
    });
}
/**
 * Whether the opened record has it from this move on: it stands in a stage
 * that stops bookings after the move, and the move's own step was to take it
 * into one, or, where the move has no step over the link, its record had it.
 * A step that brings it back never passes it on, also where another record's
 * hold keeps it where it is.
 */
export const takesOver = ({ from, step }, had, after) => after !== null &&
    from.stopped.has(after) &&
    (step ? from.stopped.has(step.to) : had);
/** Whether nobody can press anything on a record in this stage any more. */
const isLast = (catalog, entityId, stateId) => !catalog.some(({ lifecycle, effect }) => lifecycle !== 'retired' &&
    effect.kind === 'transitionStateEffect' &&
    effect.entity.targetId === entityId &&
    effect.fromStateId === stateId);
/**
 * The links over which a move lets go because it finishes a record that a
 * step opened (`record_hold_finish`, 0266, does it for every mover): no
 * action leaves the stage it leads to, and it has no step of its own there.
 */
export function finishedLinks(catalog, effect) {
    if (effect.kind !== 'transitionStateEffect')
        return [];
    const own = effect;
    if (own.cancels || !isLast(catalog, own.entity.targetId, own.toStateId))
        return [];
    return holdLinks(catalog).filter((link) => link.opened &&
        link.entityId === own.entity.targetId &&
        !own.linkedSteps?.some((step) => !step.rule &&
            step.operationKind === 'move' &&
            step.relationId === link.relationId));
}
/** What the linked step of this move does to the record it names. A list moves
 * it over one link once at most; a hand-over before that says nothing here. */
export function stepOf(catalog, source, relationId, step) {
    const stopped = blockedStatesOf(catalog, step.entity.targetId, step.stateFieldId);
    const asked = source.effect.linkedSteps?.some((one) => one.rule !== undefined && one.relationId === relationId) === true;
    return {
        stopped,
        does: stepDoes({
            from: step.fromStateId,
            to: step.toStateId,
            keeps: source.effect.linkedSteps?.find((one) => one.operationKind === 'move' && one.relationId === relationId)?.keeps,
            // COMPANY-RULES-1: a kind of its own.
            asked,
        }, source.effect.cancels === true, stopped),
    };
}
/**
 * The links over which this record may be held, for a move that would let it
 * be booked again; empty for any other. The state writer refuses such a move,
 * by hand or by a step, while a record holds it.
 */
export function linksThatHold(catalog, effect) {
    if (effect.kind !== 'transitionStateEffect')
        return [];
    const { entity, stateFieldId, fromStateId, toStateId } = effect;
    return holdLinks(catalog).filter((link) => link.heldEntityId === entity.targetId &&
        link.heldStateFieldId === stateFieldId &&
        link.stopped.has(fromStateId) &&
        !link.stopped.has(toStateId));
}
/** Runs one statement as the runtime login, the only one that may ask; a
 * writer's module role is put back after it. */
export async function asRuntime(client, run) {
    const role = 'north_star_module_runtime';
    const { rows } = await client.query('SELECT current_user::text AS role');
    if (rows[0]?.role !== role)
        return run();
    await client.query('RESET ROLE');
    const answer = await run();
    await client.query(`SET LOCAL ROLE ${role}`);
    return answer;
}
/**
 * The live records that hold this one. The caller has the held record's row
 * locked, and whoever takes or lets go locks that row too, so a hold is never
 * missed: the later of the two waits.
 */
export async function readHolds(client, releaseId, links, heldId, asking) {
    if (!links.length)
        return { holders: [], had: false };
    const { rows } = await asRuntime(client, () => client.query('SELECT north_star_internal.record_holds_of($1,$2,$3,$4,$5,$6,$7) AS holds', [
        releaseId,
        links[0].heldEntityId,
        heldId,
        links.map((link) => link.relationId),
        [...links[0].stopped],
        asking?.recordId ?? null,
        asking?.relationId ?? null,
    ]));
    return rows[0].holds;
}
/**
 * The record a link stands for now. The link stays as it was signed; a booking
 * of the holder that exchanged its record (UNIT-EXCHANGE-1) has another one,
 * and that is the one the holder's own actions move and wait for, also once
 * that booking is returned or cancelled. `taking`: only a step that starts
 * where the linked record can be booked begins again with the link then.
 */
export async function unitNow(client, releaseId, holder, relationId, linkedEntityId, linkedId, taking) {
    const { rows } = await asRuntime(client, () => client.query("SELECT north_star_internal.record_holds_of($1,$2,$3,'{}','{}',$4,$5,$6,$7) AS holds", [
        releaseId,
        linkedEntityId,
        linkedId,
        holder.recordId,
        relationId,
        holder.entityId,
        taking,
    ]));
    return rows[0].holds.now;
}
/** Runs `write` as part of the governed write of `operationId`. The booking
 * engine names no governed action of its own, and a posting or a write before
 * this has sealed its own. What stood here stands again afterwards. */
async function underAction(client, operationId, write) {
    const action = async (value) => client.query("SELECT set_config('north_star.creation_action',$1,true)", [
        value,
    ]);
    const { rows } = await client.query("SELECT current_setting('north_star.creation_action',true) AS before");
    await action(operationId);
    const written = await write();
    await action(rows[0].before ?? '');
    return written;
}
/**
 * After an exchange inside a booking, in its transaction: the record that
 * booked has the other one from that instant, where it had the first. Both
 * routes of the booking engine come here, with and without stock. Its writer
 * reads the instant from the booking's own event. Answers whether a hold was
 * passed on: not on the same press again, and not where there was none.
 */
export async function writeExchange(client, given) {
    if (!given.links.length)
        return false;
    return asRuntime(client, () => underAction(client, given.operationId, async () => {
        let passed = false;
        for (const link of given.links) {
            const written = await client.query('SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6,$7,$8) AS passed', [
                given.releaseId,
                'exchanged',
                link.entityId,
                given.holderId,
                link.relationId,
                given.operationId,
                given.bookingId,
                given.unitId,
            ]);
            passed ||= written.rows[0].passed;
        }
        return passed;
    }));
}
/**
 * The stage into which a record's own step put the record it has: that of the
 * step of `by`, the move its hold names. Null where the release has no such
 * step (a record that was opened about it).
 */
export function stagePutBy(catalog, by) {
    const move = (operationId) => catalog.find((one) => one.operationId === operationId &&
        one.effect.kind === 'transitionStateEffect')?.effect;
    const step = move(by.operationId)?.linkedSteps?.find((one) => one.operationKind === 'move' && one.relationId === by.relationId);
    return move(step?.operationId)?.toStateId ?? null;
}
/** Carries the refusal of the unit's own action through a stock posting, which
 * would read any other error as its own. */
export class ExchangeMoveRefused extends Error {
    cause;
    constructor(cause) {
        super('exchange stage');
        this.cause = cause;
    }
}
/**
 * GREEN-TAG-1, in the transaction of the move that opened `opened`: it has
 * from now on what the record of the move had, at the instant that one let it
 * go. The writer reads both links itself and refuses any other caller.
 */
export async function writeOpened(client, releaseId, opened, link, openerId, operationId) {
    await asRuntime(client, () => underAction(client, operationId, () => client.query('SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6,NULL,NULL,NULL,$7,$8)', [
        releaseId,
        'opened',
        opened.entityId,
        opened.recordId,
        link.to,
        operationId,
        openerId,
        link.from.relationId,
    ])));
}
/** The same where the opened record has it already: its opener lets go. */
export async function writePassed(client, releaseId, openerId, { from }, operationId) {
    await asRuntime(client, () => underAction(client, operationId, () => writeHold(client, releaseId, 'letGo', { entityId: from.entityId, recordId: openerId }, from.relationId, operationId)));
}
/** The links over which a record that books may have what it books. */
export const exchangedLinks = (catalog, booking) => holdLinks(catalog).filter((link) => link.entityId === booking?.ownerEntity &&
    link.heldEntityId === booking.resourceEntity);
/** Writes, in the caller's transaction, what this move of the holder did:
 * `relationId` null stands for all of its links. */
export async function writeHold(client, releaseId, what, holder, relationId, operationId) {
    await asRuntime(client, () => client.query('SELECT platform.record_hold_write($1,$2,$3,$4,$5,$6)', [
        releaseId,
        what,
        holder.entityId,
        holder.recordId,
        relationId,
        operationId,
    ]));
}
/**
 * After a record's own move or archive: a cancelled or archived one lets go of
 * all it has, any other move changes nothing. A type no step of which takes
 * anything has nothing to say. (What the move's own step did is written by
 * `runLinkedMove`, once the other record moved.)
 */
export async function writeOwnMove(client, view, catalog, holder, operationId, ends) {
    if (holdLinks(catalog).some((link) => link.entityId === holder.entityId))
        await writeHold(client, view.release.releaseId, ends ? 'letGo' : 'moved', holder, null, operationId);
}
