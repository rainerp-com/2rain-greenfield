// FILL-FROM-FILE-2, review round 3: a value reads "From file" only with positive
// proof. Every case here is one form, one upload and what the page then says.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  admitReply,
  type DrawnField,
  type FileReadInput,
  type FillField,
} from '../../packages/runtime/src/file-read.js';
import { currenciesNamed } from '../../packages/runtime/src/file-words.mjs';
import { readFileTables } from '../../packages/runtime/src/file-table.mjs';
import { sheetData, xlsx } from '../helpers/xlsx-fixture.js';

type Kind = Partial<FillField>;
const TEXT: Kind = { kind: 'textFieldType', maximumLength: 80 };
const CAD: Kind = { kind: 'moneyFieldType', scale: 2, currency: 'CAD' };
const KG: Kind = { kind: 'quantityFieldType', scale: 3, unit: 'kg' };
const YES: Kind = { kind: 'booleanFieldType' };
const DATE: Kind = { kind: 'dateFieldType' };
const CHOICE: Kind = {
  kind: 'enumFieldType',
  options: [
    { id: 'survey', label: 'Survey' },
    { id: 'repair', label: 'Repair' },
  ],
};
type Form = Readonly<Record<string, Kind>>;
/** What the reader answers: the field, the cell or quote, its own value. */
type Said = readonly [label: string, at: string, value: string, file?: number];

const upload = (
  bytes: Buffer,
  format: 'csv' | 'xlsx' | 'pdf',
  name = 'visit',
  pages = 0,
): FileReadInput => ({
  fileName: `${name}.${format}`,
  contentType: format === 'pdf' ? 'application/pdf' : 'text/csv',
  bytes,
  pages,
  tables: format === 'pdf' ? null : readFileTables(bytes, format),
});
const csv = (text: string) => upload(Buffer.from(text), 'csv');
const pdf = (pages = 1) => upload(Buffer.from('%PDF'), 'pdf', 'visit', pages);

/** The page's words for each answer: "From file", or why to check it. */
const page = (
  form: Form,
  files: readonly FileReadInput[],
  ...said: readonly Said[]
): string[] => pageBeside([], form, files, ...said);

/** The same on a form that also draws fields no file may fill. */
const pageBeside = (
  drawn: readonly DrawnField[],
  form: Form,
  files: readonly FileReadInput[],
  ...said: readonly Said[]
): string[] => {
  const labels = Object.keys(form);
  const fields = labels.map((label, index): FillField => ({
    fieldId: `f_${String(index)}`,
    label,
    help: null,
    kind: 'textFieldType',
    maximumLength: null,
    precision: null,
    scale: null,
    currency: null,
    unit: null,
    options: [],
    allowedTexts: null,
    ...form[label],
  }));
  const got = admitReply(
    fields,
    files,
    JSON.stringify({
      fields: said.map(([label, at, value, file = 1]) => ({
        key: `f${String(labels.indexOf(label) + 1)}`,
        value,
        snippet: at,
        cell: at,
        confidence: 'sure',
        file,
        page: 1,
      })),
    }),
    drawn,
  );
  return said.map(([label]) => {
    const filled = got.fields.find((one) => one.label === label);
    if (!filled) return 'empty';
    return filled.check
      ? `Check this: ${(filled.notes ?? []).join('; ')}`
      : 'From file';
  });
};

const CERTAIN = 'From file';

