import { normalizeApplicationPackage, } from '@north-star/canonical-model';
import { diffSemanticModels, } from '@north-star/compiler';
import { CHANGE_SET_EFFECTS, changeKindEffects, changeMemberKindEffects, changeMemberTitle, } from './change-member.js';
import { renderReleaseDiff } from './render.js';
const EFFECT_WORDS = {
    permission: 'permissions',
    posting: 'postings',
    stock: 'stock',
    lifecycle: 'stages',
    price: 'prices and customer access',
};
/** The sentence when nothing was detected: never a claim of no effect. */
export const NO_EFFECT_DETECTED = 'No permission, posting, stock, stage, or price and customer-access change was detected. Detection is by name and kind, so read the whole diff below.';
/**
 * BATCH-247A (PUBLISH-SET-1 follow-up): the assistant's chat text lists at
 * most this many effect lines; the rest are counted and left to the review
 * page, which lists every one.
 */
export const ASSISTANT_EFFECT_LINES = 10;
/**
 * BATCH-247A: a drafted set's detected effects as one chat sentence for the
 * assistant: never a claim that the set has none (the one sentence
 * `NO_EFFECT_DETECTED`), and a long list shortened, saying how many more.
 */
export function changeSetEffectsSentence(set, limit = ASSISTANT_EFFECT_LINES) {
    if (!set)
        return '';
    if (set.effects.length === 0)
        return ` Check first: ${NO_EFFECT_DETECTED}`;
    const shown = set.effects.slice(0, limit);
    const more = set.effects.length - shown.length;
    return ` Check these first: ${shown.map((line) => `change ${String(line.memberIndex + 1)} (${line.title}): ${line.effect}: ${line.detail}`).join('; ')}${more > 0
        ? `; and ${String(more)} more ${more === 1 ? 'effect' : 'effects'}, listed on the Customize review page`
        : ''}.`;
}
/** Changed property names that observe each effect in the definition. */
const OBSERVED = {
    permission: /permission|staffrole|rolekey|grant|narrow/iu,
    posting: /posting|openitem|journal|ledger|tax|settle/iu,
    stock: /stock|itemflow|linefill|inventory/iu,
    // Not the `lifecycle` every construct carries (active or retired).
    lifecycle: /statemachine|transition|approval|linkedstep/iu,
    price: /billing|rateplan|price|customerlink|documentgeneration|documenttemplate|documentfield|signature|consent/iu,
};
/**
 * Builds the preview incrementally: `add` takes the authored package after
 * each member, in member order (the applier's hook), so only the previous
 * member's normalized state is held, never all of them.
 */
