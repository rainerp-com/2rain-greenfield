/**
 * PAPERS-GAPS-1: an empty field on a paper, an address on its lines, and lines
 * sorted by a field. The record types are made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { addressPaperText } from '../../packages/canonical-model/src/address.js';
import type { DocumentTemplateRevision } from '../../packages/canonical-model/src/document-template-schema.js';
import { offeredChoicesOf } from '../../packages/canonical-model/src/form-words.js';
import {
  canReviseTemplateInForm,
  draftDocumentTemplate,
  type DocumentTemplateTarget,
} from '../../packages/customization/src/index.js';
import { materializeDocumentTemplate } from '../../packages/postgres-provider/src/document-template-sources.js';
import { valueWords } from '../../packages/runtime/src/value-words.js';

const N = 'northstar.app:';
const entityId = `${N}entity.custom_eel_traps`;
const header = `${N}query.custom_eel_traps_get`;
const lines = `${N}query.custom_eel_traps_lines_list`;
const parent = `${N}relation.custom_eel_traps_lines_parent`;
const at = (name: string) => `${N}field.custom_${name}`;
const number = at('number');
const note = at('note');
const bait = at('bait');
const depth = at('depth');
const grade = at('grade');
const choice = (fieldId: string, label: string, kind = 'textFieldType') => ({
  fieldId,
  label,
  kind,
});
const target: DocumentTemplateTarget = {
  entityId,
  label: 'Eel traps',
  queries: [
    {
      queryId: header,
      fields: [choice(number, 'Number'), choice(note, 'Note')],
    },
  ],
  tables: [
    {
      queryId: lines,
      relationId: parent,
      label: 'Baits',
      fields: [
        choice(bait, 'Bait'),
        choice(depth, 'Depth', 'exactDecimalFieldType'),
        choice(grade, 'Grade', 'enumFieldType'),
      ],
    },
  ],
  templates: [],
};

test('an address prints on lines, in the order of its country', () => {
  const said = (address: Record<string, unknown>) =>
    addressPaperText(
      { schemaVersion: 'northstar.address-value/v1', ...address },
      'en-CA',
    );
  assert.equal(
    said({ text: '9 Quay Street, Westport' }),
    '9 Quay Street\nWestport',
  );
  const parts = {
    text: 'typed',
    lines: ['9 Quay Street'],
    city: 'Westport',
    region: 'OR',
    postalCode: '97000',
  };
  assert.equal(
    said({ ...parts, country: 'US' }),
    '9 Quay Street\nWestport, OR 97000\nUnited States',
  );
  assert.equal(
    said({ ...parts, country: 'DE' }),
    '9 Quay Street\n97000 Westport\nOR\nGermany',
  );
  assert.equal(
    said({ ...parts, country: 'GB' }),
    '9 Quay Street\nWestport\nOR\n97000\nUnited Kingdom',
  );
  // A town without its street in parts: the typed text holds the street.
  assert.equal(
    said({ text: '9 Quay Street\nWestport', city: 'Westport' }),
    '9 Quay Street\nWestport',
  );
});

const create = (edit: Record<string, unknown>) =>
  draftDocumentTemplate([target], {
    kind: 'addDocumentTemplateRevision',
    entity: entityId,
    templateEdit: edit,
  }) as unknown as DocumentTemplateRevision;

test('the assistant sets it up, a later change keeps it, and takes it off', () => {
  const first = create({
    label: 'Bait list',
    documentKind: 'workOrder',
    identityField: number,
    fields: [note],
    whenEmpty: [{ field: note, do: 'leaveOut' }],
    table: {
      relation: parent,
      columns: [bait, depth],
      needed: [bait],
      sortBy: { field: grade, direction: 'descending' },
    },
  });
  const shape = (revision: DocumentTemplateRevision) => {
    const field = revision.layout.find((block) => block.kind === 'field')!;
    const table = revision.layout.find((block) => block.kind === 'table')!;
    return {
      empty: field.empty,
      needed: table.columns.map((column) => column.empty),
      order: table.order && [table.order.fieldId, table.order.direction],
    };
  };
  const chosen = {
    empty: 'leaveOut',
    needed: ['stop', undefined],
    order: [grade, 'descending'],
  };
  assert.deepEqual(shape(first), chosen);
  const listed = { ...target, templates: [first] };
  // The form of Customize offers it again.
  assert.equal(canReviseTemplateInForm(first, listed), true);
  const revise = (edit: Record<string, unknown>) =>
    draftDocumentTemplate([listed], {
      kind: 'addDocumentTemplateRevision',
      entity: entityId,
      templateEdit: { template: first.templateId, ...edit },
    }) as unknown as DocumentTemplateRevision;
  assert.deepEqual(shape(revise({ heading: 'Another' })), chosen);
  assert.deepEqual(
    shape(
      revise({
        whenEmpty: [{ field: note, do: 'blank' }],
        table: {
          relation: parent,
          columns: [bait, depth],
          needed: [],
          sortBy: null,
        },
      }),
    ),
    { empty: undefined, needed: [undefined, undefined], order: undefined },
  );
  assert.throws(
    () => revise({ whenEmpty: [{ field: number, do: 'stop' }] }),
    /only for a header field that is shown/u,
  );
  assert.throws(
    () =>
      revise({
        table: { relation: parent, columns: [bait], needed: [depth] },
      }),
    /Only a shown column can be needed/u,
  );
});

type Values = Record<string, unknown>;
const kinds: Record<string, string> = {
  [number]: 'textFieldType',
  [note]: 'textFieldType',
  [bait]: 'textFieldType',
  [depth]: 'exactDecimalFieldType',
  [grade]: 'enumFieldType',
};
/** The paper of one record and its lines, with no database. */
const print = async (
  revision: DocumentTemplateRevision,
  record: Values,
  rows: readonly Values[],
  required: readonly string[] = [],
) => {
  const made = await materializeDocumentTemplate(
    revision,
    false,
    (queryId, relation, fieldIds) =>
      Promise.resolve({
        rows: (relation ? rows : [record]).map((values) => ({
          values: values as never,
        })),
        fields: new Map(
          fieldIds.map((fieldId) => [
            fieldId,
            {
              fieldId,
              classification: 'internal' as const,
              fieldKind: kinds[fieldId]!,
              ...(!required.includes(fieldId) && {
                mayBeEmpty: true as const,
              }),
            },
          ]),
        ),
      }),
    undefined,
    undefined,
    undefined,
    (fieldId) => ({
      kind: kinds[fieldId]!,
      options: [{ optionId: 'rough' }, { optionId: 'fine' }],
    }),
  );
  return made.input.blocks;
};
const sheet = (
  order?: { fieldId: string; direction: 'ascending' | 'descending' },
  empty?: 'leaveOut' | 'stop',
): DocumentTemplateRevision => ({
  ...create({
    label: 'Bait list',
    documentKind: 'workOrder',
    identityField: number,
    fields: [note],
    table: { relation: parent, columns: [bait] },
  }),
  layout: [
    { kind: 'field', fieldId: note, label: 'Note', ...(empty && { empty }) },
    {
      kind: 'table',
      label: 'Baits',
      queryId: lines,
      parentRelationId: parent,
      currencyFieldId: null,
      columns: [{ fieldId: bait, label: 'Bait' }],
      ...(order && { order: { ...order, label: 'By' } }),
    },
  ],
});
const record = { [number]: 'ET-1', [note]: null };
const rows = [
  { [bait]: 'worm 10', [depth]: '9.50', [grade]: 'fine' },
  { [bait]: 'worm 2', [depth]: null, [grade]: null },
  { [bait]: 'roe', [depth]: '10.00', [grade]: 'rough' },
];

