/**
 * Customize patch application, derived-value (X12; placed here at the
 * APPLY-SPLIT reconciliation, moved verbatim from apply.ts; apply.ts
 * dispatches the member here).
 */
import {
  DEFAULT_MAXIMUM_LINES,
  MAXIMUM_ROLLUP_PRECISION,
} from '../../../canonical-model/src/line-totals.js';
import type { DerivedValueTerm } from '../derived-value.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
  slug,
} from './shared.js';

/**
 * X12: place one computed-value declaration (derived-value.ts). A total's or
 * derived total's ID comes from its label; a `value` operand names one of
 * this record's totals or derived totals by label. The compiler's binder
 * refuses every typing, order and cycle error by name.
 */
export function addDerivedValue(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addDerivedValue' }>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  // A built-in record type takes a computed value on a field the tenant
  // added (extension fields on built-ins); its own fields stay as shipped.
  if (!entity)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a record type to compute a value on.',
    );
  const tenantField = (fieldId: string) =>
    isTenantId(fieldId) && fieldId.startsWith(`${namespace}:field.`);
  const computed = (name: 'rollups' | 'derivedTotals') =>
    authored[name] === undefined ? [] : list(authored, name);
  const byLabel = (wanted: string): string | null => {
    const key = wanted.trim().toLowerCase();
    const hit = [...computed('rollups'), ...computed('derivedTotals')].find(
      (entry) =>
        entry.entityId === patch.entity &&
        String(entry.label).trim().toLowerCase() === key,
    );
    return hit ? String(hit.fieldId) : null;
  };
  let missing: string | null = null;
  const resolve = (term: DerivedValueTerm): Json => {
    switch (term.kind) {
      case 'value': {
        const fieldId = byLabel(term.label);
        if (!fieldId) missing ??= term.label;
        return { kind: 'field', fieldId: fieldId ?? '' };
      }
      case 'arithmetic':
        return {
          kind: 'arithmetic',
          operator: term.operator,
          left: resolve(term.left),
          right: resolve(term.right),
        };
      // X7: a duration or shift is placed as is, its operands resolved.
      case 'duration':
        return {
          ...term,
          from: resolve(term.from),
          to: resolve(term.to),
        };
      case 'shift':
        return {
          ...term,
          from: resolve(term.from),
          amount: resolve(term.amount),
        };
      default:
        return { ...term };
    }
  };
  const [, entityLocal = 'record'] = patch.entity.split(':entity.');
  const newId = (text: string) =>
    `${namespace}:field.custom_${entityLocal.replace(/^custom_/u, '')}_${slug(text).slice(0, 45)}`;
  const taken = (fieldId: string) =>
    [
      ...list(authored, 'fields'),
      ...(authored.calculatedDisplayFields === undefined
        ? []
        : list(authored, 'calculatedDisplayFields')),
      ...computed('rollups'),
      ...computed('derivedTotals'),
    ].some((entry) => entry.fieldId === fieldId);
  const value = patch.value;
  const append = (name: string, declaration: Json) => {
    authored[name] = [
      ...(authored[name] === undefined ? [] : list(authored, name)),
      declaration,
    ];
  };
  switch (value.kind) {
    case 'derived':
    case 'createOnly': {
      if (!tenantField(value.fieldId))
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Choose a field you added to this record type.',
        );
      const name =
        value.kind === 'derived' ? 'derivedDecimals' : 'createOnlyFields';
      if (
        authored[name] !== undefined &&
        list(authored, name).some((entry) => entry.fieldId === value.fieldId)
      )
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          value.kind === 'derived'
            ? 'That field is already computed.'
            : 'That field is already fixed at creation.',
        );
      if (value.kind === 'createOnly') {
        append(name, {
          schemaVersion: 'v6',
          fieldId: value.fieldId,
          entityId: patch.entity,
        });
        return null;
      }
      const expression = resolve(value.expression);
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      append(name, {
        schemaVersion: 'v6',
        fieldId: value.fieldId,
        entityId: patch.entity,
        expression,
        rounding: 'halfAwayFromZero',
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
      });
      return null;
    }
    case 'total':
    case 'derivedTotal': {
      const fieldId = newId(value.label);
      if (taken(fieldId) || byLabel(value.label))
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'A field of this record already uses that name.',
        );
      if (value.kind === 'total') {
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          relationId: value.relationId,
          operator: 'sum',
          aggregandFieldId: value.aggregandFieldId,
          maximumLines: value.maximumLines ?? DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
        });
        return null;
      }
      const expression = resolve(value.expression);
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      append('derivedTotals', {
        schemaVersion: 'v6',
        fieldId,
        entityId: patch.entity,
        label: value.label,
        expression,
        rounding: 'halfAwayFromZero',
        precision: value.precision ?? MAXIMUM_ROLLUP_PRECISION,
        scale: value.scale,
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
      });
      return null;
    }
  }
}
