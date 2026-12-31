/**
 * YEAR-SLIPS-1, parts A and B, without a database. "Warden" and "Round" are
 * types made up for the test. A list offers the record a link names beside its
 * name; a layout for the rows of a report is written alike by the form and the
 * assistant, compiles, asks for its own reader and is good for nothing else; a
 * report names it, and it cannot be taken off under that report.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineSourceIndex } from '../../packages/canonical-model/src/engine-sources.js';
import {
  recordColumnId,
  recordColumnLinks,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import {
  ROW_PAPER_SURFACE_READER,
  rowPaperRefusal,
} from '../../packages/canonical-model/src/row-papers.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import type { PaperDefinition } from '../../packages/canonical-model/src/linked-paper.js';
import { compileDocumentTemplates } from '../../packages/compiler/src/document-templates.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  canReviseTemplateInForm,
  draftDocumentTemplate,
  templatePatchFromForm,
} from '../../packages/customization/src/document-template-draft.js';
import {
  draftSourceReport,
  sourceReportTargets,
} from '../../packages/customization/src/report-revision.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { holdsClosedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  applyChain,
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { paperTargets } from '../helpers/linked-paper-design.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { normalized } from '../helpers/three-in-one-setup.js';

type Json = Record<string, unknown>;
const WARDEN = `${NS}:entity.custom_warden`;
const ROUND = `${NS}:entity.custom_round`;
const LIST = `${NS}:surface.custom_round_list`;
const LINK = `${NS}:relation.custom_round_warden`;
const WARDEN_COLUMN = recordColumnId(ROUND, [LINK]);
const NAME = `${NS}:field.custom_warden_name`;
const HUT = `${NS}:field.custom_warden_hut`;
const COMPANY_NAME = `${NS}:field.legal_entity_name`;
const types: Json[] = [
  {
    kind: 'addRecordType',
    label: 'Warden',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hut', type: 'text' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Round',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Day', type: 'date' },
      { label: 'Hours', type: 'quantity', unit: 'h', scale: 2 },
      {
        label: 'Cost',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'addLink',
    entity: ROUND,
    target: WARDEN,
    label: 'Warden',
    required: false,
  },
];
const design = authoredWith(types);
const targetOf = (source: Json) =>
  paperTargets(source).find(({ entityId }) => entityId === WARDEN)!;
const layout = (more: Json = {}, source = design) =>
  draftDocumentTemplate(paperTargets(source), {
    kind: 'addDocumentTemplateRevision',
    entity: WARDEN,
    templateEdit: {
      label: 'Hours of a warden',
      documentKind: 'reportRow',
      heading: 'Hours',
      companyFields: [COMPANY_NAME],
      fields: [NAME, HUT],
      ...more,
    },
  });
const LAYOUT = String(layout().templateId);
const report = (more: Json = {}, source = authoredWith([...types, layout()])) =>
  sourceReportPatch(
    source,
    LIST,
    { reads: recordSourceId(LIST) },
    {
      label: 'Hours by warden',
      'by0.column': WARDEN_COLUMN,
      'figure0.column': `${NS}:field.custom_round_cost`,
      'figure0.label': 'Cost',
      day: `${NS}:field.custom_round_day`,
      papersLayout: LAYOUT,
      ...(more as Record<string, string>),
    },
  );
const outcome = (...chain: unknown[]) => {
  const applied = applyChain([...types, ...(chain as Json[])]);
  if (applied.status !== 'applied')
    return 'message' in applied ? applied.message : '';
  return (
    compileDocumentTemplates(normalized(applied.authored as never) as never)
      .message ?? ''
  );
};

test('a list offers the record a link names, beside its name and never in its place', () => {
  const source = engineSourceIndex(design).of(recordSourceId(LIST))!;
  const column = (id: string) => source.columns.find((c) => c.columnId === id)!;
  const named = column(WARDEN_COLUMN);
  const title = `${NS}:linked.relation.custom_round_warden.to.field.custom_warden_name`;
  assert.deepEqual(named.value, {
    kind: 'record',
    typeIds: [WARDEN],
    title: { columnId: title },
  });
  // The name keeps its own ID and another label: a report made before stays.
  assert.equal(column(title).value.kind, 'text');
  assert.notEqual(column(title).label, named.label);
  assert.deepEqual(recordColumnLinks(WARDEN_COLUMN), [LINK]);
  // Told with the right to both lists, whole, and to the link itself.
  const lists = [
    `${NS}:query.custom_warden_list`,
    `${NS}:query.custom_round_list`,
  ];
  assert.deepEqual([...named.rests!.queryIds].sort(), [...lists].sort());
  assert.deepEqual(named.rests!.wholeQueryIds, named.rests!.queryIds);
  assert.deepEqual(named.rests!.links, [
    { queryId: `${NS}:query.custom_round_list`, relationId: LINK },
  ]);
  const itself = column(recordColumnId(ROUND));
  assert.equal(
    itself.value.kind === 'record' && itself.value.typeIds[0],
    ROUND,
  );
});

test('the form and the assistant write the same layout, and the form opens it again', () => {
  const drafted = layout();
  assert.equal(drafted.identityFieldId, null);
  assert.deepEqual(
    drafted.layout.map(({ kind }) => kind),
    ['heading', 'company', 'field', 'field', 'row'],
  );
  const query = targetOf(design).queries[0]!.queryId;
  const typed = templatePatchFromForm(
    {
      label: 'Hours of a warden',
      documentKind: 'reportRow',
      previousRevisionId: '',
      identity: `${query}/`,
      heading: 'Hours',
      body: '',
      company_0: COMPANY_NAME,
      field_0: `${query}/${NAME}`,
      field_1: `${query}/${HUT}`,
      rowLabel: 'In detail',
      locale: 'en-CA',
      timeZone: 'UTC',
      currency: 'CAD',
      dateStyle: 'medium',
      pageSize: 'LETTER',
      numberGrouping: 'on',
      pageNumbers: 'on',
    },
    targetOf(design),
  );
  assert.deepEqual(
    { ...typed, revisionId: null },
    { ...drafted, revisionId: null },
  );
  const saved = authoredWith([...types, drafted]);
  const [stored] = targetOf(saved).templates;
  assert.ok(canReviseTemplateInForm(stored!, targetOf(saved)));
  // A field added under the figures, the name over them changed.
  const revised = draftDocumentTemplate(paperTargets(saved), {
    kind: 'addDocumentTemplateRevision',
    entity: WARDEN,
    templateEdit: { template: LAYOUT, under: [HUT], rowLabel: 'By month' },
  });
  assert.deepEqual(
    revised.layout
      .slice(-2)
      .map((block) => [block.kind, 'label' in block && block.label]),
    [
      ['row', 'By month'],
      ['field', 'Hut'],
    ],
  );
  assert.equal(outcome(drafted, revised), '');
});

test('what such a layout cannot be is refused in words', () => {
  const revision = layout() as unknown as DocumentTemplateRevision;
  const whole = normalized(design as never) as unknown as PaperDefinition;
  const said = (more: Partial<DocumentTemplateRevision>) =>
    rowPaperRefusal(whole, { ...revision, ...more });
  assert.equal(said({}), null);
  assert.match(
    said({ layout: revision.layout.filter(({ kind }) => kind !== 'row') })!,
    /says once where the figures of the row stand/u,
  );
  // Its number would be printed nowhere: a number is one of its fields.
  assert.match(said({ identityFieldId: NAME })!, /no number at the top/u);
  assert.throws(() => layout({ identityField: NAME }), /no number at the top/u);
  assert.match(
    said({ documentKind: 'workOrder' })!,
    /only on a layout for a row/u,
  );
  assert.match(
    said({ layout: [...revision.layout, { kind: 'code', draw: 'qr' }] })!,
    /its lines come from the report/u,
  );
  // PARTNER-CODES-1: a row of a report names no partner whose code it could be.
  assert.match(
    said({
      layout: [
        ...revision.layout,
        {
          kind: 'field',
          fieldId: NAME,
          label: 'Their number',
          via: [{ relationId: LINK, queryId: WARDEN, partner: LINK }],
        },
      ],
    } as never)!,
    /prints a code of a partner/u,
  );
  assert.match(
    said({
      layout: [
        ...revision.layout,
        { kind: 'company', fieldId: HUT, label: 'Not of the company' },
      ],
    })!,
    /“Not of the company”: choose a field that the page of your company shows/u,
  );
});

test('a report names the layout; both are closed; the layout stays while the report uses it', () => {
  const made = report();
  const { papers } = (made.body as { engine: { papers: unknown } }).engine;
  assert.deepEqual(papers, { layout: LAYOUT });
  assert.equal(outcome(layout(), made), '');
  for (const member of [layout(), made])
    assert.ok(holdsClosedPart(member as never));
  const taken = {
    kind: 'retireDocumentTemplate',
    schemaVersion: 'northstar.document-template-retire/v1',
    templateId: LAYOUT,
    previousRevisionId: null as string | null,
  };
  const first = layout();
  taken.previousRevisionId = first.revisionId;
  assert.match(
    outcome(first, made, taken),
    /A report makes a paper for each row by this layout/u,
  );
  // Without the papers on the report it goes.
  const targets = sourceReportTargets(
    authoredWith([...types, first, made]) as never,
  );
  const { engine } = made.body as { engine: Json };
  const { papers: off, ...without } = engine;
  assert.ok(off);
  const plain = draftSourceReport(
    targets,
    LIST,
    'Hours by warden',
    without as never,
    String(made.reportId),
  );
  assert.equal(outcome(first, made, plain, taken), '');
});

test('a report says in words why it can make no papers', () => {
  const saved = authoredWith([...types, layout()]);
  const other = draftDocumentTemplate(paperTargets(saved), {
    kind: 'addDocumentTemplateRevision',
    entity: ROUND,
    templateEdit: { label: 'Of a round', documentKind: 'reportRow' },
  });
  for (const [more, why, source] of [
    [
      { 'by0.column': `${NS}:field.custom_round_name` },
      /first column is a record/u,
    ],
    [{ compare: 'before' }, /made of one period/u],
    [{ papersLeast: '5,00' }, /write the amount below which none is made/u],
    [{ papersLeast: '5', papersFigure: '3' }, /Say of which figure/u],
    [{ papersLeast: '5', papersCurrency: 'usd' }, /“Cost” is not in USD/u],
    [{ papersLayout: `${NS}:template.custom_gone` }, /is not in use/u],
    [
      { papersLayout: other.templateId },
      /a layout for other records than the first column/u,
      authoredWith([...types, layout(), other]),
    ],
  ] as const)
    assert.throws(() => report(more, source ?? saved), why);
  const least = report({ papersLeast: '500.00', papersCurrency: 'cad' });
  assert.deepEqual(
    (least.body as { engine: { papers: unknown } }).engine.papers,
    { layout: LAYOUT, least: { figure: 0, amount: '500.00', currency: 'CAD' } },
  );
});

test('it asks for its own reader, and a design without one does not', () => {
  const floor = (...more: unknown[]) =>
    parseCompiledApplication(
      historyRelease([...types, ...(more as Json[])]),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.ok(floor() < ROW_PAPER_SURFACE_READER);
  assert.ok(floor(layout()) >= ROW_PAPER_SURFACE_READER);
});
