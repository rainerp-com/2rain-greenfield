import ts from 'typescript';

/**
 * COVERAGE-RECURSION-1: the closed-choice walk over a language root type, made
 * finite and exact for recursive definitions.
 *
 * THE RULE. A definition is an object type or the set of object members of a
 * union. Walking enters a definition and keeps it on the ancestry of the
 * current path. When a slot's type RE-ENTERS a definition already on that
 * ancestry -- the same object type, or a union whose object members include
 * every member of an ancestor union -- the walk does not descend again. It
 * records one position axis per parent kind and slot,
 * `<parent axis>.$operandOf(<parent kind>)<slot>.$term`, whose values are the
 * term kinds that can stand there; everything below that position is the same
 * definition already walked at its first entry and is credited to it. A cycle
 * is recognised by definition identity on the current path, never by a depth
 * counter, so every path is a simple path in the finite graph of definitions
 * and the walk terminates with nothing truncated. A member in which no
 * definition re-enters takes exactly the path the pre-COVERAGE-RECURSION-1
 * walk took (`language-coverage-reference-walk.ts`), so its axes are
 * identical; `test/unit/language-coverage-recursion.test.ts` pins that.
 */

export type ClosedValue = boolean | number | string | null;
export type LanguageSpecification = 'authoredLanguage' | 'loweredStorage';

/** The value a position takes when a term has no discriminating property. */
export const UNDISCRIMINATED_TERM = '$object';

export interface LanguageCoverageAxis {
  readonly axis: string;
  readonly specification: LanguageSpecification;
  readonly values: readonly ClosedValue[];
}

/**
 * Where a recursive definition re-enters: the nodes of `parentKind` (or every
 * node, when the parent has no discriminant) of the definition walked at
 * `parentAxis` carry, at `slot`, a term of the definition first walked at
 * `targetAxis`. Observation follows these edges to read every depth.
 */
export interface LanguageCoverageRecursivePosition {
  readonly axis: string;
  readonly parentAxis: string;
  readonly parentDiscriminant: string | null;
  readonly parentKind: ClosedValue;
  readonly slot: string;
  readonly specification: LanguageSpecification;
  readonly targetAxis: string;
  readonly targetDiscriminant: string | null;
}

export interface ClosedAxesWalk {
  readonly axes: LanguageCoverageAxis[];
  readonly recursion: LanguageCoverageRecursivePosition[];
}

interface AncestorDefinition {
  readonly axis: string;
  readonly discriminant: string | null;
  readonly members: ReadonlySet<ts.Type>;
  readonly union: boolean;
}

interface ParentTerm {
  readonly axis: string;
  readonly discriminant: string | null;
  readonly kinds: readonly ClosedValue[];
}