export function changeSetPreviewBuilder(members, before) {
    const sections = [];
    let previous = stateOf(before);
    // Review L1: members that could not be shown alone; the next shown
    // section includes their changes and says so.
    let carried = [];
    return {
        add(memberIndex, authored) {
            const member = members[memberIndex];
            const title = changeMemberTitle(member);
            let current;
            try {
                current = stateOf(normalizeApplicationPackage({
                    ...authored,
                    package: {
                        ...authored.package,
                        provenance: previous.definition.package
                            .provenance,
                    },
                }));
            }
            catch (error) {
                sections[memberIndex] = unshown(memberIndex, member, title, error);
                carried.push(memberIndex);
                return;
            }
            sections[memberIndex] = memberSection(memberIndex, member, title, previous, current, carried);
            carried = [];
            previous = current;
        },
        finish() {
            const all = members.map((member, memberIndex) => sections[memberIndex] ??
                unshown(memberIndex, member, changeMemberTitle(member), new Error('the member was not applied')));
            const effects = all.flatMap((section) => [
                ...(section.unclassified
                    ? [
                        Object.freeze({
                            memberIndex: section.memberIndex,
                            title: section.title,
                            effect: 'unclassified',
                            detail: `the effect table has no entry for the kind ${section.kind}, so its effects were not checked; read its section`,
                        }),
                    ]
                    : []),
                ...section.effects.map((effect) => Object.freeze({
                    memberIndex: section.memberIndex,
                    title: section.title,
                    effect,
                    detail: effectDetail(section, effect),
                })),
            ]);
            return Object.freeze({
                memberCount: members.length,
                effects: Object.freeze(effects),
                members: Object.freeze(all),
                text: previewText(members.length, effects, all),
            });
        },
    };
}
/** The preview from the state before the set and the state after each member. */
export function previewChangeSet(input) {
    const builder = changeSetPreviewBuilder(input.members, input.before);
    input.after.forEach((authored, index) => builder.add(index, authored));
    return builder.finish();
}
function stateOf(definition) {
    return {
        definition,
        sections: new Map(Object.entries(definition).map(([key, value]) => [
            key,
            JSON.stringify(value),
        ])),
    };
}
function unshown(memberIndex, member, title, error) {
    // The whole-set diff still covers the member; this section says plainly
    // why it has no separate view (never a silent gap). Its kind's effects
    // are still listed at the top.
    const section = Object.freeze({
        memberIndex,
        kind: member.kind,
        title,
        effects: Object.freeze(CHANGE_SET_EFFECTS.filter((e) => changeMemberKindEffects(member).includes(e))),
        unclassified: changeKindEffects(member.kind) === null,
        entityIds: Object.freeze([]),
        lines: Object.freeze([
            `This change cannot be shown apart from the changes after it (${error instanceof Error ? error.message : String(error)}). The whole-set diff includes it.`,
        ]),
    });
    return section;
}
const details = new WeakMap();
function effectDetail(section, effect) {
    return (details.get(section)?.get(effect) ??
        `${EFFECT_WORDS[effect]}, by its kind (${section.kind})`);
}
function memberSection(memberIndex, member, title, previous, current, carried = []) {
    const from = previous.definition;
    const to = current.definition;
    const packageId = to.package.packageId;
    const changes = diffSemanticModels(from, to).filter((change) => change.subjectId !== packageId);
    const rendered = renderReleaseDiff({
        diff: { changes },
        from: from,
        to: to,
        storage: [],
    });
    // The renderer closes with three fixed lines (a blank, the stored-data and
    // the roll-back sentences of a whole release); a member section drops
    // exactly those. Review M1: never cut at a blank line inside the text (a
    // consent may have several paragraphs).
    const lines = [
        ...(carried.length
            ? [
                `This section also includes ${carried.map((i) => `change ${String(i + 1)}`).join(', ')}, which cannot be shown on its own.`,
            ]
            : []),
        ...withoutReleaseTail(rendered.lines),
    ];
    const changed = changedSections(previous, current);
    const keys = changedKeys(from, to, changed);
    const found = new Map();
    const permissions = changes.filter((c) => /permission/iu.test(c.constructKind));
    const stages = changes.filter((c) => /state|transition|machine/iu.test(c.constructKind));
    for (const effect of CHANGE_SET_EFFECTS) {
        const counted = effect === 'permission' && permissions.length
            ? `${countSentence(permissions, 'permission')}${permissions.some((c) => c.changeKind === 'added') ? ' (staff roles decide who holds a new permission; a role given every permission holds it at once)' : ''}`
            : effect === 'lifecycle' && stages.length
                ? countSentence(stages, 'stage rule')
                : null;
        // A counted section is not repeated property by property.
        const named = [
            ...new Set(keys
                .map((key) => observedPath(key, effect))
                .filter((key) => key !== null &&
                !(counted &&
                    (effect === 'permission'
                        ? /^permissions(\.|$)/u
                        : /^stateMachines(\.|$)/u).test(key)))),
        ].sort();
        const parts = [
            ...(counted ? [counted] : []),
            ...(named.length ? [`changes ${named.join(', ')}`] : []),
        ];
        if (parts.length)
            found.set(effect, parts.join('; '));
    }
    const byKind = changeKindEffects(member.kind);
    for (const effect of changeMemberKindEffects(member))
        if (!found.has(effect))
            found.set(effect, `${EFFECT_WORDS[effect]}, by its kind (${member.kind})`);
    const effects = CHANGE_SET_EFFECTS.filter((effect) => found.has(effect));
    const section = Object.freeze({
        memberIndex,
        kind: member.kind,
        title,
        effects: Object.freeze(effects),
        unclassified: byKind === null,
        entityIds: Object.freeze(touchedEntities(from, to, changes.map((c) => c.subjectId), changed)),
        lines: Object.freeze([...lines]),
    });
    details.set(section, found);
    return section;
}
function withoutReleaseTail(lines) {
    const n = lines.length;
    return n >= 3 &&
        lines[n - 3] === '' &&
        lines[n - 2].startsWith('Stored data:') &&
        lines[n - 1].startsWith('Rolling back ')
        ? lines.slice(0, -3)
        : lines;
}
function changedSections(previous, current) {
    return [
        ...new Set([...previous.sections.keys(), ...current.sections.keys()]),
    ].filter((key) => previous.sections.get(key) !== current.sections.get(key));
}
function countSentence(changes, noun) {
    const by = (kind) => changes.filter((change) => change.changeKind === kind).length;
    return ['added', 'changed', 'removed']
        .filter((kind) => by(kind) > 0)
        .map((kind) => `${String(by(kind))} ${noun}${by(kind) === 1 ? '' : 's'} ${kind}`)
        .join(', ');
}
// Review L2: `entityId` last, so sections with several rows per entity
// (document fields, taxes, open items) key each row by its own id.
const ID_KEYS = [
    'fieldId',
    'operationId',
    'permissionId',
    'relationId',
    'surfaceId',
    'queryId',
    'machineId',
    'id',
    'entityId',
];
function idOf(value) {
    if (typeof value !== 'object' || value === null)
        return null;
    for (const key of ID_KEYS) {
        const id = value[key];
        if (typeof id === 'string')
            return id;
    }
    return null;
}
/**
 * The definition's changed places, as dotted property paths at any depth
 * ("section", "section.property", "section.property.inner", ...; keyed rows
 * are matched by id, array positions are not named), so an effect is
 * observed in what the member changed wherever it sits (review M3: a change
 * deep under a property whose name does not match is still seen), not only
 * inferred from its kind.
 */
