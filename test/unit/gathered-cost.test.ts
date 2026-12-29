/**
 * MADE-COST-1: "What goes into the cost" in Customize. The change names the
 * lines on the finish that is there, writes two operations under rights that
 * exist, and brings the three buttons; the compiler refuses a line that is none.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  gatheredCostDeclarationProblem,
  GATHERED_COST_OPERATION_READER,
  gatheredLinesOf,
} from '../../packages/canonical-model/src/gathered-cost.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  costTold,
  stockFinishSentence,
} from '../../packages/canonical-model/src/stock-finish.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  costLinesKind,
  costLinesOffers,
} from '../../packages/customization/src/change-kinds/declare-cost-lines.js';
import { costsOffered } from '../../packages/postgres-provider/src/stock-setup-review.js';
import { placedButton } from '../helpers/engine-press.js';
import { finishDesign, IDS } from '../helpers/finish-designs.js';
import {
  clockedJobs,
  COST_LINES,
  LINES,
  madeCostDesign,
  SETUP,
} from '../helpers/made-cost-designs.js';
import { entity, JOB, type Json } from '../helpers/part-for-record-designs.js';

const before = clockedJobs();
const after = madeCostDesign();
const rows = (design: Json, key: string) => design[key] as Json[];
const applied = (design: Json, patch: unknown) =>
  customization.applyCustomizationPatches(design, [patch as never]) as {
    status: string;
    message?: string;
    authored: Json;
  };

test('it names the lines on the finish and writes two operations under rights that exist', () => {
  assert.deepEqual(
    gatheredLinesOf(after, entity(JOB)).map(({ line, label, kind }) => [
      line,
      label,
      kind,
    ]),
    [
      [LINES.hours, 'Hours', 'hours'],
      [LINES.overhead, 'Overhead', 'perHour'],
      [LINES.setup, 'Setup cost', 'field'],
      [LINES.percent, 'Small material', 'percent'],
    ],
  );
  assert.deepEqual(
    rows(after, 'permissions').map((p) => p.permissionId),
    rows(before, 'permissions').map((p) => p.permissionId),
    'a permission is new',
  );
  const finish = rows(after, 'operations').find(
    (o) => o.operationId === IDS.finish,
  )!;
  const wait = rows(after, 'operations').find(
    (o) => (o.gatheredCost as Json | undefined)?.act === 'wait',
  )!;
  assert.deepEqual(wait.permission, finish.permission);
  const model = normalizeApplicationPackage(after);
  assert.equal(gatheredCostDeclarationProblem(model as never), null);
  assert.ok(
    postingOperationReaderFloors(model as never).includes(
      GATHERED_COST_OPERATION_READER,
    ),
  );
  const old = normalizeApplicationPackage(before);
  assert.ok(
    !postingOperationReaderFloors(old as never).includes(
      GATHERED_COST_OPERATION_READER,
    ),
  );
});

test('it brings its three buttons once, and a second choice keeps them', () => {
  const wanted = (['chooseCosts', 'costsWait', 'costsBack'] as const).map(
    (action) => placedButton(action, JOB, 'detail'),
  );
  const buttons = (design: Json) =>
    rows(design, 'surfaces')
      .flatMap((surface) => (surface.popupActions ?? []) as Json[])
      .map((one) => String(one.actionId))
      .filter((id) => wanted.includes(id));
  assert.deepEqual(buttons(before), []);
  assert.deepEqual(buttons(after), wanted);
  const less = applied(after, {
    kind: 'declareCostLines',
    entity: entity(JOB),
    hours: 'yes',
  });
  assert.equal(less.status, 'applied', JSON.stringify(less).slice(0, 300));
  assert.equal(gatheredLinesOf(less.authored, entity(JOB)).length, 1);
  assert.deepEqual(buttons(less.authored), buttons(after));
});

test('hours only at a rate of work, no percentage of itself, and nothing for a type that makes nothing', () => {
  const [offer] = costLinesOffers(finishDesign());
  assert.equal(offer!.hours, false, 'no clock, so no hours');
  assert.equal(costLinesOffers(before)[0]!.hours, true);
  for (const [design, patch, said] of [
    [
      finishDesign(),
      { kind: 'declareCostLines', entity: entity(JOB), hours: 'yes' },
      /cost rate may be for work/u,
    ],
    [
      before,
      { kind: 'declareCostLines', entity: entity(JOB) },
      /at least one/u,
    ],
    [
      before,
      { kind: 'declareCostLines', entity: entity(JOB), percent: 'Extra' },
      /Say both/u,
    ],
    [
      before,
      {
        kind: 'declareCostLines',
        entity: entity('location'),
        fields: [SETUP],
      },
      /goods go into stock/u,
    ],
    [after, COST_LINES, /exactly these costs already/u],
  ] as const) {
    const refused = applied(design, patch);
    assert.equal(refused.status, 'refused', JSON.stringify(patch));
    assert.match(String(refused.message), said);
  }
});

test('every refusal of the ledger has its words, and what is left out is named', () => {
  for (const [code, said] of [
    ['waitsMore: 4000 CAD 2', /CAD 40\.00 more waits here/u],
    ['onlyWaits: 9600 CAD 2', /Only CAD 96\.00 waits/u],
    ['hoursWithoutRate: 7200', /^2\.00 hours have no cost rate of work/u],
    ['noAccount: Overhead', /No account is named for “Overhead”/u],
    [
      'beforePress: 2026-06-02',
      /on 2026-06-02\. Name that day or a later one/u,
    ],
    ['nothingNew', /nothing new/u],
    ['nothingWaits', /Nothing of this record waits/u],
  ] as const)
    assert.match(stockFinishSentence(`stockFinish.${code}`) ?? '', said, code);
  const said = costTold(
    {
      lines: [
        {
          label: 'Hours',
          kind: 'hours',
          came: '24700',
          took: '0',
          waits: '0',
          over: '0',
        },
        {
          label: 'Setup',
          kind: 'field',
          came: '8000',
          took: '10000',
          waits: '0',
          over: '2000',
        },
      ],
      off: [{ label: 'Overhead', kind: 'perHour' }],
      hours: {
        seconds: 21600,
        missing: 0,
        otherCurrency: 5400,
        currencies: ['USD'],
        otherCompany: 10800,
        older: [
          {
            label: 'Overhead',
            day: '2026-06-10',
            currency: 'USD',
            seconds: 16200,
          },
          {
            label: 'Overhead',
            day: '2026-06-11',
            currency: 'USD',
            seconds: 3600,
          },
          {
            label: 'Overhead',
            day: '2026-06-12',
            currency: 'EUR',
            seconds: 5400,
          },
        ],
        running: 1,
      },
      later: [
        { day: '2026-06-02', currency: 'CAD', scale: 2, amount: '12000' },
        // Another currency has decimals of its own.
        { day: '2026-06-03', currency: 'JPY', scale: 0, amount: '5000' },
      ],
    },
    { currency: 'CAD', scale: 2 },
  );
  assert.deepEqual(said.slice(0, 1), [
    'Hours: CAD 247.00 for 6.00 hours in all.',
  ]);
  const all = said.join('\n');
  for (const one of [
    /carry CAD 20\.00 more of Setup/u,
    /No overhead is in this figure/u,
    /1\.50 hours have a cost rate in USD and are left out/u,
    /“Overhead” leaves out 4\.50 hours of 2026-06-10, 1\.00 hours of 2026-06-11: an older amount in USD counts for those days\./u,
    /“Overhead” leaves out 1\.50 hours of 2026-06-12: an older amount in EUR counts for that day\./u,
    /3\.00 hours belong to another company/u,
    /One clock still runs/u,
    /CAD 120\.00 of 2026-06-02 is not in this figure/u,
    /JPY 5000 of 2026-06-03 is not in this figure/u,
  ])
    assert.match(all, one);
});

test('who switches the finish on in the books is offered the hours and the overhead, and nobody else is told a thing', () => {
  const offered = (design: Json, operationId: string) =>
    costsOffered(rows(design, 'operations'), operationId);
  assert.match(
    offered(after, IDS.finish)!,
    /Recommended: also the hours .* none is chosen for you/u,
  );
  assert.match(
    offered(before, IDS.finish)!,
    /turn on “What goes into the cost”/u,
  );
  assert.equal(offered(after, IDS.undoFinish), null);
  assert.equal(costsOffered(null, IDS.finish), null);
});

test('declareCostLines: the builder form and the AI drafter propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(before) as never,
  );
  const offers = customization.changeKindOffers(costLinesKind, targets);
  const offer = offers.find(
    (one) => (one as { entityId: string }).entityId === entity(JOB),
  );
  assert.ok(offer, 'the builder offers Jobs');
  const input = customization.changeKindFormInput(costLinesKind, offer, {
    hours: 'yes',
    perHour: 'Overhead',
    percent: 'Small material',
    'percentOf:parts': 'yes',
    [`fields:${SETUP}`]: 'yes',
  });
  assert.deepEqual(input, COST_LINES);
  const [built] = customization.changeKindMembers(
    costLinesKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareCostLines'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const model: customization.DraftingModel = {
    modelId: 'declare-cost-lines',
    next() {
      const answer = answers[asked++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Our own hours, overhead, small material and setup belong in what we make',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('the company gives its hours a name of its own, and changes it', () => {
  const lineOf = (design: Json) =>
    gatheredLinesOf(design, entity(JOB)).find(({ kind }) => kind === 'hours');
  assert.equal(lineOf(after)?.label, 'Hours');
  const named = applied(after, { ...COST_LINES, hoursLabel: 'Shop time' });
  assert.equal(named.status, 'applied', named.message);
  assert.deepEqual(lineOf(named.authored), {
    ...lineOf(after),
    label: 'Shop time',
  });
  const alone: Json = { ...COST_LINES, hoursLabel: 'Shop time' };
  delete alone.hours;
  const refused = applied(after, alone);
  assert.equal(refused.status, 'refused');
  assert.match(refused.message!, /goes with the hours/u);
});
