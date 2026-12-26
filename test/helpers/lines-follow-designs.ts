import {
  draftLinkedDocument,
  draftRecordAdditions,
} from '../../packages/customization/src/index.js';
import assert from 'node:assert/strict';
import {
  changed,
  entity,
  JOB,
  type Json,
  orderingChange,
  relation,
  withoutOrderingFor,
} from './part-for-record-designs.js';

/**
 * LINES-FOLLOW-1: two trades whose lines hold and take stock: repair jobs and
 * sales from the shelf. Both hold when they are opened and stay editable then.
 */
export const SALE = 'custom_counter_sales';
export const TRADES = [JOB, SALE] as const;

export const followChange = (
  record: string,
  linesFollow: { held: boolean; putBack: boolean; help: boolean },
) => ({
  kind: 'extendLifecycle',
  entity: entity(record),
  states: [],
  transitions: [],
  stock: { lines: relation(`${record}_lines_parent`), linesFollow },
});
export const ALL = { held: true, putBack: true, help: true };

/** Before anything is chosen: the hold stands in the way, as today. */
export function withoutFollowing(ordered = false): Json {
  const jobs = withoutOrderingFor(true);
  const sales = changed(
    changed(
      jobs,
      draftLinkedDocument(
        jobs,
        entity('location'),
        'Counter sales',
        'exactDecimal',
        {
          linesLabel: 'Goods',
          valueLabel: 'Needed',
          headerReference: { label: 'Customer', target: entity('party') },
          reference: { label: 'Product', target: entity('item') },
          stock: 'demandAndTakeWithCost',
          recordCost: true,
        },
      ),
    ),
    {
      kind: 'extendLifecycle',
      entity: entity(SALE),
      states: [],
      transitions: [],
      stock: {
        lines: relation(`${SALE}_lines_parent`),
        moves: [
          { action: 'Open', does: 'holds' },
          { action: 'Close', does: 'releases' },
          { action: 'Cancel', does: 'releases' },
        ],
        takeIn: ['Open'],
      },
    },
  );
  const made = TRADES.reduce<Json>((design, record) => {
    const parts = draftRecordAdditions(design, entity(record), {
      partReturns: true,
    });
    assert.ok(parts, `part returns are not offered on ${record}`);
    return changed(changed(design, parts), {
      kind: 'extendLifecycle',
      entity: entity(record),
      states: [],
      transitions: [],
      editableIn: ['Open'],
    });
  }, sales);
  return ordered ? changed(made, orderingChange(made)) : made;
}

export const withFollowing = (ordered = false): Json =>
  TRADES.reduce<Json>(
    (design, record) => changed(design, followChange(record, ALL)),
    withoutFollowing(ordered),
  );
