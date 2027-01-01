/**
 * PARTS-1: a kite shop whose record types a test made up, and parts over them that
 * no line of the program names: a box and an answer, a link, a must with a filler.
 * Invented names only.
 */
import assert from 'node:assert/strict';

import type { EnginePart } from '../../packages/canonical-model/src/engine-parts.js';
import type { PartFill } from '../../packages/canonical-model/src/parts-away-schema.js';
import {
  partAwayOf,
  type PartAway,
} from '../../packages/canonical-model/src/parts-away.js';
import {
  applyChain,
  authoredWith,
  baseAuthored,
  shows,
} from './change-history-fixture.js';

type Json = Record<string, unknown>;
export const N = 'northstar.app:';
export const MAKER = `${N}entity.custom_kite_maker`;
export const STAND = `${N}entity.custom_kite_stand`;
export const box = (name: string) => `${N}field.custom_kite_stand_${name}`;
export const answer = (name: string) => `${N}option.custom_kite_stand_${name}`;
export const LINK = `${N}relation.custom_kite_stand_maker`;
export const HELPER = 'kite-helper';

const text = { type: 'text' };
/** A stand with a box of each kind, a link to who made it, and a helper. */
export const kiteTypes = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Kite maker',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', ...text, required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Kite stand',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', ...text, required: true },
      { label: 'Care', ...text },
      { label: 'Notes', type: 'longText' },
      { label: 'Dry', type: 'yesNo', required: true },
      { label: 'Height', type: 'number' },
      { label: 'Weight', type: 'decimal', scale: 2 },
      { label: 'Opened', type: 'date' },
      { label: 'Paid in', type: 'currency' },
      {
        label: 'Price',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Wind', type: 'choice', options: ['Calm', 'Gale'] },
      {
        label: 'Ground',
        type: 'choice',
        options: ['Sand', 'Grass'],
        required: true,
      },
    ],
  },
  {
    kind: 'addLink',
    entity: STAND,
    label: 'Maker',
    target: MAKER,
    required: false,
  },
];
export const kiteDesign = (more: readonly Json[] = []): Json => {
  const design = authoredWith([...kiteTypes(), ...more]);
  design.package = baseAuthored().package;
  return design;
};

/** With a helper who may do all with a stand and never sees its care. */
export function helpedDesign(design = kiteDesign()): Json {
  const applied = applyChain(
    [
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: HELPER,
          label: 'Helper',
          applicationPermissions: (design.permissions as Json[])
            .map(({ permissionId }) => String(permissionId))
            .filter((id) => id.includes('custom_kite_')),
        },
      },
      {
        kind: 'declareRoleReads',
        roleKey: HELPER,
        entity: STAND,
        hiddenFields: [box('care')],
      },
    ],
    design,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return { ...(applied.authored as Json), package: baseAuthored().package };
}

export const fixed = (value: PartFill['value']): PartFill => ({
  kind: 'fixed',
  value,
});
/** A part of the shop; no register is asked for it. */
export const kitePart = (
  name: string,
  of: Pick<EnginePart, 'boxes' | 'choices'>,
): EnginePart => ({
  partId: `made.up:part.${name.toLowerCase()}`,
  label: name,
  about: `${name} of a kite shop.`,
  takenOff: ['What was typed stays.'],
  clock: 'none',
  ...of,
});
export const PARTS = {
  care: kitePart('Care', { boxes: () => [{ fieldId: box('care') }] }),
  maker: kitePart('Makers', { boxes: () => [{ relationId: LINK }] }),
  gale: kitePart('Gales', {
    choices: () => [{ fieldId: box('wind'), optionId: answer('wind_gale') }],
  }),
  dry: kitePart('Shelter', {
    boxes: () => [{ fieldId: box('dry'), fill: fixed(true) }],
  }),
} as const;

/** The design with these parts away, as slice 3 will write it. */
export const without = <D extends object>(
  design: D,
  ...parts: readonly EnginePart[]
): D & { partsAway: PartAway[] } => ({
  ...design,
  partsAway: parts.map((part) => partAwayOf(design, part)),
});
/** And with everything back. */
export const back = <D extends object>(design: D): D => {
  const { partsAway: _away, ...rest } = design as D & { partsAway?: unknown };
  void _away;
  return rest as D;
};

/** READ-PARTS-1-S1: a stand that is sold only after somebody inspected it. */
export const SELL = `${N}operation.custom_kite_stand_action_sell`;
export const GUARD_WORDS = 'A stand is sold only after it was inspected.';
export const INSPECTED_PART = kitePart('Inspections', {
  boxes: () => [{ fieldId: box('inspected') }],
});
const v6 = { schemaVersion: 'v6' };
export const guardedDesign = (): Json => {
  const design = kiteDesign([
    shows(STAND),
    {
      kind: 'addField',
      entity: STAND,
      field: { label: 'Inspected', type: 'yesNo' },
    },
    {
      kind: 'declareLifecycle',
      entity: STAND,
      initial: 'Ready',
      states: [{ label: 'Ready' }, { label: 'Sold' }],
      transitions: [{ from: 'Ready', to: 'Sold', label: 'Sell' }],
    },
  ]);
  const applied = applyChain(
    [
      {
        kind: 'addValidation',
        rule: {
          kind: 'validationRule',
          ...v6,
          ruleId: `${N}rule.custom_kite_sell_guard`,
          targetId: STAND,
          boundOperationIds: [SELL],
          trigger: { kind: 'afterDefaultsOrChangedFields', ...v6 },
          absence: { kind: 'validationThreeValued', ...v6 },
          effect: 'refuse',
          existingRecords: 'grandfather',
          message: GUARD_WORDS,
          fieldAnchors: [box('inspected')],
          predicate: {
            kind: 'comparison',
            ...v6,
            operator: 'equal',
            left: {
              kind: 'field',
              ...v6,
              fieldId: box('inspected'),
              select: 'value',
            },
            right: {
              kind: 'literal',
              ...v6,
              scalar: { kind: 'boolean', value: true },
            },
          },
        },
      },
    ],
    design,
  );
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 900),
  );
  return { ...(applied.authored as Json), package: baseAuthored().package };
};
