"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNDISCRIMINATED_TERM = void 0;
exports.walkClosedAxes = walkClosedAxes;
exports.finiteValue = finiteValue;
exports.recursionAwareReader = recursionAwareReader;
exports.tokens = tokens;
exports.isRecord = isRecord;
exports.isClosedValue = isClosedValue;
exports.stableStringify = stableStringify;
exports.compareAxis = compareAxis;
exports.compareValue = compareValue;
exports.compareCodePoints = compareCodePoints;
const typescript_1 = __importDefault(require("typescript"));
/** The value a position takes when a term has no discriminating property. */
exports.UNDISCRIMINATED_TERM = '$object';
// Every path carrying at least one closed value is an axis, whatever its
// cardinality. An earlier revision admitted an authored axis only when it held
// more than one value unless a `forced` flag was set, and that flag was raised
// only from the union, boolean and optionality branches below. A single-member
// union is not a union in TypeScript — `z.literal('x')` is a bare
// `StringLiteral` — so narrowing an axis to one value moved it off the forced
// path entirely and deleted it, along with every obligation and defect
// classification attached to it. See the singleton-narrowing and removal
// controls in test/unit/language-conformance-ledger.test.ts.
function walkClosedAxes(checker, root, specification) {
    const candidates = new Map();
    const recursion = new Map();
    function add(axis, value) {
        const current = candidates.get(axis);
        if (current) {
            current.add(value);
            return;
        }
        candidates.set(axis, new Set([value]));
    }
    function reenters(ancestry, member, slotMembers) {
        for (let index = ancestry.length - 1; index >= 0; index -= 1) {
            const ancestor = ancestry[index];
            if (!ancestor.members.has(member))
                continue;
            if (!ancestor.union)
                return ancestor;
            if ([...ancestor.members].every((entry) => slotMembers.has(entry))) {
                return ancestor;
            }
        }
        return undefined;
    }
    // One position axis per parent kind and slot; its values are the kinds of
    // the re-entered terms (and any closed member the slot admits beside them).
    function recordPosition(axis, parent, reentered, closedMembers) {
        const owner = parent ?? {
            axis: reentered[0].ancestor.axis,
            discriminant: null,
            kinds: [exports.UNDISCRIMINATED_TERM],
        };
        const slot = axis.slice(owner.axis.length);
        for (const parentKind of owner.kinds) {
            const positionAxis = `${owner.axis}.$operandOf(${String(parentKind)})${slot}.$term`;
            for (const value of closedMembers)
                add(positionAxis, value);
            for (const { ancestor, member } of reentered) {
                for (const kind of termKinds(member, ancestor.discriminant)) {
                    add(positionAxis, kind);
                }
                const position = {
                    axis: positionAxis,
                    parentAxis: owner.axis,
                    parentDiscriminant: owner.discriminant,
                    parentKind,
                    slot,
                    specification,
                    targetAxis: ancestor.axis,
                    targetDiscriminant: ancestor.discriminant,
                };
                recursion.set(JSON.stringify(position), position);
            }
        }
    }
    function termKinds(member, discriminant) {
        if (discriminant === null)
            return [exports.UNDISCRIMINATED_TERM];
        return (closedValuesOfProperty(checker, member, discriminant) ?? [
            exports.UNDISCRIMINATED_TERM,
        ]);
    }
    function walk(type, axis, ancestry, parent, memberDiscriminant) {
        if (type.isUnion()) {
            const closedMembers = [];
            const objectMembers = new Set();
            for (const member of type.types) {
                const finite = finiteValue(member);
                if (finite.finite)
                    closedMembers.push(finite.value);
                else if (member.flags & typescript_1.default.TypeFlags.Object)
                    objectMembers.add(member);
            }
            const reentered = [...objectMembers].flatMap((member) => {
                const ancestor = reenters(ancestry, member, objectMembers);
                return ancestor ? [{ ancestor, member }] : [];
            });
            if (reentered.length > 0) {
                recordPosition(axis, parent, reentered, closedMembers);
            }
            else {
                for (const value of closedMembers)
                    add(axis, value);
            }
            const credited = new Set(reentered.map((entry) => entry.member));
            const remaining = [...objectMembers].filter((member) => !credited.has(member));
            const discriminant = discriminantOf(checker, remaining);
            const nextAncestry = remaining.length > 0
                ? [
                    ...ancestry,
                    {
                        axis,
                        discriminant,
                        members: new Set(remaining),
                        union: true,
                    },
                ]
                : ancestry;
            for (const member of type.types) {
                if (finiteValue(member).finite || credited.has(member))
                    continue;
                walk(member, axis, nextAncestry, parent, discriminant);
            }
            return;
        }
        const finite = finiteValue(type);
        if (finite.finite) {
            add(axis, finite.value);
            return;
        }
        if (type.flags & typescript_1.default.TypeFlags.Boolean) {
            add(axis, false);
            add(axis, true);
            return;
        }
        if (!(type.flags & typescript_1.default.TypeFlags.Object))
            return;
        // A union member was already checked against the ancestry by its union,
        // whose own entry (pushed just before its members) must not count.
        const ancestor = memberDiscriminant === undefined
            ? reenters(ancestry, type, new Set([type]))
            : undefined;
        if (ancestor) {
            recordPosition(axis, parent, [{ ancestor, member: type }], []);
            return;
        }
        const discriminant = memberDiscriminant === undefined
            ? discriminantOf(checker, [type])
            : memberDiscriminant;
        const nextAncestry = [
            ...ancestry,
            { axis, discriminant, members: new Set([type]), union: false },
        ];
        if (checker.isArrayType(type) || checker.isTupleType(type)) {
            const element = checker.getIndexTypeOfType(type, typescript_1.default.IndexKind.Number);
            if (element)
                walk(element, `${axis}[]`, nextAncestry, parent);
            return;
        }
        const term = {
            axis,
            discriminant,
            kinds: discriminant === null
                ? [exports.UNDISCRIMINATED_TERM]
                : (closedValuesOfProperty(checker, type, discriminant) ?? [
                    exports.UNDISCRIMINATED_TERM,
                ]),
        };
        for (const property of checker.getPropertiesOfType(type)) {
            const declaration = property.valueDeclaration ?? property.declarations?.at(0);
            if (!declaration)
                continue;
            const propertyAxis = `${axis}.${property.name}`;
            if (property.flags & typescript_1.default.SymbolFlags.Optional) {
                add(`${propertyAxis}.$presence`, 'absent');
                add(`${propertyAxis}.$presence`, 'present');
            }
            walk(checker.getTypeOfSymbolAtLocation(property, declaration), propertyAxis, nextAncestry, term);
        }
    }
    walk(root, '$', [], undefined);
    return {
        axes: [...candidates]
            .map(([axis, values]) => ({
            axis,
            specification,
            values: [...values].sort(compareValue),
        }))
            .sort(compareAxis),
        recursion: [...recursion.values()].sort((left, right) => compareCodePoints(left.axis, right.axis) ||
            compareCodePoints(left.targetAxis, right.targetAxis)),
    };
}
/**
 * The property every object member carries with closed values only: `kind`
 * when it qualifies, otherwise the first such name in code-point order.
 */
