import { canonicalAuthoredProjection, isParsedPackage, } from '@north-star/canonical-model';
/**
 * CUSTOMIZE-OPEN-1: what the Customize page works out from one release's
 * definition, once. A definition parsed from stored bytes is deep-frozen and
 * is the same object for the same bytes only (`normalize.ts` compares them in
 * full), so what is kept here belongs to exact content: a go-live, a rollback
 * or a second company brings other bytes, or the very same ones. It lives as
 * long as its definition, of which the parse keeps the last eight. Only pure
 * functions of the definition are kept, frozen: never who asks, what they may
 * read, or a record.
 */
const projections = new WeakMap();
const kept = new WeakMap();
function deepFreeze(value) {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach((entry) => deepFreeze(entry));
    }
    return value;
}
/**
 * The authored projection of a parsed release, frozen and shared by every
 * form of the page. A definition from anywhere else is projected afresh.
 */
export function releaseAuthored(definition) {
    const project = () => canonicalAuthoredProjection(definition);
    if (!isParsedPackage(definition))
        return project();
    let authored = projections.get(definition);
    if (!authored) {
        authored = deepFreeze(project());
        projections.set(definition, authored);
        // The parse proved that this projection normalizes to this definition.
        kept.set(authored, new Map([['catalogDefinition', definition]]));
    }
    return authored;
}
/**
 * `compute()`, once per `releaseAuthored` projection and `key`; for any other
 * source (one still being changed) it is computed each time.
 */
export function oncePerRelease(authored, key, compute) {
    const facts = typeof authored === 'object' && authored !== null
        ? kept.get(authored)
        : undefined;
    if (!facts)
        return compute();
    if (!facts.has(key))
        facts.set(key, deepFreeze(compute()));
    return facts.get(key);
}
