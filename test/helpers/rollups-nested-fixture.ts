/**
 * ROLLUPS-S1: a total of totals. A "Work order" (the project) with "Visit"
 * records that link to it (the phases); each visit has a "Materials" line
 * table and its own total of material cost; the work order adds its visits'
 * totals. Every block is general (rule 17): project/phase, job/visit,
 * contract/change order.
 */
import {
  LINK,
  NS,
  o,
  ORDER,
  v,
  VISIT,
  workOrderAuthored,
  type Authored,
} from './filtered-aggregates-fixture.js';

export const MATERIALS = `${NS}:entity.custom_visit_lines`;
export const MATERIALS_PARENT = `${NS}:relation.custom_visit_lines_parent`;
export const m = (local: string) => `${NS}:field.custom_visit_lines_${local}`;
export const VISIT_MATERIAL_COST = v('material_cost');
export const ORDER_MATERIAL_COST = o('material_cost');
export const ORDER_PLANNED_HOURS = o('planned_hours');

export const materialsPatches = [
  {
    kind: 'addLineTable',
    entity: VISIT,
    label: 'Materials',
    fields: [
      { label: 'Item', type: 'text', required: true },
      { label: 'Cost', type: 'decimal', scale: 2, required: true },
      { label: 'Used on', type: 'date', required: true },
    ],
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: VISIT,
    value: {
      kind: 'total',
      label: 'Material cost',
      relationId: MATERIALS_PARENT,
      aggregandFieldId: m('cost'),
    },
  },
];

/** The total of totals, and a plain link total beside it. */
export const nestedPatches = [
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Material cost',
      relationId: LINK,
      aggregandFieldId: VISIT_MATERIAL_COST,
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Planned hours',
      relationId: LINK,
      aggregandFieldId: v('hours'),
    },
  },
];

export function projectAuthored(
  options: { nested?: boolean; extra?: readonly unknown[] } = {},
): Authored {
  return workOrderAuthored({
    aggregates: false,
    patches: [
      ...materialsPatches,
      ...(options.nested === false ? [] : nestedPatches),
      ...(options.extra ?? []),
    ],
  });
}

/** Fix round 1: a phase under an optional parent phase (a self-link). */
export const SELF_LINK = `${NS}:relation.custom_visit_parent_visit`;
export const VISIT_SUB_HOURS = v('sub_visit_hours');
export const ORDER_SUB_HOURS = o('sub_visit_hours');
export const selfLinkPatches = (maximumLines?: number) => [
  { kind: 'addLink', entity: VISIT, label: 'Parent visit', target: VISIT },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: VISIT,
    value: {
      kind: 'total',
      label: 'Sub visit hours',
      relationId: SELF_LINK,
      aggregandFieldId: v('hours'),
      ...(maximumLines ? { maximumLines } : {}),
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ORDER,
    value: {
      kind: 'total',
      label: 'Sub visit hours',
      relationId: LINK,
      aggregandFieldId: VISIT_SUB_HOURS,
      ...(maximumLines ? { maximumLines } : {}),
    },
  },
];
