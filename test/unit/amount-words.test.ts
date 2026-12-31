/**
 * PAY-FILE-1, point 3: an amount in words, for any amount field a paper of a
 * company prints. It is exact, and a language is one entry of one table.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AMOUNT_WORDS,
  AMOUNT_WORDS_LANGUAGES,
  AMOUNT_WORDS_SURFACE_READER,
  amountInWords,
  isWordable,
  printsAmountInWords,
} from '../../packages/canonical-model/src/amount-words.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import { DocumentTemplateRevisionSchema } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  canReviseTemplateInForm,
  draftDocumentTemplate,
  templatePatchFromForm,
  wordsChoices,
} from '../../packages/customization/src/document-template-draft.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  customizationTargets,
  type DocumentTemplateTarget,
} from '../../packages/customization/src/index.js';
import {
  formatField,
  materializeDocumentTemplate,
} from '../../packages/postgres-provider/src/document-template-sources.js';
import { bankControl, PAYMENT_TYPE } from '../helpers/bank-file-designs.js';
import { field } from '../helpers/bill-control-designs.js';
import { application } from '../helpers/bill-first-design.js';
import { booksAuthored } from '../helpers/monthly-books-designs.js';

const en = (exact: string, currency: string | null = 'CAD') =>
  amountInWords(exact, 'en', currency);

test('an amount is said exactly, to the last cent', () => {
  for (const [exact, words] of [
    ['1234.50', 'One thousand two hundred thirty-four and 50/100 CAD'],
    ['0', 'Zero and 00/100 CAD'],
    ['0.05', 'Zero and 05/100 CAD'],
    ['1', 'One and 00/100 CAD'],
    ['19.99', 'Nineteen and 99/100 CAD'],
    ['20', 'Twenty and 00/100 CAD'],
    ['100.1', 'One hundred and 10/100 CAD'],
    ['115', 'One hundred fifteen and 00/100 CAD'],
    ['1000000', 'One million and 00/100 CAD'],
    ['1002003.04', 'One million two thousand three and 04/100 CAD'],
    ['0012.50', 'Twelve and 50/100 CAD'],
    // More than cents is not rounded away.
    ['2.125', 'Two and 125/1000 CAD'],
    ['2.1200', 'Two and 12/100 CAD'],
    ['-7.5', 'Minus seven and 50/100 CAD'],
    ['-0.00', 'Zero and 00/100 CAD'],
    // A floating number would not keep the last cent of this one.
    [
      '999999999999999.99',
      'Nine hundred ninety-nine trillion nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine and 99/100 CAD',
    ],
  ] as const)
    assert.equal(en(exact), words, exact);
  assert.equal(en('5', null), 'Five and 00/100');
  for (const none of ['', '.', '-', '1,5', '1e3', '1000000000000000'])
    assert.equal(en(none), null, none);
});

test('every whole number up to 9,999 reads back as itself', () => {
  const value = new Map<string, number>();
  for (let n = 1; n < 1000; n += 1)
    value.set(en(String(n), null)!.toLowerCase().replace(' and 00/100', ''), n);
  assert.equal(value.size, 999);
  for (let n = 1000; n < 10_000; n += 1) {
    const [thousands, rest = ''] = en(String(n), null)!
      .toLowerCase()
      .replace(' and 00/100', '')
      .split(' thousand');
    assert.equal(
      value.get(thousands!)! * 1000 + (value.get(rest.trim()) ?? 0),
      n,
    );
  }
});

const query = 'x.app:query.reed_get';
const f = (local: string) => `x.app:field.reed_${local}`;
const target = {
  entityId: 'x.app:entity.reed',
  label: 'Reed',
  queries: [
    {
      queryId: query,
      fields: [
        { fieldId: f('number'), label: 'Number', kind: 'textFieldType' },
        { fieldId: f('owed'), label: 'Owed', kind: 'exactDecimalFieldType' },
        { fieldId: f('currency'), label: 'Currency', kind: 'textFieldType' },
      ],
    },
  ],
  tables: [],
  templates: [],
} as unknown as DocumentTemplateTarget;

test('the form offers each amount in words and no other field, and the assistant writes the same', () => {
  assert.deepEqual(
    wordsChoices(target.queries[0]).map(({ fieldId, label }) => [
      fieldId,
      label,
    ]),
    [[`${f('owed')}@en`, 'Owed, in words (English)']],
  );
  const made = templatePatchFromForm(
    {
      label: 'Cheque',
      documentKind: 'invoice',
      identity: `${query}/${f('number')}`,
      heading: 'Cheque',
      field_0: `${query}/${f('owed')}`,
      field_1: `${query}/${f('owed')}@en`,
      currencyField: `${query}/${f('currency')}`,
      locale: 'en-CA',
      timeZone: 'UTC',
      currency: 'CAD',
      dateStyle: 'medium',
      pageSize: 'LETTER',
    },
    target,
  );
  assert.deepEqual(made.layout.slice(1), [
    { kind: 'field', fieldId: f('owed'), label: 'Owed' },
    {
      kind: 'field',
      fieldId: f('owed'),
      label: 'Owed in words',
      words: 'en',
    },
  ]);
  const said = draftDocumentTemplate([target], {
    kind: 'addDocumentTemplateRevision',
    entity: target.entityId,
    templateEdit: {
      label: 'Cheque',
      documentKind: 'invoice',
      identityField: f('number'),
      heading: 'Cheque',
      fields: [f('owed'), `${f('owed')}@en`],
      currencyField: f('currency'),
    },
  });
  assert.deepEqual(said.layout, made.layout);
  const paper = Object.fromEntries(
    Object.entries(made).filter(
      ([key]) =>
        !['kind', 'retireCustomerLinks', 'previousRevisionId'].includes(key),
    ),
  ) as unknown as typeof made;
  const revision = { ...paper, schemaVersion: 'v6' as const };
  assert.ok(DocumentTemplateRevisionSchema.safeParse(revision).success);
  assert.ok(printsAmountInWords(revision as never));
  assert.ok(canReviseTemplateInForm(revision as never, target));
  // Changed again, it keeps its words and its name.
  const again = draftDocumentTemplate(
    [{ ...target, templates: [revision as never] }],
    {
      kind: 'addDocumentTemplateRevision',
      entity: target.entityId,
      templateEdit: { template: revision.templateId, heading: 'Pay this' },
    },
  );
  assert.deepEqual(again.layout.slice(1), made.layout.slice(1));
  assert.throws(() =>
    draftDocumentTemplate([target], {
      kind: 'addDocumentTemplateRevision',
      entity: target.entityId,
      templateEdit: {
        label: 'Cheque',
        documentKind: 'invoice',
        identityField: f('number'),
        fields: [`${f('number')}@en`],
      },
    }),
  );
});

test('the paper prints the words with the currency its record names', () => {
  const template = {
    format: {
      locale: 'en-CA',
      currency: 'CAD',
      numberGrouping: true,
      dateStyle: 'medium',
      timeZone: 'UTC',
    },
  } as never;
  const print = (value: string, more: object) =>
    formatField(
      { values: { [f('owed')]: value } },
      {
        fieldId: f('owed'),
        classification: 'internal',
        fieldKind: 'exactDecimalFieldType',
      },
      template,
      () => undefined,
      more,
    );
  assert.equal(
    print('80.25', { words: 'en', currency: 'USD' }),
    'Eighty and 25/100 USD',
  );
  assert.equal(print('80.25', {}), '80.25');
  assert.throws(
    () => print('1000000000000000', { words: 'en' }),
    /too long to be written in words/u,
  );
});

test('one table names every language, and an older reader refuses such a paper', () => {
  assert.deepEqual(AMOUNT_WORDS_LANGUAGES, Object.keys(AMOUNT_WORDS));
  assert.ok(isWordable('moneyFieldType') && !isWordable('textFieldType'));
  assert.ok(
    Object.values(SURFACE_READER_RUNGS).includes(AMOUNT_WORDS_SURFACE_READER),
  );
});

test('a company prints a cheque from its own payment: drafted, compiled and written', async () => {
  const design = booksAuthored(bankControl());
  const own = customizationTargets(
    normalizeApplicationPackage(design) as never,
  ).documentTemplateTargets!.find(({ entityId }) => entityId === PAYMENT_TYPE)!;
  const p = (local: string) => field(`custom_office_payment_${local}`);
  const patch = draftDocumentTemplate([own], {
    kind: 'addDocumentTemplateRevision',
    entity: PAYMENT_TYPE,
    templateEdit: {
      label: 'Cheque',
      documentKind: 'contract',
      identityField: p('number'),
      heading: 'Pay',
      fields: [p('document_date'), p('amount'), `${p('amount')}@en`],
      currencyField: p('currency'),
    },
  });
  const drawn = booksAuthored([...bankControl(), patch as never]);
  assert.ok(application(drawn).compiled);
  const [paper] = drawn.documentTemplateRevisions as never[];
  const kinds: Record<string, string> = {
    [p('document_date')]: 'dateFieldType',
    [p('amount')]: 'exactDecimalFieldType',
  };
  const { input } = await materializeDocumentTemplate(
    paper as never,
    true,
    (_query, _parent, fieldIds) =>
      Promise.resolve({
        rows: [
          {
            values: {
              [p('document_date')]: '2026-03-09',
              [p('amount')]: '1234.50',
              [p('currency')]: 'CAD',
            },
          },
        ],
        fields: new Map(
          fieldIds.map((fieldId) => [
            fieldId,
            {
              fieldId,
              classification: 'internal' as const,
              fieldKind: kinds[fieldId] ?? 'textFieldType',
            },
          ]),
        ),
      }),
  );
  assert.equal(
    (input.blocks.at(-1) as { text: string }).text,
    'Amount in words: One thousand two hundred thirty-four and 50/100 CAD',
  );
  // A text is no amount.
  const wrong = structuredClone(drawn) as typeof drawn;
  (
    wrong.documentTemplateRevisions as { layout: Record<string, unknown>[] }[]
  )[0]!.layout.push({
    kind: 'field',
    fieldId: p('name'),
    label: 'Name',
    words: 'en',
  });
  assert.throws(
    () => application(wrong),
    /Only an amount is written in words/u,
  );
});