test('a value from another sheet or file than the form is never certain', () => {
  const form = { Site: TEXT, Fee: CAD };
  const sheet = (name: string, site: string, fee: string) => ({
    name,
    xml: sheetData([
      {
        r: 1,
        cells: [
          '<c r="A1" t="inlineStr"><is><t>Site</t></is></c>',
          '<c r="B1" t="inlineStr"><is><t>Fee</t></is></c>',
        ],
      },
      {
        r: 2,
        cells: [
          `<c r="A2" t="inlineStr"><is><t>${site}</t></is></c>`,
          `<c r="B2"><v>${fee}</v></c>`,
        ],
      },
    ]),
  });
  const a = sheet('Site A', 'A', '100');
  const b = sheet('Site B', 'B', '200');
  const book = (...sheets: Parameters<typeof xlsx>[0]['sheets'][number][]) =>
    upload(xlsx({ sheets }), 'xlsx');
  const mixed = 'the fee of another site was shown as certain';
  const [site, fee] = page(
    form,
    [book(a, b)],
    ['Site', '1!A2', 'A'],
    ['Fee', '2!B2', '200'],
  );
  assert.match(fee!, /^Check this: .*from sheet Site B, one of 2/u, mixed);
  assert.match(site!, /^Check this: .*from sheet Site A, one of 2/u, mixed);
  // Only the fee was filled, and from the wrong sheet: nothing contradicts it.
  assert.match(
    page(form, [book(a, b)], ['Fee', '2!B2', '200'])[0]!,
    /one of 2 sheets/u,
    mixed,
  );
  const files = [csv('Site,Fee\nA,100\n'), csv('Site,Fee\nB,200\n')];
  for (const said of [
    [
      ['Site', '1!A2', 'A', 1],
      ['Fee', '1!B2', '200', 2],
    ],
    [['Fee', '1!B2', '200', 2]],
  ] as const)
    for (const shown of page(form, files, ...said))
      assert.match(shown, /^Check this: .*from one of 2 files/u, mixed);
  assert.match(
    page(
      form,
      [book(a, { ...b, state: 'hidden' })],
      ['Fee', '1!B2', '100'],
    )[0]!,
    /a hidden sheet was not read/u,
    mixed,
  );
  assert.deepEqual(
    page(form, [book(a)], ['Site', '1!A2', 'A'], ['Fee', '1!B2', '100']),
    [CERTAIN, CERTAIN],
  );
});

test('a heading with one word the field does not have proves nothing', () => {
  const unknown = 'a heading the field does not know was shown as certain';
  for (const [label, kind, heading] of [
    ['Amount', CAD, 'amount_cents'],
    ['Amount', CAD, 'Amount cents'],
    ['Amount', CAD, 'Amount pence'],
    ['Weight', KG, 'Variant Grams'],
    ['Weight', KG, 'Weight g'],
    ['Weight', KG, 'weight_g'],
    ['Weight', KG, 'weightLbs'],
    ['Weight', KG, 'Weight (metre)'],
    ['Weight', KG, 'Weight kg/m'],
    ['Area', { ...KG, unit: 'm²' }, 'Area (m)'],
    ['Length', { ...KG, unit: 'm' }, 'Length (m²)'],
    ['Power', { ...KG, unit: 'MW' }, 'Power (mW)'],
    ['Monthly fee', CAD, 'Weekly fee'],
    ['Monthly fee', CAD, 'Fee rupees'],
    ['Monthly fee', CAD, 'Fee %'],
    ['Monthly fee', CAD, "Fee ('000)"],
    ['Monthly fee', CAD, 'Fee kCAD'],
    ['Monthly fee', CAD, 'CAD'],
    ['Monthly fee', CAD, '—'],
  ] as const)
    assert.match(
      page(
        { Site: TEXT, [label]: kind },
        [csv(`Site,${heading}\nA,500\n`)],
        [label, '1!B2', '500'],
      )[0]!,
      /^Check this: ./u,
      `${unknown} (${heading} into ${label})`,
    );
  assert.equal(
    page(
      { Site: TEXT, 'Monthly fee': CAD },
      [csv('Site,Weekly fee\nA,100\n')],
      ['Monthly fee', '1!B2', '100'],
    )[0],
    'Check this: its heading is “Weekly fee”',
  );
  // The proof: only words of the label, its currency or its unit.
  for (const [label, kind, heading] of [
    ['Monthly fee', CAD, 'Fee'],
    ['Monthly fee', CAD, 'monthlyFee_CAD'],
    ['Monthly fee', CAD, 'MONTHLY FEE (cad)'],
    ['Weight', KG, 'Weight (kg)'],
    ['Area', { ...KG, unit: 'm²' }, 'Area m2'],
  ] as const)
    assert.equal(
      page(
        { Site: TEXT, [label]: kind },
        [csv(`Site,${heading}\nA,500\n`)],
        [label, '1!B2', '500'],
      )[0],
      CERTAIN,
      heading,
    );
});

