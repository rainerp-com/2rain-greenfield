/**
 * CASH-BASIS-1: some sources ask something of every report over them, because
 * their figures go by it. The company says it once, on the form; there is no
 * default and nobody answers for it. Tried on a source no engine of ours has.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  sourceReportEditor,
  sourceReportChoices,
} from '../../apps/web/src/customize-source-report.js';
import {
  engineCatalogue,
  engineSourceIndex,
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  makesSourceChoice,
  openedSourceReport,
} from '../../packages/canonical-model/src/source-report-body.js';
import { sourceReportWords } from '../../packages/canonical-model/src/source-report-words.js';
import {
  sourceReportProblem,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import { runSourceReport } from '../../packages/postgres-provider/src/source-report-run.js';
import { sentForm } from '../helpers/source-report-designs.js';

const NS = 'invented.orchard';
const TIDE = `${NS}:choice.weighed`;
const crates: EngineSourceDeclaration = {
  sourceId: `${NS}:source.crates`,
  label: 'Crates of the orchard',
  row: 'one crate',
  columns: [
    { columnId: `${NS}:column.sort`, label: 'Sort', value: { kind: 'text' } },
    {
      columnId: `${NS}:column.weight`,
      label: 'Weight',
      value: { kind: 'quantity', unit: 'kg' },
      adds: true,
    },
  ],
  chooses: [
    {
      choiceId: TIDE,
      label: 'Crates are weighed',
      words: 'Ask the buyer.',
      options: [
        { optionId: 'full', label: 'with the crate' },
        { optionId: 'net', label: 'without the crate' },
      ],
    },
  ],
  parts: [
    {
      partId: `${NS}:part.all`,
      label: 'All',
      rests: { queryIds: [`${NS}:query.all`], fieldIds: [] },
    },
  ],
  speaksOf: 'now',
  companies: 'one',
  order: [],
  limits: { rows: 10 },
};
let declared: readonly EngineSourceDeclaration[] = [crates];
registerEngineSourceProvider({ provider: NS, sources: () => declared });
const sourceOf = (id: string) => (id === crates.sourceId ? crates : undefined);
const choices: SourceReportChoices = {
  sourceId: crates.sourceId,
  rows: { kind: 'by', columns: [{ columnId: `${NS}:column.sort` }] },
  figures: [{ columnId: `${NS}:column.weight`, label: 'Weight', show: 'net' }],
  csv: false,
};
const said = (optionId: string, choiceId = TIDE): SourceReportChoices => ({
  ...choices,
  chosen: [{ choiceId, optionId }],
});
const ASKS =
  'Say first: “Crates are weighed” with the crate or without the crate. Ask the buyer.';
const host = {
  source: { listSurfaceId: `${NS}:surface.list` },
  label: 'Orchard',
  reports: [],
} as unknown as Parameters<typeof sourceReportEditor>[0];

void test('a choice nobody made, one that is none, and both at once are refused', () => {
  assert.equal(sourceReportProblem(choices, sourceOf), ASKS);
  assert.equal(sourceReportProblem(said('both'), sourceOf), ASKS);
  assert.equal(
    sourceReportProblem(
      { ...choices, chosen: ['full', 'net'].map((o) => said(o).chosen![0]!) },
      sourceOf,
    ),
    ASKS,
  );
  assert.match(
    sourceReportProblem(
      {
        ...choices,
        chosen: [
          ...said('net').chosen!,
          ...said('x', `${NS}:choice.no`).chosen!,
        ],
      },
      sourceOf,
    )!,
    /does not ask for a choice this report makes/u,
  );
  assert.equal(sourceReportProblem(said('net'), sourceOf), null);
});

void test('the form asks, chooses nothing by itself, and keeps what was said', () => {
  const form = sentForm(
    sourceReportEditor(host, crates, { label: 'Crates', choices }),
  );
  assert.equal(form.chosen0, '', 'the form chose for the company');
  assert.throws(() => sourceReportChoices(crates, form), { message: ASKS });
  const html = sourceReportEditor(host, crates, {
    label: 'Crates',
    choices: said('net'),
  });
  assert.match(html, /Ask the buyer\./u);
  assert.deepEqual(
    sourceReportChoices(crates, sentForm(html)).chosen,
    said('net').chosen,
  );
  assert.ok(
    sourceReportWords(crates, said('net')).includes(
      'Crates are weighed without the crate.',
    ),
  );
});

void test('a saved report without the choice is there, shows nothing and says what is missing', async () => {
  const sources = engineSourceIndex({});
  const report = openedSourceReport(sources, choices);
  assert.ok(report, 'the report is told as gone');
  const answer = await runSourceReport(
    {
      get pool(): never {
        throw new Error('it was read');
      },
    } as never,
    report,
    {},
  );
  assert.deepEqual(answer, {
    kind: 'refused',
    why: `This report shows nothing yet. ${ASKS} It is said in Customize, on the form of this report.`,
  });
  assert.equal(makesSourceChoice({ engine: choices }), false);
  assert.equal(makesSourceChoice({ engine: said('net') }), true);
});

void test('a choice of no answer, or one offered twice, is no source', () => {
  const [one] = crates.chooses!;
  for (const chooses of [
    [{ ...one!, options: [] }],
    [one!, one!],
    [{ ...one!, options: [one!.options[0]!, one!.options[0]!] }],
  ]) {
    declared = [{ ...crates, chooses }];
    assert.equal(engineCatalogue({}).problems.length, 1);
  }
  // One answer is still said by whoever makes the report (TOGETHER-1).
  for (const good of [
    crates,
    { ...crates, chooses: [{ ...one!, options: [one!.options[0]!] }] },
  ]) {
    declared = [good];
    assert.deepEqual(engineCatalogue({}).problems, []);
  }
});
