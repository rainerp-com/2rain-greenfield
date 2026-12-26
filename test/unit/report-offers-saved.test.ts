/**
 * REPORT-OPENS-1: whatever the form of a report offers can be saved, on every
 * list of a company's design, one offer at a time; and what is refused is said
 * with the name of the field. State is a field the compiler adds: the written
 * design does not have it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allFields,
  at,
  columnChoices,
  dimensionChoices,
  measureChoices,
  reportSubmission,
} from '../../apps/web/src/customize-report.js';
import {
  raisedFromTypes,
  voidPapersOf,
} from '../../packages/canonical-model/src/report-papers.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  applyReportRevision,
  draftReport,
  reportProblemWords,
  reportTargets,
  type ReportTarget,
} from '../../packages/customization/src/report-revision.js';
import { entity } from '../helpers/proof-names.js';
import { STATE, targetOn } from '../helpers/report-opens-world.js';
import {
  INVOICE,
  ORDER,
  price,
  UNIT,
  UNIT_STEPS,
} from '../helpers/several-units.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const { authored } = composeSteps([...UNIT_STEPS, price]);
const finished = catalogDefinition(authored);
type Choices = Record<string, unknown>;

/** Drafted as the form drafts it and checked as the save checks it. */
function saved(target: ReportTarget, choices: Choices): string | null {
  const patch = draftReport(target, 'Offer', {
    ...(target.grain === 'line' && { grain: 'line' }),
    filters: [],
    outputs: [{ kind: 'table' }],
    ...choices,
  } as never);
  const def = { ...authored, surfaces: [...(authored.surfaces as object[])] };
  return applyReportRevision(def as never, patch, false, () => finished);
}

test('every offer of the form can be saved', () => {
  let offers = 0;
  for (const target of reportTargets(finished)) {
    const count = [measureChoices(target)[0]!.value];
    const dims = dimensionChoices(target, '');
    const first = dims[0];
    if (!first) continue;
    const other = (fieldId: unknown) =>
      dims.find((d) => (d.value as Choices).fieldId !== fieldId)?.value;
    const tried = (label: string, choices: Choices) => {
      offers += 1;
      let problem: string | null;
      try {
        problem = saved(target, choices);
      } catch (error) {
        problem = String(error);
      }
      assert.equal(problem, null, `${target.label}: ${label}`);
    };
    for (const d of dims)
      tried(d.label, { dimensions: [d.value], measures: count });
    for (const m of measureChoices(target))
      tried(m.label, { dimensions: [first.value], measures: [m.value] });
    for (const f of allFields(target))
      for (const kind of [
        'equals',
        ...(f.operand.type === 'choice' ? ['membership'] : []),
        ...(f.operand.basis && !f.operand.via ? ['dateRange'] : []),
      ])
        tried(`filter ${f.label} ${kind}`, {
          dimensions: [first.value],
          measures: count,
          filters: [{ kind, ...at(f) }],
        });
    for (const c of columnChoices(target, '')) {
      const { fieldId, kind } = c.value as { fieldId: string; kind: string };
      const row = other(fieldId);
      if (row)
        tried(`columns ${c.label}`, {
          dimensions: [row],
          measures: count,
          columns: c.value,
          ...(kind === 'calendar' && {
            filters: [{ kind: 'dateRange', fieldId }],
          }),
        });
    }
  }
  assert.ok(offers > 500, `only ${String(offers)} offers were tried`);
});

test('a refusal names the field and never its ID', () => {
  const target = targetOn(authored, INVOICE);
  const patch = draftReport(target, 'By state', {
    dimensions: [{ kind: 'direct', fieldId: STATE }],
    measures: [measureChoices(target)[0]!.value],
    filters: [],
    outputs: [{ kind: 'table' }],
  } as never);
  // Without the finished design this is the refusal of the finding.
  const refused = applyReportRevision(
    { ...authored, surfaces: [...(authored.surfaces as object[])] } as never,
    patch,
    false,
  );
  assert.ok(refused);
  assert.doesNotMatch(refused, /northstar\.app:/u);
  assert.match(reportProblemWords(finished, STATE), /^“State” cannot be used/u);
  assert.throws(
    () =>
      draftReport(target, 'Wrong', {
        dimensions: [{ kind: 'direct', fieldId: STATE }],
        measures: [
          {
            kind: 'inline',
            measureId: 'northstar.app:measure.custom_wrong',
            label: 'Wrong',
            operator: { kind: 'sum', fieldId: STATE },
          },
        ],
        filters: [],
        outputs: [{ kind: 'table' }],
      } as never),
    /“State” cannot be used here the way it was chosen/u,
  );
});

test('money of papers leaves void ones out, and only that', () => {
  const target = targetOn(authored, INVOICE);
  const draft = (form: Record<string, string>) =>
    reportSubmission([target], {
      surface: target.source.listSurfaceId,
      prior: '',
      label: 'R',
      group0: JSON.stringify({ kind: 'direct', fieldId: STATE }),
      ...form,
    }).body;
  const total = JSON.stringify(
    measureChoices(target).find((m) => m.label === 'Sum Total')!.value,
  );
  const count = JSON.stringify(measureChoices(target)[0]!.value);
  const kept = { ...voidPapersOf(finished, entity(INVOICE)) };
  assert.ok(kept.stateId);
  const papers = (body: ReturnType<typeof draft>) =>
    'voidPapers' in body ? body.voidPapers : undefined;
  assert.deepEqual(papers(draft({ measure0: total })), kept);
  assert.equal(papers(draft({ measure0: total, voidPapers: 'on' })), undefined);
  assert.equal(draft({ measure0: count }).version, 'grouped-report/v1');
  // A record type of the company's own has no void papers.
  assert.equal(targetOn(authored, ORDER).voidPapers, undefined);
});

test('what writes a paper: a price rule on a line, a bill button, Collect', () => {
  assert.deepEqual(raisedFromTypes(finished, entity(INVOICE)), [
    entity(ORDER),
    entity(UNIT),
  ]);
  const button = (target: object, sourceEntityId: string) =>
    raisedFromTypes(
      {
        relations: [
          { relationId: 'lines', sourceEntity: { targetId: 'job_lines' } },
        ],
        documentGenerations: [{ sourceEntityId, target }],
      },
      'invoice',
    );
  assert.deepEqual(
    button(
      {
        kind: 'bill',
        documentEntityId: 'invoice',
        lines: { relationId: 'lines' },
      },
      'job',
    ),
    ['job', 'job_lines'],
  );
  assert.deepEqual(
    button({ kind: 'collect', sources: [{ entityId: 'visit' }] }, 'invoice'),
    ['visit'],
  );
  assert.deepEqual(
    button({ kind: 'bill', documentEntityId: 'bill', lines: {} }, 'job'),
    [],
  );
});