function changedKeys(from, to, sections) {
    const out = new Set();
    for (const key of sections) {
        out.add(key);
        changedPaths(from[key], to[key], key, out, 0);
    }
    return [...out].sort();
}
const MAX_PATH_DEPTH = 12;
function changedPaths(a, b, path, out, depth) {
    if (depth > MAX_PATH_DEPTH)
        return;
    if (Array.isArray(a) || Array.isArray(b)) {
        for (const [before, after] of changedRows(a, b))
            changedPaths(before, after, path, out, depth + 1);
        return;
    }
    if (!isObject(a) && !isObject(b))
        return;
    const x = isObject(a) ? a : {};
    const y = isObject(b) ? b : {};
    for (const p of changedProps(x, y)) {
        out.add(`${path}.${p}`);
        changedPaths(x[p], y[p], `${path}.${p}`, out, depth + 1);
    }
}
/** A changed path, cut after its first property name that observes `effect`. */
function observedPath(key, effect) {
    const parts = key.split('.');
    const at = parts.findIndex((part) => OBSERVED[effect].test(part));
    return at < 0 ? null : parts.slice(0, at + 1).join('.');
}
/** Keyed rows of two versions of a section that differ (added, removed or changed). */
function changedRows(a, b) {
    const rows = new Map();
    for (const row of Array.isArray(a) ? a : []) {
        const id = idOf(row);
        if (id)
            rows.set(id, [row, undefined]);
    }
    for (const row of Array.isArray(b) ? b : []) {
        const id = idOf(row) ?? JSON.stringify(row);
        rows.set(id, [rows.get(id)?.[0], row]);
    }
    return [...rows.values()].filter(([before, after]) => before !== after && JSON.stringify(before) !== JSON.stringify(after));
}
function changedProps(a, b) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((p) => JSON.stringify(a[p]) !== JSON.stringify(b[p]));
}
function isObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** Entity ids the changed constructs and keyed rows belong to. */
function touchedEntities(from, to, subjectIds, sections) {
    const entities = new Set();
    const entityIds = new Set((to.entities ?? []).map((e) => String(e.entityId)));
    for (const id of subjectIds)
        if (entityIds.has(id))
            entities.add(id);
    // Every changed row of a changed section (constructs, postings, stock,
    // documents): the entities it names.
    for (const key of sections)
        for (const [before, after] of changedRows(from[key], to[key])) {
            collectEntityRefs(before, entityIds, entities, 0);
            collectEntityRefs(after, entityIds, entities, 0);
        }
    return [...entities].sort();
}
function collectEntityRefs(value, entityIds, into, depth) {
    if (depth > 3 || typeof value !== 'object' || value === null)
        return;
    if (Array.isArray(value)) {
        for (const item of value)
            collectEntityRefs(item, entityIds, into, depth + 1);
        return;
    }
    for (const [key, inner] of Object.entries(value)) {
        if (typeof inner === 'string') {
            if ((key === 'entityId' || key === 'targetId' || /entity$/iu.test(key)) &&
                entityIds.has(inner))
                into.add(inner);
        }
        else
            collectEntityRefs(inner, entityIds, into, depth + 1);
    }
}
function previewText(count, effects, sections) {
    const lines = [
        `This set publishes ${String(count)} changes together; one refused change refuses them all.`,
        '',
        'Effects to check first:',
    ];
    if (effects.length === 0)
        lines.push(`  ${NO_EFFECT_DETECTED}`);
    for (const line of effects)
        lines.push(`  Change ${String(line.memberIndex + 1)} (${line.title}): ${line.effect === 'unclassified' ? 'effects not checked' : EFFECT_WORDS[line.effect]}: ${line.detail}.`);
    for (const section of sections) {
        lines.push('');
        lines.push(`Change ${String(section.memberIndex + 1)} of ${String(count)}: ${section.title}`);
        for (const line of section.lines)
            lines.push(`  ${line}`);
    }
    return lines.join('\n');
}
/**
 * PUBLISH-SET-1: the members whose own diffs touch an entity, for a failing
 * verification scenario (its entity and operation).
 */
export function membersTouchingEntity(preview, entityId) {
    return preview.members
        .filter((member) => member.entityIds.includes(entityId))
        .map((member) => ({
        memberIndex: member.memberIndex,
        title: member.title,
    }));
}
/** The sentence a failing scenario is reported with, members named. */
export function describeScenarioFailure(preview, failure) {
    const members = membersTouchingEntity(preview, failure.entityId);
    return [
        `Verification failed on ${failure.entityId}${failure.operationId ? `, operation ${failure.operationId}` : ''} (scenario ${failure.scenarioId}): ${failure.message}`,
        members.length
            ? `Changes that touch it: ${members.map((m) => `${String(m.memberIndex + 1)} (${m.title})`).join(', ')}.`
            : 'No change in this set was detected touching it directly.',
    ].join(' ');
}
