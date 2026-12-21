/**
 * LABOUR-COST-2: the record page's two labour lines and the ways out that
 * cannot carry the gate. The server sends labour only to a viewer who may
 * read every entry's rate; the panel prints what it is sent and says so when
 * it is withheld. The AI's record view keeps values only, so neither labour
 * nor a rate reaches a model; a calculated value cannot name pay rates.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderLabourCost } from '../../apps/web/src/component-registry.js';
import { compactRecord } from '../../packages/operations-agent/src/session.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';

const record = (extra: Partial<SemanticRecordDto>) =>
  ({
    recordId: '00000000-0000-4000-8000-000000000001',
    entityId: 'northstar.app:entity.custom_job',
    revision: 1,
    values: { 'northstar.app:field.custom_job_name': 'Pump' },
    ...extra,
  }) as unknown as SemanticRecordDto;
const posted = {
  status: 'available',
  cutover: '2031-01-01T00:00:00Z',
  months: [],
  totals: [
    {
      currency: 'CAD',
      revenue: '500.00',
      cost: '120.00',
      margin: '380.00',
    },
  ],
} as unknown as NonNullable<SemanticRecordDto['costObjectProfitAndLoss']>;

test('the panel says labour is not shown when the server withholds it', () => {
  const html = renderLabourCost(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: { status: 'withheld' },
    }),
  );
  assert.equal(
    html,
    '<p class="labour-cost">Labour cost is not shown to you.</p>',
  );
  assert.equal(
    renderLabourCost(record({ costObjectProfitAndLoss: posted })),
    '',
  );
});

test('labour (not posted) and margin after labour, from the posted margin', () => {
  const html = renderLabourCost(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 3,
        missing: 0,
        totals: [{ currency: 'CAD', amount: '70.25', entries: 3 }],
      },
    }),
  );
  assert.match(
    html,
    /<th>Labour \(not posted\)<\/th><th>Margin after labour<\/th>/u,
  );
  assert.match(html, /<td>CAD<\/td><td>70\.25<\/td><td>309\.75<\/td>/u);
});

test('a missing rate is stated with a count and margin after labour is not shown', () => {
  const html = renderLabourCost(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 3,
        missing: 2,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
      },
    }),
  );
  assert.match(html, /<td>30\.00<\/td><td>Not shown<\/td>/u);
  assert.match(
    html,
    /2 time entries on this record have no pay rate on their work day: labour leaves them out, and margin after labour is not shown\./u,
  );
});

test('the AI sees record values only: never labour, a rate or a margin after labour', () => {
  const compact = compactRecord(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 1,
        missing: 0,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
      },
    }),
  );
  assert.deepEqual(
    Object.keys(compact as object).sort(),
    ['recordId', 'values'],
    'the AI sees record values only',
  );
  assert.doesNotMatch(JSON.stringify(compact), /labour|30\.00/iu);
});

test('a calculated value cannot read pay rates or labour', () => {
  for (const kind of ['payRates', 'labourCost', 'labour'])
    assert.equal(
      CustomizationPatchSchema.safeParse({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: 'northstar.app:entity.custom_job',
        value: { kind: 'total', label: 'Labour', source: { kind } },
      }).success,
      false,
      'a calculated value cannot read ' + kind,
    );
});
