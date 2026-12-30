import { z } from 'zod';
import { compareCodeUnits } from './diagnostics.js';
/**
 * BOM-3a (`docs/design-notes/BOM-PLANNING.md` §4, design read amendments
 * 8-10): "Lines can contain another list". A line of record type S may link
 * to another record of S; the platform keeps S acyclic and explodes it to any
 * depth with quantities multiplied.
 *
 * The compiled binding rides the line table's create operation (the writer
 * that adds an edge), as `lineStock` rides a Take draft. The write guard
 * (`postgres-provider/src/structure-guard.ts`) and the reads
 * (`postgres-provider/src/structure-read.ts`) find it by scanning the pinned
 * operation catalog; nothing else in the runtime knows a structure exists.
 */
export const STRUCTURE_BINDING_VERSION = 'structure/v1';
/**
 * Reader rung 117 (operation family). A runtime that cannot read the binding
 * would skip the acyclic check on every edge write, so a release declaring
 * one is refused below it. Renumbered at merge (`renumber-rungs`).
 */
export const STRUCTURE_OPERATION_READER = 117;
/** Bounds (design D7, invariant I5): each refused by name, never truncated. */
export const STRUCTURE_MAXIMUM_DEPTH = 8;
export const STRUCTURE_MAXIMUM_ROWS = 5000;
const id = z
    .string()
    .max(180)
    .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);
export const StructureBinding = z.strictObject({
    bindingVersion: z.literal(STRUCTURE_BINDING_VERSION),
    /** S: the tenant, company-owned record type ("Parts list"). */
    entity: id,
    /** S's line table. */
    lineEntity: id,
    /** The line table's parent relation (line -> S). */
    lines: id,
    /** The optional line link to S ("Sub-list"). */
    child: id,
    /** S's first field: names a list in every refusal. */
    title: id,
    /** Line number field: how many of the child or item per one S. */
    quantity: id,
    /** S header number "This list makes" (absent = 1). */
    batch: id.optional(),
    /** Line link to an Item (a leaf part). */
    item: id.optional(),
    /** S header link to Item: the item this list makes (planning, §6). */
    makes: id.optional(),
    /** S header yes/no "Default list for this item" (D8). */
    isDefault: id.optional(),
    /** Line yes/no "Build inside" (D6); absent = a child line always explodes. */
    explode: id.optional(),
});
const record = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value, key) => record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value) => record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;
/** Every active operation of a definition or catalog carrying the binding. */
export function structureBindings(value) {
    return rows(value, 'operations').flatMap((operation) => Object.hasOwn(operation, 'structure') && operation.lifecycle !== 'retired'
        ? [
            {
                operationId: String(operation.operationId),
                binding: StructureBinding.parse(operation.structure),
            },
        ]
        : []);
}
/**
 * What the executing catalog must carry, byte for byte, of the declaration:
 * each active operation's ID and binding, in operation order.
 */
export function structureCatalogTerms(value) {
    return rows(value, 'operations')
        .filter((operation) => Object.hasOwn(operation, 'structure') &&
        operation.lifecycle !== 'retired')
        .map((operation) => [operation.operationId, operation.structure])
        .sort((a, b) => compareCodeUnits(String(a[0]), String(b[0])));
}
/** Whether a definition or catalog declares any structure (raises the rung). */
export function declaresStructure(value) {
    return rows(value, 'operations').some((operation) => Object.hasOwn(operation, 'structure'));
}
const NUMBER_KINDS = new Set([
    'integerFieldType',
    'exactDecimalFieldType',
    'quantityFieldType',
]);
/**
 * The release check (compile, activation, load): every binding names a
 * company-owned record type, its own line table, an optional self-link on the
 * lines, and number / yes-no fields of the right owners, and rides that line
 * table's create operation; one structure per line table. A catalog whose
 * binding differs from the declaration is refused by the caller's byte
 * comparison of the operation (the binding is copied verbatim).
 */
