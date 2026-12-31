/**
 * LABOUR-COST-2: the record page's two labour lines and the ways out that
 * cannot carry the gate. The server sends labour only to a viewer who may
 * read every entry's rate; the panel prints what it is sent and says so when
 * it is withheld. The AI's record view keeps values only, so neither labour
 * nor a rate reaches a model; a calculated value cannot name pay rates.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { costAnswers } from '../../apps/web/src/engine-answers/costing.js';
import { drawnByDefault, knownText } from '../helpers/record-part-pages.js';
import { journalReadBack } from '../../apps/web/src/surface-composition.js';
import { payRatesAnswer } from '../../apps/web/src/engine-answers/time.js';
import { timeClockSentence } from '../../apps/web/src/time-clock.js';
import {
  reportOffer,
  resolveReportChoices,
  type ReportCatalogSource,
} from '../../packages/canonical-model/src/declared-report.js';
import { compactRecord } from '../../packages/operations-agent/src/session.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import { labourCostAuthored, readApp } from '../helpers/labour-cost-fixture.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';

/** The rates as the default part of a page draws them. */
const renderPayRates = (rates: Parameters<typeof payRatesAnswer>[0]) =>
  drawnByDefault([payRatesAnswer(rates)]);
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

/** What the page says of labour; null when it says nothing. */
const labourText = (of: SemanticRecordDto) =>
  knownText(
    drawnByDefault(
      costAnswers({
        record: of,
        typeLabel: () => undefined,
        linkLabel: () => undefined,
        ownLabel: 'Job',
      }),
    ),
    'northstar.costing:source.labour',
  );

test('the panel says labour is not shown when the server withholds it', () => {
  const html = labourText(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: { status: 'withheld' },
    }),
  );
  assert.equal(html, 'Labour cost is not shown to you.');
  assert.equal(labourText(record({ costObjectProfitAndLoss: posted })), null);
});

test('labour (not posted) stands without a margin of its own', () => {
  const html = labourText(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 3,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '70.25', entries: 3 }],
      },
    }),
  );
  assert.equal(html, 'Labour Currency Labour (not posted) CAD 70.25');
  assert.doesNotMatch(html!, /margin|309\.75/iu);
});

test('hours that are in the books already are named in hours, never in money', () => {
  const html = labourText(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 2,
        missing: 0,
        running: 0,
        totals: [],
        booked: { waiting: 5400, goods: 21600 },
      },
    }),
  );
  assert.match(html!, /1\.50 hours wait on an account in the books/u);
  assert.match(html!, /6\.00 hours are in finished goods/u);
  assert.doesNotMatch(html!, /CAD/u);
});

test('a missing rate is stated with a count, and that the margin is not shown', () => {
  const html = labourText(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 3,
        missing: 2,
        running: 0,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
      },
    }),
  );
  assert.match(html!, /CAD 30\.00/u);
  assert.match(
    html!,
    /2 time entries on this record have no pay rate on their work day: labour leaves them out, and the margin is not shown\./u,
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
        running: 0,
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

test('a clock that still runs is said beside labour', () => {
  assert.match(
    labourText(
      record({
        costObjectProfitAndLoss: posted,
        labourCost: {
          status: 'shown',
          entries: 1,
          missing: 0,
          running: 1,
          totals: [{ currency: 'JPY', amount: '1200', entries: 1 }],
        },
      }),
    )!,
    /1 clock is still running on this record: its time is not in labour or in the margin yet\./u,
  );
});

test('a mistyped pay rate is refused in its own words, never with the typed value', () => {
  const said = (code: string) =>
    timeClockSentence(code, { name: 'Ana Ruiz', payRate: true });
  assert.match(said('timeClock.rateDateRefused'), /YYYY-MM-DD/u);
  assert.match(said('timeClock.rateAmountRefused'), /up to 4 decimals/u);
  assert.match(said('timeClock.rateCurrencyUnknown'), /three capital letters/u);
  assert.match(said('timeClock.ratePersonUnknown'), /Choose the person again/u);
  assert.equal(
    said('timeClock.humanOnly'),
    'Only a person can add a pay rate.',
  );
  for (const code of [
    'timeClock.rateDateRefused',
    'timeClock.rateAmountRefused',
    'timeClock.rateCurrencyUnknown',
    'timeClock.ratePersonUnknown',
    'timeClock.rateRefused',
    'timeClock.endpointUnavailable',
  ])
    assert.match(said(code), /^The pay rate was not added/u, code);
  assert.equal(
    timeClockSentence('anything.else', { name: 'Ana Ruiz' }),
    'Time could not be recorded. Try again.',
  );
});

test('the Pay rates list opens on a click and says which rate is in force', () => {
  const row = {
    lineId: '00000000-0000-4000-8000-000000000009',
    workerRecordId: '00000000-0000-4000-8000-000000000008',
    personName: 'Ana <Ruiz>',
    effectiveFrom: '2031-05-01',
    rate: '60.00',
    currency: 'CAD',
    addedBy: 'Olive Owner',
    state: 'inForce',
  } as const;
  const html = renderPayRates([
    row,
    { ...row, personName: null, state: 'corrected' },
  ]);
  assert.match(html, /<details><summary>Show 2 pay rates in this company/u);
  assert.match(
    html,
    />Ana &lt;Ruiz&gt;<\/th><td[^>]*>2031-05-01<\/td><td[^>]*>60\.00<\/td><td[^>]*>CAD<\/td><td[^>]*>Olive Owner<\/td><td[^>]*>In force<\/td>/u,
  );
  assert.match(html, /Name not shown to you.*Replaced by a correction/u);
  assert.match(renderPayRates([]), /No pay rate has been added/u);
});

test("a Task's journal stores a read-back without labour", () => {
  const kept = journalReadBack(
    record({
      costObjectProfitAndLoss: posted,
      labourCost: {
        status: 'shown',
        entries: 1,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
      },
    }),
  );
  assert.doesNotMatch(
    JSON.stringify(kept),
    /labour|30\.00/iu,
    'a labour figure is written down in a Task journal',
  );
  assert.match(JSON.stringify(kept), /Pump/u);
});

test('a report offers no pay rate or labour, and refuses one named by hand', () => {
  const definition = labourCostAuthored(
    readApp(),
  ) as unknown as ReportCatalogSource;
  let offers = 0;
  for (const surface of definition.surfaces) {
    const offer = reportOffer(definition, String(surface.surfaceId));
    if (!offer) continue;
    offers += 1;
    assert.doesNotMatch(JSON.stringify(offer.fields), /pay.?rate|labour/iu);
    for (const fieldId of [
      'northstar.app:field.custom_repair_order_labour_cost',
      'northstar.app:input.custom_repair_order_set_rate_rate',
    ])
      assert.equal(
        resolveReportChoices(offer, {
          dimensions: [],
          filters: [],
          measures: [
            {
              measureId: 'northstar.app:measure.custom_labour',
              label: 'Labour',
              kind: 'aggregate',
              operator: { kind: 'sum', fieldId },
            },
          ],
          outputs: [{ kind: 'table' }],
        } as unknown as Parameters<typeof resolveReportChoices>[1]),
        fieldId,
      );
  }
  assert.ok(offers > 0, 'the release offers at least one report source');
});
