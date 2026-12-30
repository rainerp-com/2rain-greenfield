/** Identity with a checked type, so a descriptor literal keeps its kind. */
export function defineChangeKind(descriptor) {
    return Object.freeze(descriptor);
}
/**
 * CHANGE-KIND-SCAFFOLD-1 fix: the apply stub `scripts/new-change-kind.mjs`
 * writes accepts a member and changes nothing. The scaffold wraps it here so
 * the descriptor gate (`unfinishedChangeKind`, run over every CHANGE_KINDS
 * entry by change-kind-descriptors.test.ts) stays red until a person writes
 * the real apply and removes the wrapper: an unfinished kind cannot merge.
 */
const UNFINISHED_APPLIES = new WeakSet();
/** The scaffold's placeholder word, spelled so this file does not carry it. */
const TO_DO = /\bTO(?:DO)\b/u;
export function unfinishedApply(apply) {
    UNFINISHED_APPLIES.add(apply);
    return apply;
}
/**
 * Why a descriptor is not finished: an apply still wrapped by
 * `unfinishedApply`, or a to-do marker (the scaffold's placeholder text) in
 * what reaches the AI drafter's prompt
 * (its guidance, its authoring rules, its hidden keys or examples) or the
 * review line. Empty when the kind is finished.
 */
export function unfinishedChangeKind(
// eslint-disable-next-line @typescript-eslint/no-explicit-any
descriptor) {
    const reasons = [];
    if (UNFINISHED_APPLIES.has(descriptor.apply))
        reasons.push('apply is the scaffolded stub that changes nothing');
    const texts = [
        ['drafter guidance', descriptor.drafter.guidance],
        ...descriptor.refusal.rules.map((rule, at) => [`authoring rule ${at + 1}`, rule]),
        ['drafter hidden keys', JSON.stringify(descriptor.drafter.hidden ?? [])],
        ['drafter examples', JSON.stringify(descriptor.drafter.examples ?? [])],
        ['review label', descriptor.builder.reviewLabel('')],
    ];
    for (const [where, text] of texts)
        if (TO_DO.test(text))
            reasons.push(`${where} contains a to-do marker`);
    return reasons;
}
/**
 * `first` in the registry's historical order, then every other descriptor in
 * `all` in registry order: a migrated kind keeps its place in an
 * order-sensitive registry (a drafter prompt, the rules text) and a new kind
 * lands after the migrated ones without editing that registry.
 */
export function inRegistryOrder(all, first) {
    return [...first, ...all.filter((d) => !first.includes(d))];
}
export function changeKindNames(descriptors) {
    return descriptors.map((d) => d.kind);
}
export function upgradeKindNames(descriptors) {
    return descriptors.filter((d) => d.upgrade).map((d) => d.kind);
}
/** DRAFTER_KINDS entries: the drafter input, guidance and hidden keys. */
export function drafterKindEntries(descriptors) {
    return Object.fromEntries(descriptors.map((d) => [
        d.kind,
        {
            input: d.drafter.input,
            guidance: d.drafter.guidance,
            ...(d.drafter.hidden ? { hidden: d.drafter.hidden } : {}),
        },
    ]));
}
/** DRAFTER_SELECTION_SCHEMAS entries of the choice-shaped kinds. */
export function drafterSelectionEntries(descriptors) {
    return Object.fromEntries(descriptors
        .filter((d) => d.drafter.selection)
        .map((d) => [d.kind, d.drafter.input]));
}
/** AUTHORING_RULES entries, keyed by each kind's refusal code. */
export function authoringRuleEntries(descriptors) {
    return Object.fromEntries(descriptors.map((d) => [d.refusal.code, d.refusal.rules]));
}
/** The refusal codes the AI drafter may repair (REPAIRABLE_REFUSAL_CODES). */
export function repairableRefusalCodes(descriptors) {
    return descriptors
        .filter((d) => d.refusal.repairable)
        .map((d) => d.refusal.code);
}
/** The builder offers of each kind with targets (customizationTargets). */
export function changeKindTargets(descriptors, definition) {
    return Object.fromEntries(descriptors.flatMap((d) => d.targets ? [[d.targets.key, d.targets.offers(definition)]] : []));
}