test('dates, choices and text follow the same rule as numbers', () => {
  const unknown = 'a heading the field does not know was shown as certain';
  const form = { Site: TEXT, 'Visit date': DATE, Kind: CHOICE };
  const row = '\nA,2026-04-03,Survey\n';
  const said = [
    ['Site', '1!A2', 'A'],
    ['Visit date', '1!B2', '2026-04-03'],
    ['Kind', '1!C2', 'Survey'],
  ] as const;
  assert.deepEqual(page(form, [csv(`Site,Date,Kind${row}`)], ...said), [
    CERTAIN,
    CERTAIN,
    CERTAIN,
  ]);
  for (const shown of page(
    form,
    [csv(`Old site,Cancelled date,Kind refused${row}`)],
    ...said,
  ))
    assert.match(shown, /^Check this: its heading is/u, unknown);
  // Two rows: which visit is meant is the reader's guess, for every kind.
  for (const shown of page(
    form,
    [csv(`Site,Date,Kind${row}B,2026-05-01,Repair\n`)],
    ...said,
  ))
    assert.match(shown, /row 2 \(A\), one of 2 rows with values/u, unknown);
});

test('a yes or no is certain only under the whole question, and as answered', () => {
  const cell = (text: string, value: string) =>
    upload(
      xlsx({
        sheets: [
          {
            name: 'Visit',
            xml: sheetData([
              {
                r: 1,
                cells: [
                  '<c r="A1" t="inlineStr"><is><t>Site</t></is></c>',
                  `<c r="B1" t="inlineStr"><is><t>${text}</t></is></c>`,
                ],
              },
              {
                r: 2,
                cells: [
                  '<c r="A2" t="inlineStr"><is><t>A</t></is></c>',
                  `<c r="B2" t="b"><v>${value}</v></c>`,
                ],
              },
            ]),
          },
        ],
      }),
      'xlsx',
    );
  const form = { Site: TEXT, Paid: YES };
  const turned = 'TRUE under Unpaid was shown as Paid';
  assert.equal(
    page(form, [cell('Unpaid', '1')], ['Paid', '1!B2', 'true'])[0],
    'Check this: its heading is “Unpaid”',
    turned,
  );
  assert.match(
    page(
      { Site: TEXT, 'Not paid': YES },
      [cell('Paid', '1')],
      ['Not paid', '1!B2', 'true'],
    )[0]!,
    /its heading is “Paid”/u,
    turned,
  );
  const answered = 'an answer that differs from its cell was shown as certain';
  assert.equal(
    page(form, [cell('Paid', '1')], ['Paid', '1!B2', 'false'])[0],
    'Check this: the assistant read “false”',
    answered,
  );
  for (const value of ['true', 'TRUE'])
    assert.equal(
      page(form, [cell('Paid?', '1')], ['Paid', '1!B2', value])[0],
      CERTAIN,
    );
});

test('the reader’s own answer must be the cell, for every kind', () => {
  const answered = 'an answer that differs from its cell was shown as certain';
  const form = { Site: TEXT, Date: DATE, Kind: CHOICE, Fee: CAD };
  const source = csv('Site,Date,Kind,Fee\nA,2026-04-03,Survey,1234.50\n');
  for (const [label, at, right, wrong] of [
    ['Site', '1!A2', 'A', 'B'],
    ['Date', '1!B2', '2026-04-03', '2026-03-04'],
    ['Kind', '1!C2', 'survey', 'Repair'],
    ['Fee', '1!D2', '1,234.5', '1234.05'],
  ] as const) {
    assert.equal(page(form, [source], [label, at, right])[0], CERTAIN, label);
    assert.equal(
      page(form, [source], [label, at, wrong])[0],
      `Check this: the assistant read “${wrong}”`,
      answered,
    );
    assert.match(
      page(form, [source], [label, at, ''])[0]!,
      /did not repeat this value/u,
      answered,
    );
  }
});