function discriminantOf(checker, members) {
    if (members.length === 0)
        return null;
    const names = checker
        .getPropertiesOfType(members[0])
        .map((property) => property.name)
        .filter((name) => members.every((member) => closedValuesOfProperty(checker, member, name) !== undefined))
        .sort(compareCodePoints);
    if (names.includes('kind'))
        return 'kind';
    return names[0] ?? null;
}
function closedValuesOfProperty(checker, type, name) {
    const property = checker.getPropertyOfType(type, name);
    if (!property || property.flags & typescript_1.default.SymbolFlags.Optional)
        return undefined;
    const declaration = property.valueDeclaration ?? property.declarations?.at(0);
    if (!declaration)
        return undefined;
    const propertyType = checker.getTypeOfSymbolAtLocation(property, declaration);
    const members = propertyType.isUnion() ? propertyType.types : [propertyType];
    const values = [];
    for (const member of members) {
        const finite = finiteValue(member);
        if (!finite.finite)
            return undefined;
        values.push(finite.value);
    }
    return values.length > 0 ? values.sort(compareValue) : undefined;
}
function finiteValue(type) {
    if (type.flags & typescript_1.default.TypeFlags.StringLiteral) {
        return { finite: true, value: type.value };
    }
    if (type.flags & typescript_1.default.TypeFlags.NumberLiteral) {
        return { finite: true, value: type.value };
    }
    if (type.flags & typescript_1.default.TypeFlags.BooleanLiteral) {
        return {
            finite: true,
            value: type.intrinsicName === 'true',
        };
    }
    if (type.flags & typescript_1.default.TypeFlags.Null)
        return { finite: true, value: null };
    return { finite: false };
}
/**
 * The instances of each re-entered definition, computed to a fixed point:
 * the nodes at its first-entry axis plus every term found at one of its
 * positions in an instance of the parent definition. A natural axis below a
 * definition reads from all its instances, so a value nested at any depth is
 * observed; a package's data is finite, so the fixed point is reached.
 */