// Every path carrying at least one closed value is an axis, whatever its
// cardinality. An earlier revision admitted an authored axis only when it held
// more than one value unless a `forced` flag was set, and that flag was raised
// only from the union, boolean and optionality branches below. A single-member
// union is not a union in TypeScript — `z.literal('x')` is a bare
// `StringLiteral` — so narrowing an axis to one value moved it off the forced
// path entirely and deleted it, along with every obligation and defect
// classification attached to it. See the singleton-narrowing and removal
// controls in test/unit/language-conformance-ledger.test.ts.
export function walkClosedAxes(
  checker: ts.TypeChecker,
  root: ts.Type,
  specification: LanguageSpecification,
): ClosedAxesWalk {
  const candidates = new Map<string, Set<ClosedValue>>();
  const recursion = new Map<string, LanguageCoverageRecursivePosition>();

  function add(axis: string, value: ClosedValue): void {
    const current = candidates.get(axis);
    if (current) {
      current.add(value);
      return;
    }
    candidates.set(axis, new Set([value]));
  }

  function reenters(
    ancestry: readonly AncestorDefinition[],
    member: ts.Type,
    slotMembers: ReadonlySet<ts.Type>,
  ): AncestorDefinition | undefined {
    for (let index = ancestry.length - 1; index >= 0; index -= 1) {
      const ancestor = ancestry[index]!;
      if (!ancestor.members.has(member)) continue;
      if (!ancestor.union) return ancestor;
      if ([...ancestor.members].every((entry) => slotMembers.has(entry))) {
        return ancestor;
      }
    }
    return undefined;
  }

  // One position axis per parent kind and slot; its values are the kinds of
  // the re-entered terms (and any closed member the slot admits beside them).
  function recordPosition(
    axis: string,
    parent: ParentTerm | undefined,
    reentered: readonly Readonly<{
      ancestor: AncestorDefinition;
      member: ts.Type;
    }>[],
    closedMembers: readonly ClosedValue[],
  ): void {
    const owner = parent ?? {
      axis: reentered[0]!.ancestor.axis,
      discriminant: null,
      kinds: [UNDISCRIMINATED_TERM],
    };
    const slot = axis.slice(owner.axis.length);
    for (const parentKind of owner.kinds) {
      const positionAxis = `${owner.axis}.$operandOf(${String(parentKind)})${slot}.$term`;
      for (const value of closedMembers) add(positionAxis, value);
      for (const { ancestor, member } of reentered) {
        for (const kind of termKinds(member, ancestor.discriminant)) {
          add(positionAxis, kind);
        }
        const position: LanguageCoverageRecursivePosition = {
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

  function termKinds(
    member: ts.Type,
    discriminant: string | null,
  ): readonly ClosedValue[] {
    if (discriminant === null) return [UNDISCRIMINATED_TERM];
    return (
      closedValuesOfProperty(checker, member, discriminant) ?? [
        UNDISCRIMINATED_TERM,
      ]
    );
  }

  function walk(
    type: ts.Type,
    axis: string,
    ancestry: readonly AncestorDefinition[],
    parent: ParentTerm | undefined,
    memberDiscriminant?: string | null,
  ): void {
    if (type.isUnion()) {
      const closedMembers: ClosedValue[] = [];
      const objectMembers = new Set<ts.Type>();
      for (const member of type.types) {
        const finite = finiteValue(member);
        if (finite.finite) closedMembers.push(finite.value);
        else if (member.flags & ts.TypeFlags.Object) objectMembers.add(member);
      }
      const reentered = [...objectMembers].flatMap((member) => {
        const ancestor = reenters(ancestry, member, objectMembers);
        return ancestor ? [{ ancestor, member }] : [];
      });
      if (reentered.length > 0) {
        recordPosition(axis, parent, reentered, closedMembers);
      } else {
        for (const value of closedMembers) add(axis, value);
      }
      const credited = new Set(reentered.map((entry) => entry.member));
      const remaining = [...objectMembers].filter(
        (member) => !credited.has(member),
      );
      const discriminant = discriminantOf(checker, remaining);
      const nextAncestry =
        remaining.length > 0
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
        if (finiteValue(member).finite || credited.has(member)) continue;
        walk(member, axis, nextAncestry, parent, discriminant);
      }
      return;
    }

    const finite = finiteValue(type);
    if (finite.finite) {
      add(axis, finite.value);
      return;
    }
    if (type.flags & ts.TypeFlags.Boolean) {
      add(axis, false);
      add(axis, true);
      return;
    }
    if (!(type.flags & ts.TypeFlags.Object)) return;
    // A union member was already checked against the ancestry by its union,
    // whose own entry (pushed just before its members) must not count.
    const ancestor =
      memberDiscriminant === undefined
        ? reenters(ancestry, type, new Set([type]))
        : undefined;
    if (ancestor) {
      recordPosition(axis, parent, [{ ancestor, member: type }], []);
      return;
    }
    const discriminant =
      memberDiscriminant === undefined
        ? discriminantOf(checker, [type])
        : memberDiscriminant;
    const nextAncestry = [
      ...ancestry,
      { axis, discriminant, members: new Set([type]), union: false },
    ];
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      const element = checker.getIndexTypeOfType(type, ts.IndexKind.Number);
      if (element) walk(element, `${axis}[]`, nextAncestry, parent);
      return;
    }

    const term: ParentTerm = {
      axis,
      discriminant,
      kinds:
        discriminant === null
          ? [UNDISCRIMINATED_TERM]
          : (closedValuesOfProperty(checker, type, discriminant) ?? [
              UNDISCRIMINATED_TERM,
            ]),
    };
    for (const property of checker.getPropertiesOfType(type)) {
      const declaration =
        property.valueDeclaration ?? property.declarations?.at(0);
      if (!declaration) continue;
      const propertyAxis = `${axis}.${property.name}`;
      if (property.flags & ts.SymbolFlags.Optional) {
        add(`${propertyAxis}.$presence`, 'absent');
        add(`${propertyAxis}.$presence`, 'present');
      }
      walk(
        checker.getTypeOfSymbolAtLocation(property, declaration),
        propertyAxis,
        nextAncestry,
        term,
      );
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
    recursion: [...recursion.values()].sort(
      (left, right) =>
        compareCodePoints(left.axis, right.axis) ||
        compareCodePoints(left.targetAxis, right.targetAxis),
    ),
  };
}

/**
 * The property every object member carries with closed values only: `kind`
 * when it qualifies, otherwise the first such name in code-point order.
 */
function discriminantOf(
  checker: ts.TypeChecker,
  members: readonly ts.Type[],
): string | null {
  if (members.length === 0) return null;
  const names = checker
    .getPropertiesOfType(members[0]!)
    .map((property) => property.name)
    .filter((name) =>
      members.every(
        (member) => closedValuesOfProperty(checker, member, name) !== undefined,
      ),
    )
    .sort(compareCodePoints);
  if (names.includes('kind')) return 'kind';
  return names[0] ?? null;
}

function closedValuesOfProperty(
  checker: ts.TypeChecker,
  type: ts.Type,
  name: string,
): ClosedValue[] | undefined {
  const property = checker.getPropertyOfType(type, name);
  if (!property || property.flags & ts.SymbolFlags.Optional) return undefined;
  const declaration = property.valueDeclaration ?? property.declarations?.at(0);
  if (!declaration) return undefined;
  const propertyType = checker.getTypeOfSymbolAtLocation(property, declaration);
  const members = propertyType.isUnion() ? propertyType.types : [propertyType];
  const values: ClosedValue[] = [];
  for (const member of members) {
    const finite = finiteValue(member);
    if (!finite.finite) return undefined;
    values.push(finite.value);
  }
  return values.length > 0 ? values.sort(compareValue) : undefined;
}

export function finiteValue(
  type: ts.Type,
):
  | { readonly finite: false }
  | { readonly finite: true; readonly value: ClosedValue } {
  if (type.flags & ts.TypeFlags.StringLiteral) {
    return { finite: true, value: (type as ts.StringLiteralType).value };
  }
  if (type.flags & ts.TypeFlags.NumberLiteral) {
    return { finite: true, value: (type as ts.NumberLiteralType).value };
  }
  if (type.flags & ts.TypeFlags.BooleanLiteral) {
    return {
      finite: true,
      value: (type as { intrinsicName?: string }).intrinsicName === 'true',
    };
  }
  if (type.flags & ts.TypeFlags.Null) return { finite: true, value: null };
  return { finite: false };
}

// ---------------------------------------------------------------------------
// Observation: the values a first-party package carries at an axis, reading
// every depth of a recursive definition through its recorded positions.
// ---------------------------------------------------------------------------

export interface RecursionAwareReader {
  /** The raw nodes at a natural axis (never a position axis). */
  readonly nodesAt: (axis: string) => readonly unknown[];
  /** The term kinds observed at a position axis. */
  readonly positionValues: (axis: string) => readonly ClosedValue[];
}

/**
 * The instances of each re-entered definition, computed to a fixed point:
 * the nodes at its first-entry axis plus every term found at one of its
 * positions in an instance of the parent definition. A natural axis below a
 * definition reads from all its instances, so a value nested at any depth is
 * observed; a package's data is finite, so the fixed point is reached.
 */
export function recursionAwareReader(
  root: unknown,
  positions: readonly LanguageCoverageRecursivePosition[],
): RecursionAwareReader {
  const targets = [...new Set(positions.map((entry) => entry.targetAxis))];
  const instances = new Map<string, Set<unknown>>(
    targets.map((target) => [target, new Set<unknown>()]),
  );

  function definitionPrefix(axis: string, strict: boolean): string | undefined {
    let best: string | undefined;
    for (const target of targets) {
      if (strict && target === axis) continue;
      if (!isPathPrefix(target, axis)) continue;
      if (best === undefined || target.length > best.length) best = target;
    }
    return best;
  }

  function nodesAt(axis: string): unknown[] {
    const prefix = definitionPrefix(axis, false);
    if (prefix === undefined) return readRawValues([root], tokens(axis));
    return readRawValues(
      [...instances.get(prefix)!],
      tokens(axis.slice(prefix.length)),
    );
  }

  const ordered = [...targets].sort(
    (left, right) => left.length - right.length,
  );
  for (;;) {
    let grew = false;
    const grow = (target: string, nodes: readonly unknown[]): void => {
      const set = instances.get(target)!;
      for (const node of nodes) {
        if (!set.has(node)) {
          set.add(node);
          grew = true;
        }
      }
    };
    for (const target of ordered) {
      const outer = definitionPrefix(target, true);
      grow(
        target,
        outer === undefined
          ? readRawValues([root], tokens(target))
          : readRawValues(
              [...instances.get(outer)!],
              tokens(target.slice(outer.length)),
            ),
      );
    }
    for (const position of positions) {
      grow(
        position.targetAxis,
        readRawValues(parentsOf(position), tokens(position.slot)),
      );
    }
    if (!grew) break;
  }

  function parentsOf(position: LanguageCoverageRecursivePosition): unknown[] {
    return nodesAt(position.parentAxis).filter(
      (node) =>
        position.parentDiscriminant === null ||
        (isRecord(node) &&
          Object.is(node[position.parentDiscriminant], position.parentKind)),
    );
  }

  const byAxis = new Map<string, LanguageCoverageRecursivePosition[]>();
  for (const position of positions) {
    byAxis.set(position.axis, [...(byAxis.get(position.axis) ?? []), position]);
  }

  return {
    nodesAt,
    positionValues(axis) {
      const values: ClosedValue[] = [];
      for (const position of byAxis.get(axis) ?? []) {
        for (const child of readRawValues(
          parentsOf(position),
          tokens(position.slot),
        )) {
          if (isClosedValue(child)) values.push(child);
          else if (
            position.targetDiscriminant !== null &&
            isRecord(child) &&
            isClosedValue(child[position.targetDiscriminant])
          ) {
            values.push(child[position.targetDiscriminant] as ClosedValue);
          } else values.push(UNDISCRIMINATED_TERM);
        }
      }
      return values;
    },
  };
}

function isPathPrefix(prefix: string, axis: string): boolean {
  return (
    axis === prefix ||
    axis.startsWith(`${prefix}.`) ||
    axis.startsWith(`${prefix}[`)
  );
}

function readRawValues(
  start: readonly unknown[],
  path: readonly string[],
): unknown[] {
  let current = [...start];
  for (const token of path) {
    current = current.flatMap((value) => {
      if (token === '[]') return Array.isArray(value) ? value : [];
      return isRecord(value) && Object.hasOwn(value, token)
        ? [value[token]]
        : [];
    });
  }
  return current;
}

export function tokens(axis: string): string[] {
  const result: string[] = [];
  for (const match of axis.matchAll(/\.([^.[\]]+)|(\[\])/gu)) {
    result.push(match[1] ?? '[]');
  }
  return result;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isClosedValue(value: unknown): value is ClosedValue {
  return (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  );
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  const record = value as Readonly<Record<string, unknown>>;
  return `{${Object.keys(record)
    .sort(compareCodePoints)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

export function compareAxis(
  left: Pick<LanguageCoverageAxis, 'axis' | 'specification'>,
  right: Pick<LanguageCoverageAxis, 'axis' | 'specification'>,
): number {
  return (
    compareCodePoints(left.specification, right.specification) ||
    compareCodePoints(left.axis, right.axis)
  );
}

export function compareValue(left: ClosedValue, right: ClosedValue): number {
  return compareCodePoints(stableStringify(left), stableStringify(right));
}

export function compareCodePoints(left: string, right: string): number {
  const leftCodePoints = Array.from(left, (value) => value.codePointAt(0)!);
  const rightCodePoints = Array.from(right, (value) => value.codePointAt(0)!);
  const sharedLength = Math.min(leftCodePoints.length, rightCodePoints.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const difference = leftCodePoints[index]! - rightCodePoints[index]!;
    if (difference !== 0) return difference;
  }
  return leftCodePoints.length - rightCodePoints.length;
}
