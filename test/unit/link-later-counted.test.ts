/**
 * LINK-SET-LATER S3, C2: what other documents count of a record's lines, net of
 * what came back: 12 delivered and 5 back leaves 7, 12 and 12 nothing. What a
 * document gives back is stored below zero (0149, `progress_allocations_sign`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { countedFor } from '../../packages/postgres-provider/src/link-rests.js';

const N = 'northstar.app:';
const link = (id: string, more: object = {}) => ({
  link: {
    id: `${N}link.${id}`,
    measureId: `${N}measure.delivered`,
    targetHeaderType: `${N}entity.${id}`,
    ...more,
  },
});
const catalog = [
  { progress: { action: 'apply', links: [link('delivery')] } },
  { progress: { action: 'undo', links: [link('delivery')] } },
  { progress: { action: 'apply', links: [link('back', { kind: 'reduce' })] } },
  { progress: { action: 'floor', measures: [] } },
  {},
] as never;
const row = (id: string, line: string, on: string, amount: string) => ({
  link: `${N}link.${id}`,
  measure: `${N}measure.delivered`,
  line,
  on,
  amount: `${amount}.000000000000000000`,
});
const named = (...rows: ReturnType<typeof row>[]) =>
  countedFor(catalog, rows).map(({ how, entityId, recordId }) => [
    how,
    entityId,
    recordId,
  ]);
const delivery = ['counted', `${N}entity.delivery`, 'D-1'];

test('12 delivered and 5 back leaves 7; 12 and 12 nothing', () => {
  const out = row('delivery', 'line-1', 'D-1', '12');
  assert.deepEqual(named(out), [delivery]);
  assert.deepEqual(named(out, row('back', 'line-1', 'B-1', '-5')), [delivery]);
  assert.deepEqual(named(out, row('back', 'line-1', 'B-1', '-12')), []);
  // 10 is ten, not one.
  assert.deepEqual(
    named(
      row('delivery', 'line-1', 'D-1', '10'),
      row('back', 'line-1', 'B-1', '-1'),
    ),
    [delivery],
  );
});

test('what came back of one line gives nothing back of another', () => {
  assert.deepEqual(
    named(
      row('delivery', 'line-1', 'D-1', '12'),
      row('back', 'line-2', 'B-1', '-12'),
    ),
    [delivery],
  );
});

test('a way of counting that is gone from the design still counts', () => {
  assert.deepEqual(named(row('older', 'line-1', 'D-9', '2')), [
    ['counted', undefined, undefined],
  ]);
});
