/**
 * PAPERS-LINKED-1: the form and the drafter write one change, the compiler
 * admits only what the paper can show truthfully, the approver reads it in
 * words, and a paper without the new choice keeps its bytes.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { templateFieldIds } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  LINKED_PAPER_SURFACE_READER,
  paperPathsOf,
  workedFiguresOf,
  workedRefusal,
} from '../../packages/canonical-model/src/linked-paper.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  canReviseTemplateInForm,
  templatePatchFromForm,
} from '../../packages/customization/src/document-template-draft.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { exactSum } from '../../packages/postgres-provider/src/document-linked-sources.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { renderDocumentPdf } from '../../packages/postgres-provider/src/document-pdf.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  BILLED,
  LEFT,
  madeTotalsDesign,
  RAISED,
  WHOLE_AMOUNT,
} from '../helpers/made-totals-fixture.js';
import { designed } from '../helpers/many-makers-fixture.js';
import { normalized } from '../helpers/three-in-one-setup.js';
import {
  JOB,
  linkedPaperDesign,
  paperOffers,
  paperTargets,
  stageField,
} from '../helpers/linked-paper-design.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const apply = (authored: Record<string, unknown>, patch: unknown) => {
  const result = applyCustomizationPatches(
    authored,
    [parsed(patch)],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Record<string, unknown>;
};
const TYPE = { kind: 'changeSet', patches: JOB.type };
const authored = apply(base, TYPE);
const target = paperTargets(authored).find(
  ({ entityId }) => entityId === JOB.entity,
)!;
type Layout = ReturnType<typeof JOB.paper>['layout'];
const release = (layout?: Layout) => {
  const paper = JOB.paper(authored);
  return installableRelease([
    parsed(TYPE),
    parsed(layout ? { ...paper, layout } : paper),
  ]);
};
const refused = (change: (layout: Layout) => void, words: RegExp) => {
  const layout = structuredClone(JOB.paper(authored).layout);
  change(layout);
  assert.throws(() => release(layout), words);
};
const linkedOf = (layout: Layout) =>
  layout.find((block) => block.kind === 'linkedTable')!;

test('the records that link here and the worked-out figures are offered', () => {
  const linked = target.linked!.find(
    ({ relationId }) => relationId === JOB.link,
  )!;
  assert.equal(linked.label, 'Section (Job)');
  assert.ok(linked.lines.some(({ relationId }) => relationId === JOB.lines));
  assert.deepEqual(
    target.queries[0]!.worked!.map(({ label }) => label).sort(),
    ['Agreed total', 'Sum of parts'],
  );
});

test('the form and the drafter write the same paper, and the form opens it again', () => {
  const drafted = JOB.paper(authored);
  const header = drafted.headerQueryId;
  const own = `${JOB.partList}/${JOB.link}`;
  const line = `${own}/${JOB.lineList}/${JOB.lines}`;
  const formed = templatePatchFromForm(
    {
      label: 'Job paper',
      documentKind: 'quote',
      identity: `${header}/${JOB.field('name')}`,
      heading: 'Job paper',
      field_0: `${header}/${JOB.field('name')}`,
      linkedLabel: 'Section',
      linked_0: `${own}/${JOB.partField('name')}`,
      linked_1: `${own}/${JOB.partField('note')}`,
      linked_2: `${own}/${JOB.partField('price')}`,
      linkedOrder: `${own}/${JOB.partField('position')}`,
      linkedOrderDirection: 'ascending',
      linkedSum: `${own}/${JOB.partField('price')}`,
      linkedLine_0: `${line}/${JOB.lineField('what')}`,
      linkedLine_1: `${line}/${JOB.lineField('quantity')}`,
      under_0: `${header}/${JOB.field('discount')}`,
      under_1: `${header}/${JOB.agreed}`,
      locale: 'en-CA',
      timeZone: 'UTC',
      currency: 'CAD',
      dateStyle: 'medium',
      pageSize: 'LETTER',
      numberGrouping: 'on',
      pageNumbers: 'on',
    },
    target,
  );
  assert.deepEqual(formed.layout, drafted.layout);
  assert.deepEqual(
    drafted.layout.map(({ kind }) => kind),
    ['heading', 'field', 'linkedTable', 'field', 'worked'],
  );
  // The lines come in the order of their number when nobody chose another.
  assert.deepEqual(linkedOf(drafted.layout), {
    kind: 'linkedTable',
    label: 'Section',
    queryId: JOB.partList,
    relationId: JOB.link,
    columns: [
      { fieldId: JOB.partField('name'), label: 'Name' },
      { fieldId: JOB.partField('note'), label: 'Note' },
      { fieldId: JOB.partField('price'), label: 'Price' },
    ],
    order: { fieldId: JOB.partField('position'), direction: 'ascending' },
    sum: { fieldId: JOB.partField('price'), label: 'Total' },
    lines: {
      queryId: JOB.lineList,
      relationId: JOB.lines,
      columns: [
        { fieldId: JOB.lineField('what'), label: 'What' },
        { fieldId: JOB.lineField('quantity'), label: 'Quantity' },
      ],
      order: {
        fieldId: JOB.lineField('line_number'),
        direction: 'ascending',
      },
    },
  });
  // Saved, it opens again and keeps everything but what is changed.
  const saved = paperTargets(apply(authored, drafted)).find(
    ({ entityId }) => entityId === JOB.entity,
  )!;
  const [revision] = saved.templates;
  assert.ok(canReviseTemplateInForm(revision!, saved));
  const again = JOB.paper(apply(authored, drafted), {
    template: drafted.templateId,
    heading: 'Offer',
  });
  assert.deepEqual(again.layout.slice(1), drafted.layout.slice(1));
});

test('a link to the customer names every printed column and figure', () => {
  assert.deepEqual(
    templateFieldIds(JOB.paper(authored) as never),
    [
      JOB.field('name'),
      JOB.field('discount'),
      JOB.agreed,
      JOB.partField('name'),
      JOB.partField('note'),
      JOB.partField('price'),
      JOB.lineField('what'),
      JOB.lineField('quantity'),
    ].sort(),
  );
});

test('the release asks for a reader that knows the blocks, and only then', () => {
  const floor = (compiled: ReturnType<typeof installableRelease>) =>
    parseCompiledApplication(
      compiled,
    ).application.compiled.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.ok(floor(release()) >= LINKED_PAPER_SURFACE_READER);
  const plain = JOB.paper(authored).layout.filter(
    ({ kind }) => kind !== 'linkedTable' && kind !== 'worked',
  );
  assert.ok(floor(release(plain)) < LINKED_PAPER_SURFACE_READER);
});

test('what a paper cannot show truthfully is refused in words', () => {
  refused((layout) => {
    linkedOf(layout).relationId = JOB.lines;
  }, /a list of records with a link to this record/u);
  refused((layout) => {
    linkedOf(layout).lines!.relationId = JOB.link;
  }, /a list of records with a link to this record/u);
  refused((layout) => {
    linkedOf(layout).sum = { fieldId: JOB.partField('name'), label: 'Total' };
  }, /one of its own columns that holds numbers/u);
  refused((layout) => {
    const table = linkedOf(layout);
    table.columns = table.columns.slice(0, 2);
  }, /one of its own columns that holds numbers/u);
  refused((layout) => {
    const figure = layout.find((block) => block.kind === 'worked')!;
    figure.fieldId = JOB.partField('price');
  }, /a total or a worked-out field that the record already shows/u);
});

test('BATCH-273: a total of what a button made is refused in words, also inside a worked-out total', () => {
  const design = designed(madeTotalsDesign());
  const v6 = catalogDefinition(design as never) as never as Parameters<
    typeof workedRefusal
  >[0];
  const get = v6.queries.find(
    ({ queryType, sourceEntity }) =>
      queryType === 'get' && sourceEntity.targetId === DOCGEN_BILL.order,
  )!;
  const figures = workedFiguresOf(v6, get);
  assert.ok(typeof figures !== 'string', String(figures));
  const why = (fieldId: string) =>
    workedRefusal(v6, get, figures, fieldId, null);
  assert.equal(why(WHOLE_AMOUNT), null);
  // Left to bill is the whole amount less what was billed so far.
  for (const fieldId of [BILLED, LEFT, RAISED])
    assert.match(
      String(why(fieldId)),
      /^what a button made or billed cannot be printed yet/u,
      `a paper may print ${fieldId}, and every press then ends in “unavailable”`,
    );
  const offered = JSON.stringify(
    paperTargets(design).find(({ entityId }) => entityId === DOCGEN_BILL.order),
  );
  assert.ok(offered.includes(WHOLE_AMOUNT));
  for (const fieldId of [BILLED, LEFT, RAISED])
    assert.ok(!offered.includes(fieldId), `${fieldId} is offered for a paper`);
});

test('a figure that asks TODAY is refused on a paper, itself or through a figure it reads', () => {
  const shown = (label: string, expression: unknown) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: JOB.entity,
    value: { kind: 'derivedTotal', label, scale: 2, expression },
  });
  const total = { kind: 'value', label: 'Agreed total' };
  const design = [
    shown('Late total', {
      kind: 'conditional',
      when: {
        kind: 'compare',
        operator: 'lessThan',
        left: { kind: 'dateLiteral', value: '2026-01-01' },
        right: { kind: 'call', name: 'today', args: [] },
      },
      then: total,
      else: { kind: 'decimalLiteral', value: '0' },
      emptyIs: 'no',
    }),
    shown('Later total', {
      kind: 'greatest',
      left: { kind: 'value', label: 'Late total' },
      right: total,
    }),
  ].reduce(apply, authored);
  const v6 = catalogDefinition(design as never) as never as Parameters<
    typeof workedRefusal
  >[0];
  const get = v6.queries.find(
    ({ queryType, sourceEntity }) =>
      queryType === 'get' && sourceEntity.targetId === JOB.entity,
  )!;
  const figures = workedFiguresOf(v6, get);
  assert.ok(typeof figures !== 'string', String(figures));
  const fieldId = (label: string) =>
    (
      v6 as unknown as { derivedTotals: { label: string; fieldId: string }[] }
    ).derivedTotals.find((one) => one.label === label)!.fieldId;
  const why = (label: string) =>
    workedRefusal(v6, get, figures, fieldId(label), null);
  assert.equal(why('Agreed total'), null);
  for (const label of ['Late total', 'Later total'])
    assert.match(
      String(why(label)),
      /^a figure that asks TODAY cannot be printed/u,
      `a paper may print ${label}, which is another figure tomorrow`,
    );
});

test('an amount in another currency than the paper is refused in words, wherever it stands', () => {
  const usd = linkedPaperDesign({
    local: 'custom_job',
    label: 'Job',
    part: 'custom_section',
    partLabel: 'Section',
    line: 'Parts',
    money: 'USD',
  });
  const types = { kind: 'changeSet', patches: usd.type };
  const design = apply(base, types);
  const paper = usd.paper(design);
  const made = (change: (layout: Layout) => Layout, currency = 'CAD') =>
    installableRelease([
      parsed(types),
      parsed({
        ...paper,
        format: { ...paper.format, currency },
        layout: change(structuredClone(paper.layout)),
      }),
    ]);
  const only = (kind: string) => (layout: Layout) =>
    layout.filter((block) => block.kind === 'heading' || block.kind === kind);
  const words = /it is in USD and the paper is in CAD/u;
  // The table with its sum, then without it: the column alone.
  assert.throws(() => made(only('linkedTable')), words);
  assert.throws(
    () =>
      made((layout) => {
        const table = linkedOf(layout);
        delete table.sum;
        delete table.lines;
        return [layout[0]!, table];
      }),
    words,
  );
  // The derived total, the total it adds up, and the job's own discount.
  assert.throws(() => made(only('worked')), words);
  assert.throws(
    () =>
      made((layout) =>
        only('worked')(layout).map((block) =>
          block.kind === 'worked' ? { ...block, fieldId: usd.total } : block,
        ),
      ),
    words,
  );
  assert.throws(
    () =>
      made((layout) => {
        const table = linkedOf(layout);
        table.columns = [{ fieldId: usd.partField('name'), label: 'Name' }];
        delete table.sum;
        delete table.lines;
        return [
          layout[0]!,
          table,
          ...layout.filter(
            (block) =>
              block.kind === 'field' && block.fieldId === usd.field('discount'),
          ),
        ];
      }),
    words,
  );
  assert.ok(
    made((layout) => layout, 'USD'),
    'a paper in its own currency',
  );
});

test('the owner alone says which stages are left out, and the approver reads it', () => {
  const staged = (marked: boolean) => {
    const types = {
      kind: 'changeSet',
      patches: [...JOB.type, JOB.stages(marked)],
    };
    return { types, design: apply(base, types) };
  };
  const told = (marked: boolean, leaveOutStages?: string[]) => {
    const { design } = staged(marked);
    const change = {
      ...JOB.edit,
      linked: { ...JOB.edit.linked, ...(leaveOutStages && { leaveOutStages }) },
    };
    const paper = JOB.paper(design, change);
    const lines = JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: normalized(design),
        to: normalized(apply(design, paper)),
      } as never),
    );
    return { paper, lines };
  };
  const all = told(false);
  assert.equal(linkedOf(all.paper.layout).leaveOut, undefined);
  assert.match(all.lines, /in every stage, each with its stage beside it/u);
  assert.match(
    told(true).lines,
    /in every stage, cancelled ones too, each with its stage beside it/u,
  );
  const some = told(true, ['cancelled']);
  assert.deepEqual(linkedOf(some.paper.layout).leaveOut, [
    'northstar.app:state.custom_section_cancelled',
  ]);
  assert.match(some.lines, /without those in stage “Cancelled”/u);
  assert.doesNotMatch(some.lines, /in every stage/u);
  // Saved, the form opens it again with the same stage.
  const saved = apply(staged(true).design, some.paper);
  const [target] = paperTargets(saved).filter(
    ({ entityId }) => entityId === JOB.entity,
  );
  assert.ok(canReviseTemplateInForm(target!.templates[0]!, target!));
  assert.deepEqual(
    JOB.paper(saved, {
      template: some.paper.templateId,
      heading: 'Offer',
    }).layout.slice(1),
    some.paper.layout.slice(1),
  );
  assert.throws(() => told(true, ['Scrapped']), /has no stage "Scrapped"/u);
  assert.throws(
    () =>
      installableRelease([
        parsed(staged(true).types),
        parsed({
          ...some.paper,
          layout: some.paper.layout.map((block) =>
            block.kind === 'linkedTable'
              ? {
                  ...block,
                  leaveOut: ['planned', 'loaded', 'cancelled'].map(
                    (state) => `northstar.app:state.custom_section_${state}`,
                  ),
                }
              : block,
          ),
        }),
      ]),
    /every stage is left out/u,
  );
});

test('a sum is exact and an empty amount adds nothing', () => {
  assert.equal(exactSum(['2400.00', '1500.00', '700.00'], 2), '4600.00');
  assert.equal(exactSum(['0.1', '0.2', null, '-30'], 2), '-29.70');
  assert.equal(
    exactSum(['99999999999999999999.99', '0.01'], 2),
    '100000000000000000000.00',
  );
  assert.equal(exactSum([], 2), '0.00');
  assert.throws(() => exactSum(['1e3'], 2));
  assert.throws(() => exactSum([undefined], 2));
});

test('every set of records behind a figure is found, a total of totals too', () => {
  const inner = {
    fieldId: 'a.b:field.cost',
    lineEntityId: 'a.b:entity.line',
    relationId: 'a.b:relation.line_part',
    aggregandFieldId: 'a.b:field.line_cost',
    precision: 20,
    scale: 2,
    lineQueryId: 'a.b:query.line_list',
  };
  const outer = {
    ...inner,
    fieldId: 'a.b:field.total',
    relationId: 'a.b:relation.part_job',
    lineQueryId: 'a.b:query.part_list',
    aggregandTotal: inner,
  };
  const derived = {
    fieldId: 'a.b:field.grand',
    precision: 20,
    scale: 2,
    rounding: 'halfAwayFromZero' as const,
    expression: { kind: 'field', fieldId: outer.fieldId } as never,
  };
  assert.deepEqual(
    paperPathsOf(
      { rollups: [outer], derivedTotals: [derived] },
      derived.fieldId,
    ).map(({ queryId, path }) => ({ queryId, path })),
    [
      { queryId: 'a.b:query.part_list', path: ['a.b:relation.part_job'] },
      {
        queryId: 'a.b:query.line_list',
        path: ['a.b:relation.line_part', 'a.b:relation.part_job'],
      },
    ],
  );
});

test('rows under rows and a sum are drawn over pages; a plain table is as before', async () => {
  const input = {
    name: 'Company',
    identity: 'J-1',
    paper: 'LETTER' as const,
    ink: '#111111',
    accent: '#222222',
    logoDataUri: null,
    pageNumbers: true,
  };
  const rows = Array.from({ length: 30 }, (_, n) => [`Section ${n}`, '1.00']);
  const bytes = await renderDocumentPdf(
    {
      ...input,
      blocks: [
        {
          kind: 'table',
          title: 'Sections',
          columns: ['Name', 'Price'],
          rows,
          total: ['Total', '30.00'],
          under: {
            columns: ['What'],
            rows: rows.map((_, n) => [[`Part ${n}a`], [`Part ${n}b`]]),
          },
        },
      ],
    },
    AbortSignal.timeout(20_000),
  );
  const text = documentPdfText(bytes);
  const at = (words: string) => text.indexOf(words);
  assert.ok(at('Section 0') < at('Part 0a') && at('Part 0b') < at('Section 1'));
  assert.ok(at('Part 29b') > 0 && text.lastIndexOf('30.00') > at('Part 29b'));
  // One record with lines over two pages: the second page starts with the
  // lines' own heading, never with the headings of the record above them.
  const long = documentPdfText(
    await renderDocumentPdf(
      {
        ...input,
        blocks: [
          {
            kind: 'table',
            title: 'Sections',
            columns: ['Name', 'Price'],
            rows: [['Frame', '1.00']],
            under: {
              columns: ['What'],
              rows: [Array.from({ length: 60 }, (_, n) => [`Bolt ${n}`])],
            },
          },
        ],
      },
      AbortSignal.timeout(20_000),
    ),
  );
  // Tall headings of the lines go to the next page with their first line.
  const heading =
    'Quantity to be delivered on site before the agreed hour by the haulier';
  for (let above = 28; above < 36; above++) {
    // Each page ends with its number.
    const pages = documentPdfText(
      await renderDocumentPdf(
        {
          ...input,
          blocks: [
            {
              kind: 'table',
              title: 'Sections',
              columns: ['Name', 'Price'],
              rows: Array.from({ length: above }, (_, n) => [`S${n}`, '1.00']),
              under: {
                columns: Array.from({ length: 6 }, () => heading),
                rows: Array.from({ length: above }, (_, n) =>
                  n === above - 1 ? [Array.from({ length: 6 }, () => 'x')] : [],
                ),
              },
            },
          ],
        },
        AbortSignal.timeout(20_000),
      ),
    ).split(/\d+ \/ \d+/u);
    const at = pages.findIndex((page) => page.includes(`S${above - 1}\n`));
    assert.ok(
      pages[at]!.includes('haulier') && pages[at]!.includes('x\n'),
      `${above} rows above: the last row, its headings and its line`,
    );
  }
  assert.equal(long.split('What').length - 1, 2, long);
  assert.equal(long.split('Price').length - 1, 1, long);
  // Digest of the same plain paper drawn by b07ff7aaa, before this packet.
  const before = await renderDocumentPdf(
    {
      ...input,
      blocks: [
        { kind: 'heading', text: 'Quote' },
        { kind: 'text', text: 'Name: Gate' },
        {
          kind: 'table',
          title: 'Lines',
          columns: ['Name', 'Price'],
          rows: rows.concat(rows),
        },
      ],
    },
    AbortSignal.timeout(20_000),
  );
  assert.equal(
    createHash('sha256').update(before).digest('hex'),
    'dfdd1237b4d192b3d921fe0ec6cc8aebb345b5f4a90451f8937f4b5651f69c0e',
  );
});

test('the approver reads which role a printed figure keeps out of the paper, whichever comes first', () => {
  const plain = normalized(authored) as Record<string, unknown>;
  const printed = normalized(apply(authored, JOB.paper(authored))) as Record<
    string,
    unknown
  >;
  const own = (definition: Record<string, unknown>, part = JOB.partEntity) => ({
    ...definition,
    staffRoles: [
      { roleKey: 'fitter', label: 'Fitter', applicationPermissions: [] },
    ],
    roleReads: [
      {
        schemaVersion: 'v6',
        roleKey: 'fitter',
        entityId: part,
        ownRelationId: 'northstar.app:relation.custom_section_fitter',
      },
    ],
  });
  const told = (from: unknown, to: unknown) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from,
        to,
      } as never),
    ).includes(
      '“Fitter” sees only its own records of Section, so “Agreed total” is not shown to it, and “Job paper”, made by somebody else, does not open for it.'.replaceAll(
        '"',
        '\\"',
      ),
    );
  // The paper comes after the restriction, then the restriction after it.
  assert.ok(told(own(plain), own(printed)));
  assert.ok(told(printed, own(printed)));
  // Nothing new, nothing kept from a role, or records of another type.
  assert.ok(!told(own(printed), own(printed)));
  assert.ok(!told(plain, printed));
  assert.ok(!told(plain, own(printed, JOB.entity)));
});

test('a customer link names the stage that a paper prints beside a record', () => {
  const types = {
    kind: 'changeSet',
    patches: [...JOB.type, JOB.stages(false)],
  };
  const design = apply(base, types);
  const stage = stageField('custom_section');
  const link = (leaveOutStages: string[], change = (ids: string[]) => ids) => {
    const paper = JOB.paper(design, {
      ...JOB.edit,
      linked: { ...JOB.edit.linked, leaveOutStages },
    });
    const drawn = apply(design, paper);
    const drafted = draftCustomerLink(
      paperOffers(drawn).customerLinkTargets ?? [],
      {
        kind: 'declareCustomerLink',
        revisionId: paper.revisionId,
        label: 'Show the job',
        contactRelationId: JOB.customer,
        maximumLifetimeHours: 2,
      },
    );
    const { purpose } = drafted as unknown as {
      purpose: { disclosedFieldIds: string[] };
    };
    purpose.disclosedFieldIds = change(purpose.disclosedFieldIds);
    return {
      ids: purpose.disclosedFieldIds,
      release: () =>
        installableRelease([parsed(types), parsed(paper), parsed(drafted)]),
      told: () =>
        JSON.stringify(
          renderReleaseDiff({
            diff: { changes: [] },
            storage: [],
            from: normalized(drawn),
            to: normalized(apply(drawn, drafted)),
          } as never),
        ),
    };
  };
  const all = link([]);
  assert.ok(all.ids.includes(stage), 'the drafted link names the stage');
  assert.ok(all.release());
  assert.match(all.told(), /Stage of Section/u);
  assert.throws(
    () => link([], (ids) => ids.filter((id) => id !== stage)).release(),
    /prints the stage beside each record/u,
  );
  // With a stage left out none is printed, and none is asked for.
  const some = link(['Cancelled']);
  assert.ok(!some.ids.includes(stage));
  assert.ok(some.release());
  assert.doesNotMatch(some.told(), /Stage of/u);
});

test('columns that hold more values than a paper compares are refused in words', () => {
  const made = (count: number) => {
    const moments = Array.from({ length: count }, (_, n) => ({
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: JOB.partEntity },
      fieldId: JOB.partField(`moment_${n}`),
      label: `Moment ${n}`,
      required: false,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    }));
    const types = { kind: 'changeSet', patches: [...JOB.type, ...moments] };
    const paper = structuredClone(JOB.paper(apply(base, types)));
    const table = linkedOf(paper.layout);
    table.columns = moments.map(({ fieldId, label }) => ({ fieldId, label }));
    delete table.sum;
    return installableRelease([parsed(types), parsed(paper)]);
  };
  assert.ok(made(5));
  assert.throws(
    () => made(6),
    /“Section”: its columns hold 54 stored values of each record and a paper compares at most 50/u,
  );
});
