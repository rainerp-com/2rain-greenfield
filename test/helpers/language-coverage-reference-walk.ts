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
 * COVERAGE-RECURSION-1: the closed-choice walk exactly as it stood before
 * this packet (language-conformance-ledger.ts `deriveClosedAxes` at
 * 42d9468a0), kept only as the reference the no-weakening test compares the
 * new walk against. It enumerates every path; on a recursive union it never
 * finishes (more than 20,000,000 type visits under
 * `$.derivedDecimals[].expression`), so the comparison prunes the regions the
 * new walk names as recursive and compares everything else.
 *
 * `pruned` returns true for an axis whose subtree is skipped. With no
 * pruning this is byte-for-byte the old algorithm.
 */
export function referenceClosedAxes(
  checker: ts.TypeChecker,
  root: ts.Type,
  specification: LanguageSpecification,
  pruned: (axis: string) => boolean = () => false,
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
    if (pruned(axis)) return;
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