test('in a file of names and values the row’s own name is the heading', () => {
  const unknown = 'a row whose name says another unit was shown as certain';
  const form = { Name: TEXT, Weight: KG, Fee: CAD, Paid: YES };
  const list = (rows: readonly (readonly [string, string])[]) => {
    const typed = (value: string) =>
      /^[\d.]+$/u.test(value)
        ? `><v>${value}</v>`
        : ` t="inlineStr"><is><t>${value}</t></is>`;
    return [
      csv(rows.map((row) => row.join(';')).join('\n') + '\n'),
      upload(
        xlsx({
          sheets: [
            {
              name: 'Visit',
              xml: sheetData(
                rows.map(([name, value], index) => {
                  const r = String(index + 1);
                  return {
                    r: index + 1,
                    cells: [
                      `<c r="A${r}"${typed(name)}</c>`,
                      `<c r="B${r}"${typed(value)}</c>`,
                    ],
                  };
                }),
              ),
            },
          ],
        }),
        'xlsx',
      ),
    ];
  };
  const shown = (
    rows: readonly (readonly [string, string])[],
    ...said: readonly Said[]
  ) => list(rows).map((source) => page(form, [source], ...said));
  const acme = ['Name', 'Acme'] as const;
  for (const [name, label] of [
    ['Weight (lb)', 'Weight'],
    ['Weight in grams', 'Weight'],
    ['Fee (incl. tax)', 'Fee'],
    ['Weekly fee', 'Fee'],
  ] as const)
    for (const [first, second] of shown(
      [acme, [name, '100']],
      ['Name', '1!B1', 'Acme'],
      [label, '1!B2', '100'],
    )) {
      assert.equal(first, CERTAIN);
      assert.match(second!, /^Check this: ./u, `${unknown} (${name})`);
    }
  for (const got of shown(
    [acme, ['Weight (kg)', '100'], ['Fee', '20.5']],
    ['Name', '1!B1', 'Acme'],
    ['Weight', '1!B2', '100'],
    ['Fee', '1!B3', '20.5'],
  ))
    assert.deepEqual(got, [CERTAIN, CERTAIN, CERTAIN]);
  // The column may have a heading of its own, and a name may stand there twice.
  for (const [got] of shown(
    [
      ['Measure', 'Pounds'],
      ['Weight', '500'],
    ],
    ['Weight', '1!B2', '500'],
  ))
    assert.match(got!, /“Pounds” stands above it/u, unknown);
  for (const [got] of shown(
    [acme, ['Weight', '500'], ['Weight (kg)', '600']],
    ['Weight', '1!B2', '500'],
  ))
    assert.match(got!, /2 rows could be it/u, unknown);
});

test('what stands beside or above a figure and is not of this form is named', () => {
  const beside = 'a unit beside the number was not named';
  const form = { Item: TEXT, Weight: KG, Unit: TEXT };
  for (const [text, says] of [
    ['Item,Weight,Unit\nSteel,500,grams\n', /“Unit” beside it says grams/u],
    ['Item,Weight,Unit\nSteel,500,GRM\n', /“Unit” beside it says GRM/u],
    ['Item,Weight,Basis\nSteel,500,per pallet\n', /“Basis” beside it says/u],
    ['Weights per pallet,,\nItem,Weight\nSteel,500\n', /also says “Weights/u],
  ] as const)
    assert.match(
      page(
        form,
        [csv(text)],
        ['Weight', text.startsWith('Weights') ? '1!B3' : '1!B2', '500'],
      )[0]!,
      says,
      beside,
    );
  assert.equal(
    page(
      form,
      [csv('Item,Weight,Unit\nSteel,500,kg\n')],
      ['Weight', '1!B2', '500'],
    )[0],
    CERTAIN,
  );
});

test('a heading that could name two fields, or two columns one field, is a guess', () => {
  const twins = 'one of two possible fields was shown as certain';
  const form = { Site: TEXT, 'Monthly fee': CAD, 'Setup fee': CAD };
  assert.match(
    page(form, [csv('Site,Fee\nA,100\n')], ['Setup fee', '1!B2', '100'])[0]!,
    /“Fee” could also be Monthly fee/u,
    twins,
  );
  const both = csv('Site,Fee,Monthly fee\nA,100,20\n');
  assert.match(
    page(
      { Site: TEXT, 'Monthly fee': CAD },
      [both],
      ['Monthly fee', '1!B2', '100'],
    )[0]!,
    /“Monthly fee” could also be it/u,
    twins,
  );
});

// Review round 4: the three holes left in the simplest sheets there are.

/** The same rows as a CSV and as an Excel sheet of texts and numbers. */
const bothWays = (rows: readonly (readonly string[])[]) => [
  csv(rows.map((row) => row.join(',')).join('\n') + '\n'),
  upload(
    xlsx({
      sheets: [
        {
          name: 'Visit',
          xml: sheetData(
            rows.map((row, index) => ({
              r: index + 1,
              cells: row.map((value, column) => {
                const at = `${'ABC'[column]!}${String(index + 1)}`;
                return /^[\d.]+$/u.test(value)
                  ? `<c r="${at}"><v>${value}</v></c>`
                  : `<c r="${at}" t="inlineStr"><is><t>${value}</t></is></c>`;
              }),
            })),
          ),
        },
      ],
    }),
    'xlsx',
  ),
];

