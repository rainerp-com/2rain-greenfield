/**
 * STOCK-DIMENSIONS-1: an owner-built record whose lines take stock in a
 * unit the person chooses. A work order is a test case only.
 */
import { ent, fld, NS, rel } from './line-stock-fixture.js';

export const LINES = 'work_order_lines';

/** The record, its lines and a lifecycle, as an owner builds them. */
export function sellingUnitHost(label = 'Work order') {
  const local = label.toLowerCase().replaceAll(' ', '_');
  const lines = `${local}_lines`;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: ent(local),
        label: 'Take from',
        target: `${NS}:entity.location`,
      },
      {
        kind: 'addLineTable',
        entity: ent(local),
        label: 'Lines',
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Qty', type: 'decimal', scale: 2, required: true },
          { label: 'Stock unit', type: 'text' },
          { label: 'Entered qty', type: 'decimal', scale: 2 },
          { label: 'Entered unit', type: 'text' },
        ],
      },
      {
        kind: 'addLink',
        entity: ent(lines),
        label: 'Item',
        target: `${NS}:entity.item`,
        required: true,
      },
    ],
  };
}

export function sellingUnitMember(
  label = 'Work order',
  overrides: Record<string, unknown> = {},
) {
  const local = label.toLowerCase().replaceAll(' ', '_');
  const lines = `${local}_lines`;
  return {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: ent(local),
    lines: rel(`${lines}_parent`),
    item: rel(`${lines}_item`),
    quantity: fld(`${lines}_qty`),
    unit: fld(`${lines}_stock_unit`),
    enteredUnits: {
      quantity: fld(`${lines}_entered_qty`),
      unit: fld(`${lines}_entered_unit`),
    },
    location: { on: 'header', link: rel(`${local}_take_from`) },
    take: { when: 'button' },
    costing: 'quantityOnly',
    ...overrides,
  };
}
