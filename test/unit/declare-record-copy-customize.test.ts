/**
 * COPY-RECORD-1: what a copy takes along, as Customize, the compiler and the
 * drafter see it. Without the part a design is what it was. The kite festival
 * is a type made up for the test: the block knows no type by name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindRecordCopies,
  copyChoices,
  RECORD_COPY_OPERATION_READER,
  recordCopyStops,
  type RecordCopy,
} from '../../packages/canonical-model/src/record-copy.js';
import {
  recordCopyKind,
  recordCopyOffers,
  recordCopySentences,
} from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  applyChain,
  authoredWith,
  NS,
} from '../helpers/change-history-fixture.js';
import {
  FESTIVAL,
  festivalTypes,
  KITES,
  MAKER,
  of,
  STALLS,
} from '../helpers/given-record-types.js';

type Json = Record<string, unknown>;
const name = of(FESTIVAL, 'field', 'name');
const back = of(FESTIVAL, 'relation', 'made_from');
const maker = of(KITES, 'relation', 'maker');
const pieces = of(KITES, 'field', 'pieces');
const price = of(KITES, 'field', 'price');
const types = (): Json[] => [
  ...festivalTypes(),
  { kind: 'addLink', entity: FESTIVAL, label: 'Made from', target: FESTIVAL },
];
const copy = (more: Json = {}): Json => ({
  kind: 'declareRecordCopy',
  entity: FESTIVAL,
  name: 'Again',
  along: [name, pieces, price, maker],
  starts: 'asToday',
  ...more,
});
const copiesOf = (chain: Json[]) =>
  authoredWith([...types(), ...chain]).recordCopies as RecordCopy[] | undefined;
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...types(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  const { code, message } = outcome as { code: string; message: string };
  assert.equal(code, 'CUSTOMIZE_RECORD_COPY_INVALID');
  return message;
};

test('a copy is set up, changed and taken off without a trace', () => {
  const before = authoredWith(types());
  const on = authoredWith([...types(), copy({ backLink: back })]);
  const [one, ...more] = on.recordCopies as RecordCopy[];
  assert.deepEqual(more, []);
  const id = `${NS}:copy.custom_kite_festival_again`;
  assert.deepEqual(one, {
    id,
    entityId: FESTIVAL,
    label: 'Again',
    along: [name, pieces, price, maker],
    starts: 'asToday',
    backLink: back,
  });
  const rest = { ...on };
  delete rest.recordCopies;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  // It keeps its ID under another name, so a button that names it still does.
  const other = copiesOf([
    copy(),
    copy({ copy: id, name: 'Next year', starts: 'asTheyWere' }),
  ])!;
  assert.deepEqual(
    other.map((c) => [c.id, c.label, c.starts]),
    [[id, 'Next year', 'asTheyWere']],
  );
  assert.deepEqual(
    copiesOf([copy(), copy({ name: 'Again!' })])!.map((c) => c.id),
    [id, `${id}_2`],
  );
  assert.deepEqual(
    authoredWith([
      ...types(),
      copy(),
      { kind: 'declareRecordCopy', entity: FESTIVAL, copy: id, off: true },
    ]),
    before,
  );
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(RECORD_COPY_OPERATION_READER));
  assert.equal(Math.max(...floors(on)), RECORD_COPY_OPERATION_READER);
});

test('what cannot be is refused in words', () => {
  assert.match(refused(copy({ along: [] })), /tick at least one/u);
  assert.match(
    refused(copy({ along: [pieces] })),
    /cannot be saved without “Name”\. Let it go along, ask for it/u,
  );
  assert.match(
    refused(copy({ along: [name, price] })),
    /cannot be saved without “[^”]*: Pieces”/u,
  );
  // Asked for at the press, it need not go along.
  assert.equal(
    copiesOf([copy({ along: [pieces], asksField: name })])!.length,
    1,
  );
  // A kind of lines with nothing ticked stays behind, and needs nothing.
  assert.equal(copiesOf([copy({ along: [name] })])!.length, 1);
  for (const never of [
    of(FESTIVAL, 'field', 'held_on'),
    of(KITES, 'field', 'amount'),
    of(KITES, 'field', 'line_number'),
    of(FESTIVAL, 'field', 'total'),
  ])
    assert.match(
      refused(copy({ along: [name, pieces, never] })),
      /cannot go along|no such field/u,
      never,
    );
  assert.match(refused(copy({ backLink: maker })), /to another/u);
  assert.match(
    refused(copy({ along: [name, pieces, back], backLink: back })),
    /neither goes along nor is asked for/u,
  );
  assert.match(refused(copy({ asksLink: name })), /Choose a link/u);
  assert.match(refused(copy({ asksField: back })), /Choose a text field/u);
  assert.match(refused(copy(), copy()), /called “Again” already/u);
  assert.match(
    refused(copy(), copy({ copy: `${NS}:copy.custom_kite_festival_again` })),
    /set up like this already/u,
  );
  assert.match(refused(copy({ entity: KITES })), /lines of another record/u);
  // A code that is different on each record starts anew, and can be asked for.
  const code = of(MAKER, 'field', 'code');
  const makers = copy({ entity: MAKER, along: [of(MAKER, 'field', 'name')] });
  assert.match(
    refused({ ...makers, along: [of(MAKER, 'field', 'name'), code] }),
    /cannot go along/u,
  );
  assert.equal(copiesOf([{ ...makers, asksField: code }])!.length, 1);
});

test('a day goes along only where no copy could be made without it', () => {
  const held = (required: boolean): Json[] => [
    {
      kind: 'addRecordType',
      label: 'Outing',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'On', type: 'date', required },
      ],
    },
  ];
  const outing = `${NS}:entity.custom_outing`;
  const never = (required: boolean) =>
    copyChoices(authoredWith(held(required)), outing)!.kinds[0]!.parts.find(
      ({ label }) => label === 'On',
    )!.never;
  assert.equal(never(false), 'day');
  assert.equal(never(true), undefined);
});

test('built-in and made-up types alike are offered, lines are not', () => {
  const offers = recordCopyOffers(authoredWith([...types(), copy()]));
  const offered = new Set(offers.map((one) => one.entityId));
  for (const entity of [FESTIVAL, MAKER, `${NS}:entity.sales_order`])
    assert.ok(offered.has(entity), entity);
  assert.ok(!offered.has(KITES));
  assert.deepEqual(
    offers
      .filter((one) => one.entityId === FESTIVAL)
      .map(({ now, off }) => [now?.label, off]),
    [
      [undefined, undefined],
      ['Again', undefined],
      ['Again', true],
    ],
  );
});

test('a type that only its own steps move on is not offered, and says why', () => {
  const offered = new Set(
    recordCopyOffers(authoredWith([...types(), copy()])).map(
      (one) => one.entityId,
    ),
  );
  for (const posted of ['customer_invoice', 'goods_receipt', 'vendor_payment'])
    assert.ok(!offered.has(`${NS}:entity.${posted}`), posted);
  assert.match(
    refused(
      copy({
        entity: `${NS}:entity.customer_invoice`,
        along: [`${NS}:field.customer_invoice_state`],
      }),
    ),
    /cannot be copied, because only its own steps move it on/u,
  );
  // By its own create, and not by its name: a made-up type alike.
  const on = authoredWith([...types(), copy()]);
  assert.equal(bindRecordCopies(on).length, 1);
  const make = (on.operations as Json[]).find(
    (op) => op.operationId === `${NS}:operation.custom_kite_festival_create`,
  )!;
  make.precondition = {
    kind: 'notPredicate',
    schemaVersion: 'v6',
    term: {
      kind: 'fieldComparisonPredicate',
      schemaVersion: 'v6',
      operator: 'equals',
      field: { kind: 'fieldReference', schemaVersion: 'v6', targetId: name },
      value: { kind: 'textValue', schemaVersion: 'v6', value: 'Posted' },
    },
  };
  assert.equal(copyChoices(on, FESTIVAL), null);
  assert.deepEqual(bindRecordCopies(on), [], 'its button is idle');
});

test('a field that is gone falls out, and a type without it is what it was', () => {
  const on = authoredWith([...types(), copy()]);
  const labels = () => bindRecordCopies(on)[0]!;
  assert.deepEqual(
    labels().kinds.map(({ entityId, fields, links }) => [
      entityId,
      fields,
      links.map(({ relationId }) => relationId),
    ]),
    [
      [FESTIVAL, [name], []],
      [KITES, [pieces, price], [maker]],
    ],
  );
  assert.equal(labels().without.length, 1);
  assert.ok(labels().anew.includes('Held on'));
  (on.fields as Json[]).find((f) => f.fieldId === price)!.lifecycle = 'retired';
  assert.deepEqual(labels().kinds[1]!.fields, [pieces]);
  assert.equal(recordCopyStops(on), null);
  // A type that is not in use any more has no button, and stops nothing.
  (on.entities as Json[]).find((e) => e.entityId === FESTIVAL)!.lifecycle =
    'retired';
  assert.deepEqual(bindRecordCopies(on), []);
  assert.equal(recordCopyStops(on), null);
  assert.equal(bindRecordCopies(authoredWith(types())).length, 0);
});

test('the approver reads what goes along, what starts anew and who may', () => {
  const from = authoredWith(types());
  const to = authoredWith([...types(), copy({ backLink: back })]);
  const [sentence, ...more] = recordCopySentences(from, to);
  assert.deepEqual(more, []);
  for (const words of [
    /“Again” makes a new “Kite festival”/u,
    /“Pieces”/u,
    /start anew: .*“Held on”/u,
    /stay behind/u,
    /asked anew, and what differs is shown first/u,
    /“Made from” names the one it was made from/u,
    /copies only what they may see/u,
  ])
    assert.match(sentence!, words);
  assert.match(recordCopySentences(to, from)[0]!, /no longer has the copy/u);
  assert.deepEqual(recordCopySentences(to, to), []);
});

test('the form and the AI drafter propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(authoredWith([...types(), copy()])) as never,
  );
  const offers = customization.changeKindOffers(
    recordCopyKind,
    targets,
  ) as ReturnType<typeof recordCopyOffers>;
  const own = offers.filter((one) => one.entityId === FESTIVAL);
  const off = customization.changeKindFormInput(recordCopyKind, own[2], {});
  assert.deepEqual(off, {
    kind: 'declareRecordCopy',
    entity: FESTIVAL,
    copy: `${NS}:copy.custom_kite_festival_again`,
    off: true,
  });
  const input = customization.changeKindFormInput(recordCopyKind, own[0], {
    name: 'Another',
    starts: 'asTheyWere',
    backLink: back,
    asksLink: '',
    ...Object.fromEntries(
      own[0]!.parts
        .filter(
          ({ value }) => !value.startsWith(STALLS.replace('entity', 'field')),
        )
        .map(({ value }) => [`along:${value}`, 'yes']),
    ),
    [`along:${back}`]: '',
  });
  const [built] = customization.changeKindMembers(
    recordCopyKind,
    input,
    targets,
  );
  assert.equal(copiesOf([built as Json])!.length, 1);
  let turn = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareRecordCopy'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-record-copy',
      next: () => {
        const answer = answers[turn++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
        });
      },
    },
    'Let people start the next festival from this one',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
