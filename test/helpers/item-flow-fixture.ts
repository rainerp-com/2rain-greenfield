/**
 * BOM-5 ITEM-FLOW: "Lines count toward stock planning" (`declareItemFlow`)
 * on the repair order the PARTS-FROM-STOCK fixture builds through
 * Customize, and a second record type for supply. A repair order and an
 * inbound transfer are test cases only (rule 17).
 */
import { NS, ent, fld, rel } from './line-stock-fixture.js';

export const state = (record: string, local: string) =>
  `${NS}:state.custom_${record}_${local}`;

/** A "Used" number on the repair order's lines, for `settled`. */
export const usedField = {
  kind: 'addField',
  entity: ent('repair_order_lines'),
  field: { label: 'Used', type: 'decimal', scale: 2 },
} as const;

/** Demand: a repair order's parts while it is Parts used or Done. */
export function itemFlowMember(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'declareItemFlow',
    schemaVersion: 'v6',
    label: 'Repair orders',
    direction: 'demand',
    recordType: ent('repair_order'),
    lines: rel('repair_order_lines_parent'),
    item: rel('repair_order_lines_item'),
    quantity: fld('repair_order_lines_qty'),
    settled: { kind: 'none' },
    states: [
      state('repair_order', 'parts_used'),
      state('repair_order', 'done'),
    ],
    ...overrides,
  };
}
