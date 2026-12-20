import ts from 'typescript';

import {
  compareAxis,
  compareValue,
  finiteValue,
  type ClosedValue,
  type LanguageCoverageAxis,
  type LanguageSpecification,
} from './language-coverage-walk.js';

/**
 * An independent recursion test, sharing nothing with the new walk's re-entry
 * rule: does some object member of `type` (itself, when it is an object)
 * reach itself through union members, array elements and property types?
 * That is exactly the case in which the reference walk's `ancestry.has` stops
 * a path, so a region the new walk credits as recursive must pass it.
 */
export function someMemberReachesItself(
  checker: ts.TypeChecker,
  type: ts.Type,
): boolean {
  const children = (current: ts.Type): readonly ts.Type[] => {
    if (current.isUnion()) return current.types;
    if (!(current.flags & ts.TypeFlags.Object)) return [];
    if (checker.isArrayType(current) || checker.isTupleType(current)) {
      const element = checker.getIndexTypeOfType(current, ts.IndexKind.Number);
      return element ? [element] : [];
    }
    return checker.getPropertiesOfType(current).flatMap((property) => {
      const declaration =
        property.valueDeclaration ?? property.declarations?.at(0);
      return declaration
        ? [checker.getTypeOfSymbolAtLocation(property, declaration)]
        : [];
    });
  };
  const reaches = (start: ts.Type): boolean => {
    const seen = new Set<ts.Type>();
    const pending = [...children(start)];
    while (pending.length > 0) {
      const next = pending.pop()!;
      if (next === start) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...children(next));
    }
    return false;
  };
  const members = type.isUnion() ? type.types : [type];
  return members.some(
    (member) => member.flags & ts.TypeFlags.Object && reaches(member),
  );
}

/**
 * COVERAGE-RECURSION-1: the closed-choice walk exactly as it stood before
 * this packet (language-conformance-ledger.ts `deriveClosedAxes` at
 * 42d9468a0), kept only as the reference the no-weakening test compares the
 * new walk against. It enumerates every path; on a recursive union it never
 * finishes (more than 20,000,000 type visits under
 * `$.derivedDecimals[].expression`), so the comparison prunes the regions the
 * new walk names as recursive and compares everything else.
 *
 * `pruned` returns true for an axis whose subtree is skipped, and `onPruned`
 * receives the type found there. With no pruning this is byte-for-byte the
 * old algorithm.
 */
export function referenceClosedAxes(
  checker: ts.TypeChecker,
  root: ts.Type,
  specification: LanguageSpecification,
  pruned: (axis: string) => boolean = () => false,
  onPruned: (axis: string, type: ts.Type) => void = () => undefined,
): LanguageCoverageAxis[] {
  const candidates = new Map<string, Set<ClosedValue>>();

  function add(axis: string, value: ClosedValue): void {
    const current = candidates.get(axis);
    if (current) {
      current.add(value);
      return;
    }
    candidates.set(axis, new Set([value]));
  }

  function walk(
    type: ts.Type,
    axis: string,
    ancestry: ReadonlySet<ts.Type>,
  ): void {
    if (pruned(axis)) {
      onPruned(axis, type);
      return;
    }
    if (type.isUnion()) {
      const finiteMembers = type.types.map(finiteValue);
      const actualFinite = finiteMembers.filter(
        (
          entry,
        ): entry is { readonly finite: true; readonly value: ClosedValue } =>
          entry.finite,
      );
      for (const entry of actualFinite) add(axis, entry.value);
      for (const member of type.types) {
        if (!finiteValue(member).finite) walk(member, axis, ancestry);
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
    if (!(type.flags & ts.TypeFlags.Object) || ancestry.has(type)) return;
    const nextAncestry = new Set(ancestry).add(type);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      const element = checker.getIndexTypeOfType(type, ts.IndexKind.Number);
      if (element) walk(element, `${axis}[]`, nextAncestry);
      return;
    }

    for (const property of checker.getPropertiesOfType(type)) {
      const declaration =
        property.valueDeclaration ?? property.declarations?.at(0);
      if (!declaration) continue;
      const propertyAxis = `${axis}.${property.name}`;
      if (property.flags & ts.SymbolFlags.Optional) {
        if (!pruned(`${propertyAxis}.$presence`)) {
          add(`${propertyAxis}.$presence`, 'absent');
          add(`${propertyAxis}.$presence`, 'present');
        }
      }
      walk(
        checker.getTypeOfSymbolAtLocation(property, declaration),
        propertyAxis,
        nextAncestry,
      );
    }
  }

  walk(root, '$', new Set());
  return [...candidates]
    .map(([axis, values]) => ({
      axis,
      specification,
      values: [...values].sort(compareValue),
    }))
    .sort(compareAxis);
}