test('a sheet of two columns with several rows is a table: no row of it is certain', () => {
  const guess = 'one of several records of a two-column sheet was certain';
  const form = { 'Customer name': TEXT, Kind: CHOICE, 'Visit date': DATE };
  for (const [rows, label, value] of [
    [
      [
        ['Customer name', 'Phone'],
        ['Acme Ltd', '555 0101'],
        ['Beta Ltd', '555 0102'],
      ],
      'Customer name',
      'Beta Ltd',
    ],
    [
      [
        ['Kind', 'Crew'],
        ['Survey', 'Ann'],
        ['Repair', 'Bob'],
      ],
      'Kind',
      'Repair',
    ],
    [
      [
        ['Visit date', 'Crew'],
        ['2026-04-03', 'Ann'],
        ['2026-05-01', 'Bob'],
      ],
      'Visit date',
      '2026-05-01',
    ],
  ] as const)
    for (const source of bothWays(rows))
      assert.match(
        page(form, [source], [label, '1!A3', value])[0]!,
        /^Check this: .*row 3 .*one of 2 rows with values/u,
        `${guess} (${label})`,
      );
  // One record under its headings is still proof.
  for (const source of bothWays([
    ['Customer name', 'Phone'],
    ['Acme Ltd', '555 0101'],
  ]))
    assert.equal(
      page(form, [source], ['Customer name', '1!A2', 'Acme Ltd'])[0],
      CERTAIN,
    );
});

test('names and values need every name to be one: a row of something else is named', () => {
  const guess = 'a table was read as a list of names and values';
  const form = { Name: TEXT, Fee: CAD };
  for (const source of bothWays([
    ['Name', 'Acme'],
    ['Beta Ltd', '20'],
    ['Fee', '100'],
  ]))
    for (const shown of page(
      form,
      [source],
      ['Name', '1!B1', 'Acme'],
      ['Fee', '1!B3', '100'],
    ))
      assert.match(shown, /the file also has a row “Beta Ltd”/u, guess);
  for (const source of bothWays([
    ['Name', 'Acme'],
    ['Fee', '100'],
    ['Phone:', '555 0101'],
  ]))
    assert.deepEqual(
      page(form, [source], ['Name', '1!B1', 'Acme'], ['Fee', '1!B2', '100']),
      [CERTAIN, CERTAIN],
    );
});

test('the heading above a list’s values is judged, also beside a field’s name', () => {
  const dropped = 'a heading above the values was not named';
  for (const [form, heading, name, label] of [
    [
      { Description: TEXT, 'Monthly rental fee': CAD },
      ['Description', 'Weekly'],
      'Rental fee',
      'Monthly rental fee',
    ],
    [{ Item: TEXT, Weight: KG }, ['Item', 'Grams'], 'Weight', 'Weight'],
    [{ Item: TEXT, Weight: KG }, ['Item', 'Imperial'], 'Weight', 'Weight'],
    [{ Item: TEXT, Fee: CAD }, ['Item', 'Cents'], 'Fee', 'Fee'],
    [{ Measure: TEXT, Kind: CHOICE }, ['Measure', 'Refused'], 'Kind', 'Kind'],
  ] as const)
    for (const source of bothWays([
      heading,
      [name, label === 'Kind' ? 'Survey' : '100'],
    ]))
      assert.match(
        page(
          form,
          [source],
          [label, '1!B2', label === 'Kind' ? 'Survey' : '100'],
        )[0]!,
        new RegExp(`^Check this: .*“${heading[1]}” stands above it`, 'u'),
        `${dropped} (${heading[1]})`,
      );
  // The same text is a value where the form really took it as that field's.
  for (const source of bothWays([
    ['Item', 'Steel'],
    ['Weight (kg)', '100'],
  ]))
    assert.deepEqual(
      page(
        { Item: TEXT, Weight: KG },
        [source],
        ['Item', '1!B1', 'Steel'],
        ['Weight', '1!B2', '100'],
      ),
      [CERTAIN, CERTAIN],
    );
});