test('lines sort by any field: words, numbers, choices; empty last', async () => {
  const sorted = async (
    fieldId: string,
    direction: 'ascending' | 'descending' = 'ascending',
  ) => {
    const table = (
      await print(sheet({ fieldId, direction }), record, rows)
    ).find((block) => block.kind === 'table')!;
    return table.rows.map(([name]) => name);
  };
  assert.deepEqual(await sorted(bait), ['roe', 'worm 2', 'worm 10']);
  assert.deepEqual(await sorted(depth), ['worm 10', 'roe', 'worm 2']);
  assert.deepEqual(await sorted(depth, 'descending'), [
    'roe',
    'worm 10',
    'worm 2',
  ]);
  // Choices in the order the company lists them, not by their words.
  assert.deepEqual(await sorted(grade), ['roe', 'worm 10', 'worm 2']);
});

test('lines are not sorted by what the maker may not see', async () => {
  // A field the maker may not see is absent from the row, not empty.
  await assert.rejects(
    print(
      sheet({ fieldId: depth, direction: 'ascending' }),
      record,
      rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([id]) => id !== depth)),
      ),
    ),
    /sorted by .By., which you may not see/u,
  );
});

test('an empty field: nothing, no line, or no paper', async () => {
  const [plain] = await print(sheet(), record, rows);
  assert.deepEqual(plain, { kind: 'text', text: 'Note: ' });
  const left = await print(sheet(undefined, 'leaveOut'), record, rows);
  assert.equal(left[0]!.kind, 'table');
  await assert.rejects(
    print(sheet(undefined, 'stop'), record, rows),
    /.Note. is needed on this paper and is empty/u,
  );
  // What the record type itself requires still stops the paper.
  await assert.rejects(
    print(sheet(), record, rows, [note]),
    /A required template value or source record is unavailable/u,
  );
});

