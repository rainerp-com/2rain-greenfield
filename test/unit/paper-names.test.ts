/**
 * PAPER-NAMES-1: a printed field, or a column, of a linked record: what the
 * form and the drafter offer, that both write the same paper, that the form
 * opens it again, and what the form, an import and the compiler refuse alike.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  LINKED_NAME_SURFACE_READER,
  linkedLabelOf,
  placeToken,
  recordNumberFieldIds,
} from '../../packages/canonical-model/src/linked-names.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { documentTemplatePromptLines } from '../../packages/customization/src/ai-draft.js';
import {
  canReviseTemplateInForm,
  templatePatchFromForm,
} from '../../packages/customization/src/document-template-draft.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { renderDocumentPdf } from '../../packages/postgres-provider/src/document-pdf.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  JOB_TYPES,
  paper,
  paperTargets,
  PART_NUMBER,
  query,
  relation,
  SLIP_EDIT,
  SLIP_TYPES,
  via,
} from '../helpers/paper-names-design.js';
import { normalized } from '../helpers/three-in-one-setup.js';

const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const apply = (authored: Record<string, unknown>, ...patches: unknown[]) => {
  const result = applyCustomizationPatches(
    authored,
    patches.map(parsed),
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Record<string, unknown>;
};
const TYPES = [
  { kind: 'changeSet', patches: SLIP_TYPES },
  { kind: 'changeSet', patches: JOB_TYPES },
];
const authored = apply(
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>,
  ...TYPES,
);
const target = (of: unknown = authored, local = 'slip') =>
  paperTargets(of).find(({ entityId }) => entityId === entity(local))!;
type Paper = ReturnType<typeof paper>;
const release = (...papers: readonly unknown[]) =>
  installableRelease([...TYPES.map(parsed), ...papers.map(parsed)]);
const FORMAT = {
  locale: 'en-CA',
  timeZone: 'UTC',
  currency: 'CAD',
  dateStyle: 'medium',
  pageSize: 'LETTER',
  numberGrouping: 'on',
  pageNumbers: 'on',
};

test('the fields of linked records are offered in the words of the lists, one and two links away', () => {
  const slip = target();
  const [header] = slip.queries;
  const labels = header!.names!.map(({ label }) => label);
  for (const label of [
    'Client · Name',
    'Client · Address',
    'Request · Name',
    'Request · Client · Name',
  ])
    assert.ok(labels.includes(label), `${label} in ${labels.join(', ')}`);
  const lines = slip.tables.find(
    ({ relationId }) => relationId === relation('slip_lines_parent'),
  )!;
  assert.ok(lines.names!.some(({ label }) => label === 'Part · SKU'));
  assert.ok(
    lines.names!.some(({ label }) => label === 'Asked line · Part · SKU'),
  );
  // No amount of a linked record is offered: a pay, a credit, a cost, a price.
  const all = [...header!.names!, ...lines.names!];
  assert.deepEqual(
    all.filter(
      ({ label, kind }) =>
        /hourly pay|· credit$|cost|price/iu.test(label) ||
        /Decimal|money|quantity/u.test(kind),
    ),
    [],
  );
});

test('no choice of any type prints another record’s number, and an import of one is refused', () => {
  const numbers = recordNumberFieldIds(catalogDefinition(authored) as never);
  const stored = [
    'shipment_line_item_id',
    'sales_order_line_item_id',
    'sales_order_customer_party_id',
    'customer_invoice_customer_party_id',
    'party_default_salesperson_party_id',
    'item_preferred_supplier_id',
  ];
  for (const one of stored)
    assert.ok(numbers.has(`northstar.app:field.${one}`), one);
  for (const type of paperTargets(authored))
    for (const source of [
      ...type.queries,
      ...type.tables,
      ...(type.linked ?? []),
      ...(type.linked ?? []).flatMap(({ lines }) => lines),
    ])
      for (const { label, fieldId } of [
        ...source.fields,
        ...(source.names ?? []),
      ])
        assert.ok(
          !numbers.has(fieldId.split('>').at(-1)!),
          `${type.label}: ${label}`,
        );
  const copy = structuredClone(paper(authored, 'slip'));
  const table = copy.layout.find((block) => block.kind === 'table')!;
  table.columns.at(-1)!.fieldId =
    'northstar.app:field.item_preferred_location_id';
  assert.throws(
    () => release(copy),
    /it holds the number of another record, not its name/u,
  );
});

test('the form and the drafter write the same paper, and the form opens it again', () => {
  const drafted = paper(authored, 'slip');
  const header = query('slip_get');
  const line = `${query('slip_lines_list')}/${relation('slip_lines_parent')}`;
  const formed = templatePatchFromForm(
    {
      label: 'Packing slip',
      documentKind: 'workOrder',
      identity: `${header}/${field('slip_name')}`,
      heading: 'Packing slip',
      ...Object.fromEntries(
        SLIP_EDIT.fields.map((one, index) => [
          `field_${String(index)}`,
          `${header}/${one}`,
        ]),
      ),
      tableLabel: 'In the box',
      ...Object.fromEntries(
        SLIP_EDIT.table.columns.map((one, index) => [
          `column_${String(index)}`,
          `${line}/${one}`,
        ]),
      ),
      ...FORMAT,
    },
    target(),
  );
  assert.deepEqual(formed.layout, drafted.layout);
  assert.deepEqual(drafted.layout[2], {
    kind: 'field',
    fieldId: field('client_name'),
    label: 'Client · Name',
    via: [
      { relationId: relation('slip_client'), queryId: query('client_list') },
    ],
  });
  const saved = target(apply(authored, drafted));
  assert.ok(canReviseTemplateInForm(saved.templates[0]!, saved));
  const again = paper(apply(authored, drafted), 'slip', {
    template: drafted.templateId,
    heading: 'Delivery',
  });
  assert.deepEqual(again.layout.slice(1), drafted.layout.slice(1));
});

test('the release asks for a reader that knows such a field, and only then', () => {
  const minimum = (compiled: ReturnType<typeof release>) =>
    parseCompiledApplication(
      compiled,
    ).application.compiled.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.ok(
    minimum(release(paper(authored, 'slip'))) >= LINKED_NAME_SURFACE_READER,
  );
  const plain = paper(authored, 'slip', {
    ...SLIP_EDIT,
    fields: [field('slip_name')],
    table: null,
  });
  assert.ok(minimum(release(plain)) < LINKED_NAME_SURFACE_READER);
});

test('an import is refused what the form does not offer', () => {
  const drafted = paper(authored, 'slip');
  const refused = (change: (paper: Paper) => void, words: RegExp) => {
    const copy = structuredClone(drafted);
    change(copy);
    assert.throws(() => release(copy), words);
  };
  const first = (one: Paper) =>
    one.layout.find(
      (block) => block.kind === 'field' && block.via?.length === 1,
    ) as { fieldId: string; via: { relationId: string; queryId: string }[] };
  for (const amount of ['client_hourly_pay', 'client_credit'])
    refused((one) => {
      first(one).fieldId = field(amount);
    }, /“Client · Name”: an amount of a linked record is not printed/u);
  // Another record's link, a list of other records, a field of the first one.
  refused((one) => {
    first(one).via[0]!.relationId = relation('request_client');
  }, /choose a link of this record/u);
  refused((one) => {
    first(one).via[0]!.queryId = query('site_list');
  }, /choose a link of this record/u);
  refused((one) => {
    first(one).fieldId = field('slip_name');
  }, /choose a field that the list of the linked records shows/u);
  // A cost of the item, two links away.
  refused((one) => {
    const table = one.layout.find((block) => block.kind === 'table')!;
    table.columns.at(-1)!.fieldId =
      'northstar.app:field.item_standard_cost_cad';
  }, /an amount of a linked record is not printed/u);
  refused((one) => {
    const table = one.layout.find((block) => block.kind === 'table')!;
    table.columns = table.columns.filter((column) => column.via);
  }, /show at least one column of its own/u);
  refused((one) => {
    const table = one.layout.find((block) => block.kind === 'table')!;
    table.columns.push(structuredClone(table.columns.at(-1)!));
  }, /show each column of a table once/u);
  // "Stock by item" tells a role of one company the whole item.
  refused((one) => {
    const table = one.layout.find((block) => block.kind === 'table')!;
    table.columns[1]!.via![0]!.queryId = 'northstar.app:query.item_stock_list';
  }, /choose a link of this record/u);
  // Three links are no shape of the language.
  const three = structuredClone(drafted);
  first(three).via.push(first(three).via[0]!, first(three).via[0]!);
  assert.notEqual(parseCustomizationPatch(three).status, 'parsed');
  // The drafter says the same to a place that is not listed.
  assert.throws(
    () =>
      paper(authored, 'slip', {
        ...SLIP_EDIT,
        fields: [via(relation('slip_client'), field('client_credit'))],
      }),
    /Choose a field from the selected source/u,
  );
});

test('what a role does not see, a field or the records of others, is on no paper: the two are refused together', () => {
  const hides = (restriction: object) => [
    {
      kind: 'saveStaffRole',
      role: {
        roleKey: 'rep',
        label: 'Rep',
        applicationPermissions: ['northstar.app:permission.custom_client_read'],
      },
    },
    {
      kind: 'declareRoleReads',
      roleKey: 'rep',
      entity: entity('client'),
      hiddenFields: [],
      ...restriction,
    },
  ];
  const address = hides({ hiddenFields: [field('client_address')] });
  const others = hides({ ownBy: relation('client_rep') });
  assert.throws(
    () => release(paper(authored, 'slip'), ...address),
    /a printed paper \(“Packing slip”\) would still show it/u,
  );
  assert.throws(() => release(...address, paper(authored, 'slip')), /Address/u);
  for (const both of [
    [paper(authored, 'slip'), ...others],
    [...others, paper(authored, 'slip')],
  ])
    assert.throws(() => release(...both), /own records of Client/u);
});

test('no record all companies share leads on to a record of one of them', () => {
  // So a paper of one company never meets a client of another on its way.
  assert.throws(
    () =>
      release(
        {
          kind: 'addRecordType',
          label: 'Depot',
          companyOwnership: 'tenantShared',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: entity('depot'),
          label: 'Run by',
          target: entity('client'),
          required: false,
        },
      ),
    /tenant-shared sources can only link to tenant-shared targets/u,
  );
});

test('the approver reads whose field it is, and what a paper keeps', () => {
  const drafted = paper(authored, 'slip');
  const words = renderReleaseDiff({
    diff: { changes: [] },
    storage: [],
    from: normalized(authored),
    to: normalized(apply(authored, drafted)),
  } as never);
  const told = JSON.stringify(words);
  for (const one of [
    `“Client · Name” (${field('client_name')} of Client, linked by ${relation('slip_client')}`,
    'then Client, linked by',
    'Reads fields of linked records with the rights of the person who makes the paper',
    'never reads those records again',
    'as they were when it was issued',
  ])
    assert.ok(told.includes(one), `${one} in:\n${told}`);
});

test('the assistant is told each link once', () => {
  const lines = documentTemplatePromptLines({
    documentTemplateTargets: paperTargets(authored),
  } as never);
  const told = lines.join('\n');
  assert.ok(
    told.includes(`${relation('slip_client')} → ${query('client_list')}`),
  );
  assert.equal(told.split(`${relation('slip_client')} → `).length, 2);
  assert.ok(told.includes('write link>field, or link>link>field'));
});

test('a long name stands on more lines of its own column', async () => {
  const long = 'Filter housing with double seal for the northern plant '
    .repeat(6)
    .trim();
  const pdf = await renderDocumentPdf(
    {
      name: 'Company',
      identity: null,
      paper: 'LETTER',
      ink: '#000000',
      accent: '#000000',
      logoDataUri: null,
      pageNumbers: true,
      blocks: [
        {
          kind: 'table',
          title: 'In the box',
          columns: ['Quantity', 'Part · Name', 'Part · SKU'],
          rows: [
            ['3', long, 'F-10'],
            ['1', 'Belt', 'B-2'],
          ],
        },
      ],
    },
    new AbortController().signal,
  );
  const text = documentPdfText(pdf).replace(/\s+/gu, ' ');
  assert.ok(text.includes(long), text);
  assert.ok(text.indexOf('Belt') > text.indexOf('northern plant'));
});

test('a field printed as its own and through a link is named both ways', () => {
  const via = [{ relationId: 'a:r.parent', queryId: 'a:q.list' }];
  const own = { kind: 'field' as const, fieldId: 'a:f.name', label: 'Name' };
  const layout = [own, { ...own, label: 'Parent · Name', via }];
  assert.equal(linkedLabelOf({ layout }, 'a:f.name'), 'Name, Parent · Name');
  assert.equal(linkedLabelOf({ layout: [own] }, 'a:f.name'), undefined);
});

test('one place is called by its links and its field', () => {
  assert.equal(
    placeToken({
      fieldId: PART_NUMBER,
      via: [{ relationId: 'a:r.b', queryId: 'a:q.b' }],
    }),
    `a:r.b>${PART_NUMBER}`,
  );
});