export function structureDeclarationProblem(revision) {
    const entities = rows(revision, 'entities');
    const relations = rows(revision, 'relations');
    const fields = rows(revision, 'fields');
    const active = (row) => row !== undefined && row.lifecycle !== 'retired';
    const entity = (entityId) => entities.find((e) => e.entityId === entityId);
    const relation = (relationId) => relations.find((r) => r.relationId === relationId);
    const field = (fieldId, owner) => {
        const f = fields.find((c) => c.fieldId === fieldId);
        return active(f) && target(f.entity) === owner ? f : undefined;
    };
    const kind = (f) => f && record(f.fieldType) ? String(f.fieldType.kind) : '';
    const seen = new Set();
    for (const operation of rows(revision, 'operations')) {
        if (!Object.hasOwn(operation, 'structure'))
            continue;
        const operationId = String(operation.operationId);
        const fail = (reason) => ({ operationId, reason });
        const parsed = StructureBinding.safeParse(operation.structure);
        if (!parsed.success)
            return fail('structure.shape');
        if (operation.lifecycle === 'retired')
            continue;
        const b = parsed.data;
        const s = entity(b.entity);
        if (!active(s) || s.companyOwnership !== 'entityOwned')
            return fail('structure.entity');
        const parent = relation(b.lines);
        if (!active(parent) ||
            parent.ownership !== 'parentScopedChild' ||
            target(parent.targetEntity) !== b.entity ||
            target(parent.sourceEntity) !== b.lineEntity ||
            !active(entity(b.lineEntity)))
            return fail('structure.lines');
        const child = relation(b.child);
        if (!active(child) ||
            child.ownership !== 'reference' ||
            child.cardinality !== 'manyToOne' ||
            child.required === true ||
            target(child.sourceEntity) !== b.lineEntity ||
            target(child.targetEntity) !== b.entity)
            return fail('structure.child');
        const effect = record(operation.effect) ? operation.effect : {};
        const writes = effect.kind === 'createRecordEffect' &&
            (target(effect.entity) ?? effect.entityId) === b.lineEntity;
        if (!writes)
            return fail('structure.operation');
        if (seen.has(b.lineEntity))
            return fail('structure.duplicate');
        seen.add(b.lineEntity);
        if (!field(b.title, b.entity))
            return fail('structure.title');
        if (!NUMBER_KINDS.has(kind(field(b.quantity, b.lineEntity))))
            return fail('structure.quantity');
        if (b.batch !== undefined &&
            !NUMBER_KINDS.has(kind(field(b.batch, b.entity))))
            return fail('structure.batch');
        for (const [linkId, source] of [
            [b.item, b.lineEntity],
            [b.makes, b.entity],
        ]) {
            if (linkId === undefined)
                continue;
            const link = relation(linkId);
            if (!active(link) ||
                link.ownership !== 'reference' ||
                target(link.sourceEntity) !== source ||
                !String(target(link.targetEntity)).endsWith(':entity.item'))
                return fail('structure.item');
        }
        for (const [flag, owner] of [
            [b.isDefault, b.entity],
            [b.explode, b.lineEntity],
        ])
            if (flag !== undefined && kind(field(flag, owner)) !== 'booleanFieldType')
                return fail('structure.flag');
    }
    return null;
}
// ---------------------------------------------------------------------------
// Exact arithmetic for the explosion (invariant I2): every level's quantity ÷
// batch is multiplied as a rational and rounded once, at the end.
// ---------------------------------------------------------------------------
/** A canonical decimal text as an exact fraction (n / 10^scale). */
export function decimalFraction(text) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text.trim());
    if (!match)
        throw new Error(`not a decimal: ${text}`);
    const fraction = match[3] ?? '';
    const n = BigInt(`${match[2]}${fraction}`) * (match[1] ? -1n : 1n);
    return { n, d: 10n ** BigInt(fraction.length) };
}
/** n / d rounded once, half away from zero, to `places`, as canonical text. */
export function roundedDecimal(n, d, places) {
    if (d === 0n)
        throw new Error('division by zero');
    if (d < 0n) {
        n = -n;
        d = -d;
    }
    const negative = n < 0n;
    const scaled = (negative ? -n : n) * 10n ** BigInt(places);
    let q = scaled / d;
    if ((scaled % d) * 2n >= d)
        q += 1n;
    const digits = q.toString().padStart(places + 1, '0');
    const whole = places ? digits.slice(0, -places) : digits;
    const frac = places ? digits.slice(-places).replace(/0+$/u, '') : '';
    const text = frac ? `${whole}.${frac}` : whole;
    return negative && q !== 0n ? `-${text}` : text;
}
/** A read or a write refused by name (I4, I5, I6). */
export class StructureRefusal extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'StructureRefusal';
    }
}
export const STRUCTURE_SENTENCES = Object.freeze({
    self: (list) => `${list} cannot contain itself.`,
    cycle: (parent, child, path) => `${parent} cannot contain ${child}: ${child} already contains ${parent} (${path.join(' → ')}).`,
    readCycle: (path) => `${path[0]} contains itself through ${path.join(' → ')}; remove one of those lines.`,
    deep: (list) => `${list} has more than ${String(STRUCTURE_MAXIMUM_DEPTH)} levels of lists inside lists.`,
    large: (list) => `${list} has more than ${String(STRUCTURE_MAXIMUM_ROWS)} lines when every level is opened.`,
    unavailable: (list) => `A line of ${list} names a list that is archived or not available.`,
    root: (list) => `${list} is archived or not available in this company, so it cannot be opened.`,
    batch: (list) => `${list}'s "makes" quantity must be more than zero.`,
    quantity: (list) => `A line of ${list} has no quantity.`,
});