function recursionAwareReader(root, positions) {
    const targets = [...new Set(positions.map((entry) => entry.targetAxis))];
    const instances = new Map(targets.map((target) => [target, new Set()]));
    function definitionPrefix(axis, strict) {
        let best;
        for (const target of targets) {
            if (strict && target === axis)
                continue;
            if (!isPathPrefix(target, axis))
                continue;
            if (best === undefined || target.length > best.length)
                best = target;
        }
        return best;
    }
    function nodesAt(axis) {
        const prefix = definitionPrefix(axis, false);
        if (prefix === undefined)
            return readRawValues([root], tokens(axis));
        return readRawValues([...instances.get(prefix)], tokens(axis.slice(prefix.length)));
    }
    const ordered = [...targets].sort((left, right) => left.length - right.length);
    for (;;) {
        let grew = false;
        const grow = (target, nodes) => {
            const set = instances.get(target);
            for (const node of nodes) {
                if (!set.has(node)) {
                    set.add(node);
                    grew = true;
                }
            }
        };
        for (const target of ordered) {
            const outer = definitionPrefix(target, true);
            grow(target, outer === undefined
                ? readRawValues([root], tokens(target))
                : readRawValues([...instances.get(outer)], tokens(target.slice(outer.length))));
        }
        for (const position of positions) {
            grow(position.targetAxis, readRawValues(parentsOf(position), tokens(position.slot)));
        }
        if (!grew)
            break;
    }
    function parentsOf(position) {
        return nodesAt(position.parentAxis).filter((node) => position.parentDiscriminant === null ||
            (isRecord(node) &&
                Object.is(node[position.parentDiscriminant], position.parentKind)));
    }
    const byAxis = new Map();
    for (const position of positions) {
        byAxis.set(position.axis, [...(byAxis.get(position.axis) ?? []), position]);
    }
    return {
        nodesAt,
        positionValues(axis) {
            const values = [];
            for (const position of byAxis.get(axis) ?? []) {
                for (const child of readRawValues(parentsOf(position), tokens(position.slot))) {
                    if (isClosedValue(child))
                        values.push(child);
                    else if (position.targetDiscriminant !== null &&
                        isRecord(child) &&
                        isClosedValue(child[position.targetDiscriminant])) {
                        values.push(child[position.targetDiscriminant]);
                    }
                    else
                        values.push(exports.UNDISCRIMINATED_TERM);
                }
            }
            return values;
        },
    };
}
function isPathPrefix(prefix, axis) {
    return (axis === prefix ||
        axis.startsWith(`${prefix}.`) ||
        axis.startsWith(`${prefix}[`));
}
function readRawValues(start, path) {
    let current = [...start];
    for (const token of path) {
        current = current.flatMap((value) => {
            if (token === '[]')
                return Array.isArray(value) ? value : [];
            return isRecord(value) && Object.hasOwn(value, token)
                ? [value[token]]
                : [];
        });
    }
    return current;
}
function tokens(axis) {
    const result = [];
    for (const match of axis.matchAll(/\.([^.[\]]+)|(\[\])/gu)) {
        result.push(match[1] ?? '[]');
    }
    return result;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isClosedValue(value) {
    return (value === null ||
        typeof value === 'boolean' ||
        typeof value === 'number' ||
        typeof value === 'string');
}
function stableStringify(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value);
    if (Array.isArray(value)) {
        return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
    }
    const record = value;
    return `{${Object.keys(record)
        .sort(compareCodePoints)
        .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
        .join(',')}}`;
}
function compareAxis(left, right) {
    return (compareCodePoints(left.specification, right.specification) ||
        compareCodePoints(left.axis, right.axis));
}
function compareValue(left, right) {
    return compareCodePoints(stableStringify(left), stableStringify(right));
}
function compareCodePoints(left, right) {
    const leftCodePoints = Array.from(left, (value) => value.codePointAt(0));
    const rightCodePoints = Array.from(right, (value) => value.codePointAt(0));
    const sharedLength = Math.min(leftCodePoints.length, rightCodePoints.length);
    for (let index = 0; index < sharedLength; index += 1) {
        const difference = leftCodePoints[index] - rightCodePoints[index];
        if (difference !== 0)
            return difference;
    }
    return leftCodePoints.length - rightCodePoints.length;
}