test('a choice offered by another block must agree across the forms of a design', () => {
  const worm = { value: 'w', label: 'Worm' };
  const fish = { value: 'f', label: 'Fish' };
  const field = (...options: (typeof worm)[]) => ({
    fieldId: bait,
    presentation: { kind: 'choice', options },
  });
  const form = { documentEditor: { headerFields: [field(worm, fish)] } };
  const line = (...options: (typeof worm)[]) => ({
    documentEditor: { lineFields: [field(...options)] },
  });
  const agreed = [
    { id: 'f', label: 'Fish' },
    { id: 'w', label: 'Worm' },
  ];
  // The value, including its case, orders choices the same way on every server.
  assert.deepEqual(
    offeredChoicesOf([line(fish, { ...worm, value: 'W' })], bait),
    [
      { id: 'W', label: 'Worm' },
      { id: 'f', label: 'Fish' },
    ],
  );
  assert.deepEqual(offeredChoicesOf([], bait), []);
  assert.deepEqual(offeredChoicesOf([form], grade), []);
  assert.deepEqual(offeredChoicesOf([line()], bait), []);
  assert.deepEqual(offeredChoicesOf([line(worm, worm)], bait), []);
  assert.deepEqual(
    offeredChoicesOf([line(worm, { ...fish, label: 'Worm' })], bait),
    [],
  );
  assert.deepEqual(offeredChoicesOf([form, line(fish, worm)], bait), agreed);
  assert.deepEqual(offeredChoicesOf([line(fish, worm), form], bait), agreed);
  for (const other of [
    line(),
    line(fish),
    line(fish, { ...worm, label: 'Cricket' }),
  ]) {
    assert.deepEqual(
      offeredChoicesOf([form, other], bait),
      [],
      'BATCH-309 an offer depended on the first form',
    );
    assert.deepEqual(offeredChoicesOf([other, form], bait), []);
    assert.deepEqual(
      offeredChoicesOf([{ ...other, lifecycle: 'retired' }, form], bait),
      agreed,
    );
  }
});

test('a value says what the page calls it, never the ID it is kept by', () => {
  const stage = `${N}derived_state_field.machine.custom_eel_traps`;
  const stored = `${N}option.custom_grade_rough`;
  const view = {
    projections: {
      surface: {
        payload: {
          surfaces: [
            {
              fields: [
                {
                  fieldId: grade,
                  kind: 'enumFieldType',
                  // Renamed by the company: the ID keeps its first name.
                  options: [{ optionId: stored, label: 'Coarse' }],
                },
                { fieldId: stage, kind: 'enumFieldType', options: [] },
                { fieldId: note, kind: 'booleanFieldType' },
                { fieldId: number, kind: 'textFieldType' },
              ],
              documentEditor: {
                headerFields: [
                  {
                    fieldId: bait,
                    presentation: {
                      kind: 'choice',
                      options: [
                        { value: 'w', label: 'Worm' },
                        { value: 'CAD', label: 'CAD · Canadian dollar' },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    },
  } as unknown as Parameters<typeof valueWords>[0];
  const said = (fieldId: string, value: unknown) =>
    valueWords(view, fieldId, value);
  assert.equal(said(grade, stored), 'Coarse');
  // The design no longer has it.
  assert.equal(said(grade, `${N}option.custom_grade_gone`), 'Unknown choice');
  assert.equal(said(stage, `${N}state.custom_gone`), 'Unknown status');
  assert.equal(said(note, true), 'Yes');
  assert.equal(said(note, false), 'No');
  assert.equal(said(bait, 'w'), 'Worm');
  // A code its own words begin with stays short, and a text stays its own.
  assert.equal(said(bait, 'CAD'), undefined);
  assert.equal(said(number, 'ET-1'), undefined);
  assert.equal(said(grade, null), undefined);
  // A field that no page shows is asked of the design.
  assert.equal(
    valueWords(view, depth, 'fine', () => ({
      kind: 'enumFieldType',
      options: [{ optionId: 'fine', label: 'Smooth' }],
    })),
    'Smooth',
  );
});
