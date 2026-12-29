/**
 * IMPORT-BOOKS-1: what a company says of the rows its list takes: the columns,
 * the total, what makes two rows the same, and the one step of the catalogue
 * that runs on each record. The block names no engine and no trade: a budget,
 * open bills and the vaccinations of a clinic are the same part.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindFileImports,
  FILE_IMPORT_DESIGN_OPERATION_READER,
  FILE_IMPORT_OPERATION_READER,
  fileImportProblem,
} from '../../packages/canonical-model/src/file-import.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { rowsTakenOf } from '../../packages/canonical-model/src/rows-taken.js';
import { rowStepsOf } from '../../packages/canonical-model/src/row-step.js';
import {
  fileImportOffers,
  fileImportSentences,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import { fileImportDraftProblem } from '../../packages/customization/src/apply/declare-file-import.js';
import { asDrafted } from '../helpers/as-drafted.js';
import {
  applyChain,
  authoredWith,
  NS,
} from '../helpers/change-history-fixture.js';
import { BILL, INVOICE, moveInDesign } from '../helpers/move-in-design.js';

type Json = Record<string, unknown>;
const VACCINATION = `${NS}:entity.custom_vaccination`;
const field = (name: string) => `${NS}:field.custom_vaccination_${name}`;
const clinic = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Vaccination',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Animal', type: 'text', required: true },
      { label: 'Month', type: 'date', required: true },
      {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
        required: true,
      },
      { label: 'Remark', type: 'text' },
    ],
  },
];
const takes = (more: Json = {}): Json =>
  asDrafted(authoredWith(clinic()), {
    kind: 'declareFileImport',
    entity: VACCINATION,
    take: true,
    ...more,
  });
const whole = {
  title: 'Paste the plan',
  buttonText: 'Save the plan',
  columns: [field('animal'), field('month'), field('fee')],
  names: 'Animal = Name of the animal\nFee = Price',
  months: [field('month')],
  across: field('month'),
  totals: [field('fee')],
  mustTotal: 'yes',
  same: [field('animal'), field('month')],
  ifSame: 'replace',
};
const refused = (more: Json) => {
  let change: Json;
  try {
    change = takes(more);
  } catch (error) {
    return (error as Error).message;
  }
  const outcome = applyChain([...clinic(), change]);
  // One with a step is judged where it is drafted, never where it is applied.
  if (outcome.status === 'applied')
    return fileImportDraftProblem(outcome.authored as Json, [change as never])!;
  assert.equal(outcome.status, 'refused', JSON.stringify(more));
  return (outcome as { message: string }).message;
};

test('a company says its columns, its total and what is the same', () => {
  const design = authoredWith([...clinic(), takes(whole)]);
  assert.deepEqual(design.fileImports, [
    {
      entityId: VACCINATION,
      title: 'Paste the plan',
      button: 'Save the plan',
      columns: [
        { column: field('animal'), label: 'Name of the animal' },
        { column: field('month'), month: true },
        { column: field('fee'), label: 'Price' },
      ],
      across: field('month'),
      totals: [{ column: field('fee'), must: true }],
      same: { columns: [field('animal'), field('month')], then: 'replace' },
    },
  ]);
  const [bound] = bindFileImports(design);
  assert.deepEqual(bound?.columns, [
    { column: field('animal'), label: 'Name of the animal' },
    { column: field('month'), label: 'Month', month: true },
    { column: field('fee'), label: 'Price' },
  ]);
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(floors(design).includes(FILE_IMPORT_DESIGN_OPERATION_READER));
  const plain = floors(authoredWith([...clinic(), takes()]));
  assert.ok(plain.includes(FILE_IMPORT_OPERATION_READER));
  assert.ok(!plain.includes(FILE_IMPORT_DESIGN_OPERATION_READER));
  // Said anew, and taken off: nothing of the first stays.
  assert.deepEqual(
    authoredWith([
      ...clinic(),
      takes(whole),
      takes({ page: VACCINATION, title: 'Other' }),
    ]).fileImports,
    [{ entityId: VACCINATION, title: 'Other' }],
  );
  // A second page of the same list, with a name and an ID of its own.
  const id = `${NS}:fileimport.custom_vaccination_from_the_clinic_next_door`;
  const second = takes({ title: 'From the clinic next door' });
  const two = authoredWith([...clinic(), takes(whole), second]);
  assert.deepEqual((two.fileImports as Json[])[1], {
    entityId: VACCINATION,
    id,
    title: 'From the clinic next door',
  });
  assert.deepEqual(
    authoredWith([
      ...clinic(),
      takes(whole),
      second,
      { kind: 'declareFileImport', entity: VACCINATION, take: false, page: id },
    ]).fileImports,
    design.fileImports,
  );
  assert.equal(
    authoredWith([
      ...clinic(),
      takes(whole),
      { kind: 'declareFileImport', entity: VACCINATION, take: false },
    ]).fileImports,
    undefined,
  );
});

test('what does not hold together is refused in words', () => {
  const but = (more: Json) => refused({ ...whole, ...more });
  assert.match(
    but({ columns: [field('animal')], names: '' }),
    /stands for its month is one of the named columns/u,
  );
  assert.match(
    refused({ columns: [field('animal'), field('month')] }),
    /Every record needs “Fee”/u,
  );
  assert.match(but({ names: 'Weight = Kilos' }), /names no column/u);
  assert.match(but({ names: 'Fee = Animal' }), /same name/u);
  assert.match(
    but({ months: [], across: field('month') }),
    /months of a date/u,
  );
  assert.match(but({ months: [field('animal')] }), /not a date/u);
  assert.match(but({ totals: [field('animal')] }), /column of numbers/u);
  assert.match(but({ totals: [] }), /has to be typed/u);
  assert.match(but({ same: [field('remark')] }), /none/u);
  assert.match(
    but({ step: `${NS}:operation.other` }),
    /Choose a step|not offered/u,
  );
  assert.match(
    refused({ columns: [`${NS}:field.party_name`] }),
    /not a field or a link/u,
  );
  // The compiler asks the same of a design written by hand.
  const forged = {
    ...authoredWith(clinic()),
    fileImports: [
      { entityId: VACCINATION, totals: [{ column: field('animal') }] },
    ],
  };
  assert.match(fileImportProblem(forged)!.message, /column of numbers/u);
});

test('rows that are lines never make a record that is missing', () => {
  const type = `${NS}:entity.custom_voyage`;
  const ship = `${NS}:relation.custom_voyage_ship`;
  const design: Json[] = [
    {
      kind: 'addRecordType',
      label: 'Ship',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addRecordType',
      label: 'Voyage',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Number', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: type,
      label: 'Ship',
      target: `${NS}:entity.custom_ship`,
      required: false,
    },
    {
      kind: 'addLineTable',
      entity: type,
      label: 'Stops',
      fields: [{ label: 'Harbour', type: 'text', required: true }],
    },
  ];
  const page = (more: Json) =>
    applyChain([
      ...design,
      {
        kind: 'declareFileImport',
        entity: type,
        take: true,
        same: [`${NS}:field.custom_voyage_number`],
        ...more,
      },
    ]);
  const lineType = `${NS}:entity.custom_voyage_lines`;
  assert.equal(page({ lineType }).status, 'applied');
  assert.equal(page({ makeMissing: [ship] }).status, 'applied');
  const both = page({ lineType, makeMissing: [ship] });
  assert.equal(both.status, 'refused');
  assert.match(
    (both as { message: string }).message,
    /a name that no record has is always refused/u,
  );
});

test('the approver reads the total, the key and what replaces', () => {
  const words = fileImportSentences(
    authoredWith(clinic()),
    authoredWith([...clinic(), takes(whole)]),
  ).join('\n');
  for (const one of [
    /called “Paste the plan”/u,
    /“Name of the animal” \(Animal\)/u,
    /has to type the total of “Price”/u,
    /replaces what stands on it/u,
    /right to edit/u,
    /up to 300/u,
  ])
    assert.match(words, one);
});

test('a type that posts is offered only with a step that posts', () => {
  const design = moveInDesign().authored;
  for (const [local, key] of [
    [INVOICE, 1],
    [BILL, 2],
  ] as const) {
    const entityId = `${NS}:entity.${local}`;
    const steps = rowStepsOf(design, entityId);
    const carry = steps.find(({ kind }) => kind === 'carryIn');
    assert.ok(carry, local);
    assert.equal(carry.key.length, key, 'whose number it is');
    assert.equal(carry.undo, `${NS}:operation.${local}_action_void`);
    const offers = fileImportOffers(design).filter(
      (one) => one.entityId === entityId,
    );
    // A new page, and the one that is there to change: both with that step.
    assert.deepEqual(
      offers.flatMap((one) => (one.off ? [] : [one.step?.operationId])),
      [carry.operationId, carry.operationId],
      'offered without a step that posts',
    );
    const said = (more: Json) =>
      fileImportProblem({ ...design, fileImports: [{ entityId, ...more }] })
        ?.message ?? null;
    assert.match(said({})!, /issued, signed, posted or counted/u);
    const step = { operationId: carry.operationId };
    // Without a key the same list under another heading would post twice.
    assert.match(said({ step })!, /known again/u);
    assert.match(
      said({
        step,
        same: { columns: ['asked.outstanding'], then: 'refuse' },
      })!,
      /known again/u,
    );
    assert.match(
      said({ step, same: { columns: carry.key, then: 'replace' } })!,
      /not replaced/u,
    );
    assert.equal(
      said({ step, same: { columns: carry.key, then: 'refuse' } }),
      null,
    );
    // What the step writes is no column.
    const columns = offers[0]!.columns.map(({ column }) => column);
    assert.ok(columns.includes('asked.number'));
    assert.ok(!columns.some((one) => /_(?:total|balance|name)$/u.test(one)));
  }
});

test('one walk of the design, however many types it has', () => {
  const base = authoredWith(clinic());
  const walks = (types: number) => {
    const entities = base.entities as Json[];
    const design: Json = {
      ...base,
      entities: [
        ...entities,
        ...Array.from({ length: types }, (_, at) => ({
          ...entities[0],
          entityId: `${NS}:entity.custom_made_${String(at)}`,
        })),
      ],
    };
    let asked = 0;
    fileImportOffers(
      new Proxy(design, {
        get(whole, key) {
          asked++;
          return Reflect.get(whole, key) as unknown;
        },
      }),
    );
    return asked;
  };
  assert.equal(walks(200), walks(10));
});

test('what two engines say of the rows of one type holds together, whichever comes first', () => {
  const page = { id: 'monthly' } as never;
  const figures = () => [
    { entityId: VACCINATION, readAsFigures: true as const },
  ];
  const starting = () => [{ entityId: VACCINATION, starts: () => page }];
  const none = () => [{ entityId: VACCINATION, starts: () => null }];
  for (const engines of [
    [figures, none, starting],
    [starting, figures, none],
    [none, starting, figures],
  ]) {
    const taken = rowsTakenOf({}, engines);
    assert.equal(taken.size, 1);
    assert.equal(taken.get(VACCINATION)!.readAsFigures, true);
    assert.equal(taken.get(VACCINATION)!.starts!(), page);
  }
});
