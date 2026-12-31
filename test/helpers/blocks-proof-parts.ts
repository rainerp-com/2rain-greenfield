/**
 * BLOCKS-PROOF-1: small words the drafts of its companies are written in. Each
 * gives the change that a form of Customize sends (rule 17: no trade here).
 */
import assert from 'node:assert/strict';

import {
  customizationTargets,
  parseFormula,
} from '../../packages/customization/src/index.js';
import { formulaFields } from '../../packages/customization/src/formula-fields.js';
import { ratioOperandsOf } from '../../packages/customization/src/ratio-draft.js';
import { entity, field, relation, type Json } from './proof-names.js';
import { normalized, type Step } from './three-in-one-setup.js';

export const named = { label: 'Name', type: 'text', required: true };
export const hours = (label: string, more: Json = {}) => ({
  label,
  type: 'decimal',
  scale: 2,
  ...more,
});
export const cad = (label: string, more: Json = {}) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
  ...more,
});
export const worked = (type: string, value: Json): Json => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value,
});
/** A total of the records that link here by `through`: of a field, or how many. */
export const total = (
  type: string,
  label: string,
  through: string,
  of: string | null,
  more: Json = {},
) =>
  worked(type, {
    kind: 'total',
    label,
    relationId: relation(through),
    operator: of ? 'sum' : 'count',
    ...(of && { aggregandFieldId: of }),
    ...more,
  });
export const stages = (
  type: string,
  names: readonly string[],
  moves: readonly (readonly [string, string, string, true?])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: names[0],
  states: names.map((label) => ({ label })),
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
/** A rule on one action, as "What must be true before an action" sends it. */
export const waits = (
  type: string,
  action: string,
  requires: Json,
  message?: string,
): Step => ({
  name: `${action} on ${type} waits: ${String(requires.kind)}`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(type),
    action,
    requires,
    ...(message && { message }),
  }),
});
type Offered = NonNullable<
  ReturnType<typeof customizationTargets>['validationTargets']
>[number];
export const offeredOn = (authored: Json, type: string): Offered => {
  const target = customizationTargets(
    normalized(authored) as never,
  ).validationTargets!.find(({ entityId }) => entityId === entity(type));
  assert.ok(target, type);
  return target;
};
/** What the formula form of Customize answers to this formula: null, or why not. */
export function formRefuses(authored: Json, type: string, typed: string) {
  const parsed = parseFormula(
    typed,
    formulaFields(offeredOn(authored, type)).picker,
    undefined,
    true,
  );
  return parsed.status === 'refused' ? parsed.message : null;
}
/** A figure worked out from a formula, shown on the page and in the list. It
 * may name every total "Divide one value by another" offers, as the assistant
 * writes it; the formula form offers fewer of them (`formRefuses`). */
export const formula = (
  type: string,
  label: string,
  typed: string,
  /** It fills this field of the record instead: worked out at each save. */
  fills?: string,
): Step => ({
  name: `${label}: ${typed}`,
  draft: (authored) => {
    const target = offeredOn(authored, type);
    const { picker } = formulaFields(target);
    const known = new Set(picker.map(({ label: one }) => one));
    const parsed = parseFormula(
      typed,
      [
        ...picker,
        ...ratioOperandsOf(target).flatMap((one) =>
          one.total && !known.has(one.label)
            ? [{ ...one, total: true as const, date: false }]
            : [],
        ),
      ],
      undefined,
      true,
    );
    if (parsed.status === 'refused') throw new Error(parsed.message);
    return worked(type, {
      expression: parsed.term,
      typed,
      ...(fills
        ? { kind: 'derived', fieldId: field(fills) }
        : {
            kind: 'derivedTotal',
            label,
            scale: 2,
            ...(parsed.gives ? { gives: parsed.gives } : {}),
          }),
    });
  },
});