test('a heading is judged by every field the form draws, also those no file fills', () => {
  const guess = 'the name of another field of the form proved this one';
  const drawn = (label: string, over: Partial<DrawnField> = {}) => ({
    label,
    currency: null,
    unit: null,
    ...over,
  });
  // Customer picks a record, Amount is calculated: neither is ever filled.
  const visit = { 'Customer reference': TEXT, 'Visit date': DATE };
  const customer = csv('Customer,Visit date\nAcme Ltd,2026-04-03\n');
  const asked = [
    ['Customer reference', '1!A2', 'Acme Ltd'],
    ['Visit date', '1!B2', '2026-04-03'],
  ] as const;
  assert.deepEqual(
    pageBeside([drawn('Customer')], visit, [customer], ...asked),
    ['Check this: “Customer” could also be Customer', CERTAIN],
    guess,
  );
  assert.deepEqual(page(visit, [customer], ...asked), [CERTAIN, CERTAIN]);
  for (const heading of ['Amount', 'Amount (CAD)'])
    assert.equal(
      pageBeside(
        [drawn('Amount', { currency: 'CAD' })],
        { Item: TEXT, 'Discount amount': CAD },
        [csv(`Item,${heading}\nBolt,100\n`)],
        ['Discount amount', '1!B2', '100'],
      )[0],
      `Check this: “${heading}” could also be Amount`,
      guess,
    );
  assert.match(
    pageBeside(
      [drawn('Customer')],
      visit,
      [pdf()],
      ['Customer reference', 'Customer: Acme Ltd', 'Acme Ltd'],
    )[0]!,
    /could also be Customer/u,
    guess,
  );
});

test('a column that is a field of the form says nothing about the figure beside it', () => {
  const source = csv('Customer,Fee\nAcme,100\n');
  assert.equal(
    pageBeside(
      [{ label: 'Customer', currency: null, unit: null }],
      { Fee: CAD },
      [source],
      ['Fee', '1!B2', '100'],
    )[0],
    CERTAIN,
    'a known field of the form marked the figure beside it',
  );
  assert.match(
    page({ Fee: CAD }, [source], ['Fee', '1!B2', '100'])[0]!,
    /“Customer” beside it says Acme/u,
  );
});

test('a day without a time never states midnight', () => {
  assert.match(
    page(
      { Site: TEXT, Visit: { kind: 'dateTimeFieldType' } },
      [csv('Site,Visit\nA,2026-04-03\n')],
      ['Visit', '1!B2', '2026-04-03T00:00'],
    )[0]!,
    /the file gives no time/u,
    'midnight was made up',
  );
});

test('a PDF’s words follow the same rule: the quote names the field', () => {
  const guess = 'a quote about something else was shown as certain';
  const form = {
    Name: TEXT,
    Paid: YES,
    'Visit date': DATE,
    Kind: CHOICE,
    Start: { kind: 'timeFieldType' },
  } as const;
  for (const [label, quote, value] of [
    ['Paid', 'Unpaid: yes', 'true'],
    ['Paid', 'Yes', 'true'],
    ['Visit date', 'Cancelled visit 3 April 2026', '2026-04-03'],
    ['Visit date', '3 April 2026', '2026-04-03'],
    ['Kind', 'Last kind: Survey', 'survey'],
    ['Start', 'End: 14:30', '14:30'],
    ['Name', 'Old name: Acme', 'Acme'],
    ['Name', 'Acme', 'Acme'],
  ] as const)
    assert.match(
      page(form, [pdf()], [label, quote, value])[0]!,
      /^Check this: (?:its heading is|no heading says)/u,
      `${guess} (${quote})`,
    );
  const proofs = [
    ['Paid', 'Paid: yes', 'true'],
    ['Visit date', 'Visit date: 3 April 2026', '2026-04-03'],
    ['Kind', 'Kind: Survey', 'survey'],
    ['Start', 'Start 14:30', '14:30'],
    ['Name', 'Name: Acme', 'Acme'],
  ] as const;
  for (const shown of page(form, [pdf()], ...proofs))
    assert.equal(shown, CERTAIN);
  for (const shown of page(form, [pdf(3)], ...proofs))
    assert.match(shown, /from page 1, one of 3 pages/u, guess);
});

test('a hostile cell of currency words costs no more than a short one', () => {
  const time = (text: string) => {
    let best = Infinity;
    for (let round = 0; round < 5; round += 1) {
      const started = performance.now();
      for (let index = 0; index < 100; index += 1) currenciesNamed(text);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  };
  // Read in the server's own thread, so a cell's length must not set the price.
  const [short, long] = [time('ALL '.repeat(500)), time('ALL '.repeat(8_000))];
  assert.ok(long < short * 5, 'a longer cell of currency words took longer');
  assert.ok(short < 1_000, 'a cell of currency words took too long');
});
