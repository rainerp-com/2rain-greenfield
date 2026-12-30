"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.patchFieldNames = patchFieldNames;
const index_js_1 = require("../../packages/customization/src/index.js");
const definitionOf = (schema) => schema._zod.def;
/** Version stamps, the same in every member. */
const STAMPS = new Set(['schemaVersion', 'version', 'contractVersion']);
const INNER = new Set([
    'catch',
    'default',
    'nonoptional',
    'nullable',
    'optional',
    'prefault',
    'readonly',
]);
/** Leaves that hold no field and no fixed value. */
const PLAIN = new Set([
    'boolean',
    'int',
    'null',
    'number',
    'string',
    'template_literal',
    'transform',
]);
function collect(schema, field, names, seen) {
    const d = definitionOf(schema);
    const go = (next) => collect(next, field, names, seen);
    if (INNER.has(d.type))
        return go(d.innerType);
    if (PLAIN.has(d.type))
        return;
    switch (d.type) {
        case 'object': {
            const shape = Object.entries(d.shape);
            // The very same object adds nothing twice; one that only looks like it
            // is walked, so a field deeper inside it is seen.
            if (seen.has(schema))
                return;
            seen.add(schema);
            for (const [name, part] of shape) {
                names.add(name);
                collect(part, name, names, seen);
            }
            return;
        }
        case 'array':
            return go(d.element);
        case 'tuple':
            for (const item of d.items)
                go(item);
            if (d.rest)
                go(d.rest);
            return;
        case 'union':
            for (const option of d.options)
                go(option);
            return;
        case 'pipe':
            go(d.in);
            go(d.out);
            return;
        case 'intersection':
            go(d.left);
            go(d.right);
            return;
        case 'lazy':
            if (seen.has(schema))
                return;
            seen.add(schema);
            return go(d.getter());
        case 'record':
            names.add(field + '{}');
            return go(d.valueType);
        case 'literal':
        case 'enum':
            if (!STAMPS.has(field))
                for (const value of d.type === 'enum'
                    ? Object.values(d.entries)
                    : d.values)
                    if (typeof value === 'string')
                        names.add(`${field}=${value}`);
            return;
        default:
            // Anything else could hide a field: it needs an answer of its own.
            names.add(`${field}(${d.type})`);
    }
}
/** The field names of every kind, sorted. */
function patchFieldNames(changes = index_js_1.CustomizationPatchSchema) {
    const members = new Map();
    const kinds = (schema) => {
        const d = definitionOf(schema);
        if (d.type === 'union')
            d.options.forEach(kinds);
        else if (d.type === 'object') {
            const [kind] = definitionOf(d.shape.kind)
                .values;
            members.set(kind, [...(members.get(kind) ?? []), schema]);
        }
        else
            kinds(d.innerType ?? d.in);
    };
    kinds(changes);
    return new Map([...members].map(([kind, schemas]) => {
        const names = new Set();
        const seen = new Set();
        for (const schema of schemas)
            collect(schema, '', names, seen);
        for (const own of ['kind', 'schemaVersion', 'kind=' + kind])
            names.delete(own);
        return [kind, [...names].sort()];
    }));
}
