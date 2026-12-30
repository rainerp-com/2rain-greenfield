/**
 * BUTTON-ACTS-1: what a change says of engines' buttons is worked out here,
 * while it is DRAFTED, and stored in its bytes. Nothing here runs when a
 * recorded change is applied again.
 */
import { layoutDigest, } from '../../canonical-model/src/layout.js';
import { allPopupOptions, hasRoomForButton, sameScanStart, stepOptions, } from '../../canonical-model/src/popup-actions.js';
import { buttonOffers } from '../../canonical-model/src/step-catalog.js';
import { engineButtonProblem } from './apply/popup.js';
import { bringsButtons } from './brings-buttons.js';
import { MAX_CUSTOMIZATION_CHANGE_PATCHES, } from './patch.js';
/** What a change brings along, said by the descriptor of its kind. */
const bringsOf = (member) => bringsButtons(member.kind);
export const bringsEngineButtons = (change) => (change.kind === 'changeSet' ? change.patches : [change]).some((member) => bringsOf(member) !== undefined);
const eachMember = (change, map) => {
    if (change.kind !== 'changeSet')
        return map(change);
    const patches = change.patches.map((member) => map(member));
    return patches.every((member, at) => member === change.patches[at])
        ? change
        : { ...change, patches };
};
/** An author sends no such buttons: they are written below. */
export const withoutEngineButtons = (change) => eachMember(change, (member) => {
    if (!bringsOf(member) || !('buttons' in member))
        return member;
    const { buttons: _buttons, ...rest } = member;
    void _buttons;
    return rest;
});
/** An ID that is the same however often the same change is drafted. */
const fixedUuid = (of) => {
    const hex = layoutDigest({ of });
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
/** A button as the platform words it: every question is asked. */
const plainButton = (option, label, everyPage = false) => {
    if (option.target.kind !== 'engineAction')
        throw new Error('Only an engine’s action has a button written for it.');
    const { action } = option.target;
    const [namespace, local] = option.surface.split(':surface.');
    return {
        schemaVersion: 'v6',
        surface: option.surface,
        slot: option.slot,
        ...(everyPage
            ? { place: 'everyPage' }
            : option.place && option.place !== 'record' && { place: option.place }),
        actionId: `${namespace}:action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${local}`,
        revisionId: fixedUuid([option.surface, action]),
        predecessor: null,
        status: 'active',
        label: { schemaVersion: 'v6', text: label },
        target: option.target,
        inputs: option.fields.map((field) => ({
            schemaVersion: 'v6',
            binding: field.id,
            contractVersion: field.contractVersion,
            source: { schemaVersion: 'v6', kind: 'userEntry' },
        })),
    };
};
/** The pages of a record type, with what engines offer on each. */
const pagesOf = (design, entityId) => {
    const definition = design;
    const offers = buttonOffers(definition);
    return definition.surfaces.flatMap((surface) => {
        const query = definition.queries.find(({ queryId }) => queryId ===
            surface.dataSource?.targetId);
        const of = query?.sourceEntity
            ?.targetId;
        return of === entityId && surface.lifecycle !== 'retired'
            ? [{ surface, options: stepOptions(definition, surface, offers, false) }]
            : [];
    });
};
/**
 * The change with the buttons its engines bring written into it, worked out from
 * the design it leads to (`candidate`, with or without these buttons in it).
 * Each is written once for a page: where the live design has one already,
 * renamed or taken off, or its place is full, none is written.
 */
export function withEngineButtons(change, live, candidate) {
    const written = new Set();
    return eachMember(withoutEngineButtons(change), (member) => {
        const brought = [
            bringsOf(member)?.(member, candidate) ?? [],
        ].flat();
        if (!brought.length)
            return member;
        const before = new Set(live.surfaces.flatMap((surface) => (surface.popupActions ?? []).flatMap(({ target, surface: page }) => target.kind === 'engineAction' ? [`${page} ${target.action}`] : [])));
        // One on every page is brought once: a company that has it, moved it or took
        // it off does not get it back with another type.
        const everywhere = new Set(live.surfaces.flatMap((surface) => (surface.popupActions ?? []).flatMap(({ target }) => target.kind === 'engineAction' ? [target.action] : [])));
        const buttons = brought.flatMap(({ entityId, acts }) => pagesOf(candidate, entityId).flatMap(({ surface, options }) => {
            const mine = [];
            for (const { action, label, everyPage } of acts) {
                if (everyPage &&
                    (surface.surfaceRole !== 'record' || everywhere.has(action)))
                    continue;
                const option = options.find(({ engine }) => engine?.kind === action);
                if (!option || option.idle)
                    continue;
                const button = plainButton(option, label ?? option.label, everyPage);
                if (before.has(`${option.surface} ${action}`) ||
                    written.has(button.actionId) ||
                    // Another button of the same change does it already.
                    option.existing.some(({ revisionId }) => revisionId !== button.revisionId) ||
                    // Looked at again, the candidate has these very buttons already.
                    !hasRoomForButton([
                        ...(surface.popupActions ?? []).filter(({ actionId }) => actionId !== button.actionId &&
                            !mine.some((one) => one.actionId === actionId)),
                        ...mine,
                    ], button))
                    continue;
                if (everyPage)
                    everywhere.add(action);
                written.add(button.actionId);
                mine.push(button);
            }
            return mine;
        }));
        return buttons.length
            ? { ...member, buttons }
            : member;
    });
}
/** What engines offer on a page that never had a button for it: a company that
 * turned an engine on before its buttons were there adds them in one press. */
export const actsWithoutButton = (options) => options.filter(({ engine, idle, existing, full }) => engine && !engine.button.anywhere && !idle && !full && !existing.length);
/** One recorded change holds 65,536 bytes; what is around them needs some. */
const MOST_BYTES = 60_000;
/** One change that adds the plain buttons of these, for one press: as many as
 * fit in it. The rest stays without a button and is offered again. */
export function addPlainButtons(options) {
    let bytes = 0;
    const patches = options
        .map((option) => ({
        ...plainButton(option, option.label),
        kind: 'addPopupActionRevision',
    }))
        .filter((patch, at) => {
        bytes += Buffer.byteLength(JSON.stringify(patch)) + 1;
        return at < MAX_CUSTOMIZATION_CHANGE_PATCHES && bytes <= MOST_BYTES;
    });
    const [only, ...more] = patches;
    if (!only)
        return null;
    return more.length ? { kind: 'changeSet', patches } : only;
}
/**
 * Why a change's own buttons of engines cannot be drafted as they are, asked of
 * the design they lead to. Asked while drafting only: applying a recorded change
 * never fails for what an engine or a field says by then.
 */
export function engineButtonsProblem(change, candidate) {
    const members = change.kind === 'changeSet' ? change.patches : [change];
    const definition = candidate;
    let options;
    for (const member of members) {
        if (member.kind !== 'addPopupActionRevision' ||
            member.target.kind !== 'engineAction' ||
            member.status !== 'active' ||
            // Changed again by a later member of the same change.
            members.some((later) => later.kind === 'addPopupActionRevision' &&
                later.predecessor === member.revisionId))
            continue;
        const { kind: _kind, ...revision } = member;
        void _kind;
        options ??= allPopupOptions(definition);
        const problem = engineButtonProblem(options, revision);
        if (problem)
            return problem;
    }
    return scanStartsProblem(members, definition);
}
/** SCAN-1: a scan starts one button, and every page has an act once. Asked of
 * what this change touches. */
function scanStartsProblem(members, { surfaces }) {
    const touched = new Set(members.flatMap((member) => member.kind === 'addPopupActionRevision' && member.scan
        ? [member.surface]
        : []));
    const all = surfaces.flatMap((surface) => (surface.popupActions ?? []));
    for (const member of members) {
        if (member.kind !== 'addPopupActionRevision')
            continue;
        const other = member.status === 'active' &&
            member.place === 'everyPage' &&
            all.find(({ actionId, status, place, target }) => actionId !== member.actionId &&
                status === 'active' &&
                place === 'everyPage' &&
                target.kind === 'engineAction' &&
                member.target.kind === 'engineAction' &&
                target.action === member.target.action);
        if (other)
            return `“${other.label.text}” does the same and stands on every page already, so a second one would not show. Change that button, or let this one stand somewhere else.`;
    }
    for (const surface of surfaces) {
        if (!touched.has(String(surface.surfaceId)))
            continue;
        const twice = sameScanStart((surface.popupActions ?? []));
        if (twice)
            return `A scan would start both “${twice[0].label.text}” and “${twice[1].label.text}”. Let it start one of them, or give each another condition.`;
    }
    return null;
}
