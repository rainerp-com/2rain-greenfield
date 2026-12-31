/**
 * ASKED-SHORT-1 without a database: a company chooses of which of its own types
 * the asks are kept, for whom and what they were worth; a design without it keeps
 * its bytes; and a press is listened to without being changed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKED_SHORT_OPERATION_READER,
  bindAskedShort,
} from '../../packages/canonical-model/src/asked-short.js';
import {
  ASKED_SHORT as A,
  ASKED_SHORT_SOURCE,
} from '../../packages/canonical-model/src/asked-short-source.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  changeHistoryKind,
  changeHistoryOffers,
  changeHistorySentences,
} from '../../packages/customization/src/change-kinds/declare-change-history.js';
import * as customization from '../../packages/customization/src/index.js';
import { partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  hearingShort,
  toldShort,
  type AskedShort,
} from '../../packages/runtime/src/asked-short.js';
import {
  EVENING,
  GROUP,
  KEEP,
  keepAsks,
  ROOM,
  SCHOOL_STEPS,
} from '../helpers/asked-short-world.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const FEE = field(`${EVENING}_fee`);
const FOR = relation(`${EVENING}_group`);
const school = composeSteps(SCHOOL_STEPS).authored as Json;
const change = (member: unknown, from: Json = school) => {
  const parsed = customization.parseCustomizationPatch(member);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return customization.applyCustomizationPatches(from, [parsed.patch]) as
    | { status: 'applied'; authored: Json }
    | { status: 'refused'; code: string; message: string };
};
const applied = (member: unknown, from?: Json) => {
  const done = change(member, from);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  return done.authored;
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;
const keep = KEEP.draft(school) as Json;

test('it is chosen, changed and taken off again, and leaves no trace', () => {
  const on = applied(keep);
  assert.deepEqual(on.askedShort, [
    { entityId: entity(EVENING), relationId: FOR, worthFieldId: FEE },
  ]);
  const { askedShort: _, ...rest } = on;
  void _;
  for (const part of [
    'permissions',
    'operations',
    'fields',
    'surfaces',
    'queries',
  ])
    assert.deepEqual(rest[part], school[part], `${part} were written`);
  const plain = applied(keepAsks(entity(EVENING)), on);
  assert.deepEqual(plain.askedShort, [{ entityId: entity(EVENING) }]);
  assert.deepEqual(applied(keepAsks(entity(EVENING), {}, false), on), rest);
  const floors = (design: Json) => postingOperationReaderFloors(normal(design));
  assert.ok(!floors(school).includes(ASKED_SHORT_OPERATION_READER));
  assert.ok(floors(on).includes(ASKED_SHORT_OPERATION_READER));
  assert.deepEqual(bindAskedShort(on), [
    {
      entityId: entity(EVENING),
      forWhom: { relationId: FOR, entityId: entity(GROUP) },
      worth: { fieldId: FEE, currency: { code: 'CAD' } },
    },
  ]);
});

test('lines that take stock offer an amount of a line, never one of the record', () => {
  const money = (of: string, label: string) => ({
    kind: 'addField',
    entity: of,
    field: { label, type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  });
  const of = ent('repair_order');
  const amount = fld('repair_order_lines_amount');
  const total = fld('repair_order_total');
  const made = applyChain([
    hostChange(),
    money(of, 'Total'),
    money(ent('repair_order_lines'), 'Amount'),
    lineStockMember(),
  ]);
  assert.ok(made.status === 'applied', JSON.stringify(made));
  const shop = made.authored as Json;
  const offer = changeHistoryOffers(shop).find((one) => one.of)!;
  assert.deepEqual(offer.worths, [
    { id: amount, label: 'Lines: Amount', ofLine: true },
  ]);
  // The amount of a line may be the price of one: a person says it.
  const worth = changeHistoryKind.builder.fields!.find(
    ({ name }) => name === 'worth',
  )!;
  assert.deepEqual([worth.now!(offer), worth.shown!(offer)], ['', true]);
  const whole = change(keepAsks(of, { worth: total }), shop);
  assert.ok(whole.status === 'refused', 'the total of a job was taken');
  assert.match(whole.message, /an amount of such a line/u);
  const on = applied(keepAsks(of, { worth: amount }), shop);
  assert.deepEqual(bindAskedShort(on)[0]!.worth, {
    fieldId: amount,
    currency: { code: 'CAD' },
    line: {
      entityId: ent('repair_order_lines'),
      parent: rel('repair_order_lines_parent'),
      thing: rel('repair_order_lines_item'),
      quantityFieldId: fld('repair_order_lines_qty'),
    },
  });
  assert.match(
    changeHistorySentences(shop, on).join(),
    /the amount of the whole line that takes the thing, once for each thing/u,
  );
});

test('what cannot be is refused in words', () => {
  const on = applied(keep);
  for (const [member, from, why] of [
    // A room is asked for; it asks for nothing.
    [keepAsks(entity(ROOM)), school, /books something or takes stock/u],
    [
      keepAsks(entity(EVENING), { forWhom: relation(`${EVENING}_nobody`) }),
      school,
      /says for whom/u,
    ],
    [
      keepAsks(entity(EVENING), { worth: field(`${EVENING}_name`) }),
      school,
      /an amount of money/u,
    ],
    [keep, on, /kept like this already/u],
    [keepAsks(entity(EVENING), {}, false), school, /nothing to take off/u],
    [
      {
        kind: 'declareChangeHistory',
        entity: entity(EVENING),
        show: true,
        worth: FEE,
      },
      school,
      /only of what was asked for/u,
    ],
  ] as const) {
    const done = change(member, from);
    assert.ok(done.status === 'refused', JSON.stringify(member));
    assert.equal(done.code, 'CUSTOMIZE_CHANGE_HISTORY_INVALID');
    assert.match(done.message, why);
  }
});

test('Customize offers it, asks for whom and what it was worth, and says it', () => {
  const offers = changeHistoryOffers(school).filter(({ of }) => of);
  assert.deepEqual(offers, [
    {
      entityId: entity(EVENING),
      label: 'Evenings',
      shown: false,
      of: 'askedShort',
      forWhom: [{ id: FOR, label: 'Groups' }],
      worths: [{ id: FEE, label: 'Fee' }],
    },
  ]);
  const [offer] = offers;
  const { builder } = changeHistoryKind;
  assert.deepEqual(
    builder.offerInput!(offer),
    keepAsks(entity(EVENING), {}) && {
      entity: entity(EVENING),
      show: true,
      of: 'askedShort',
    },
  );
  assert.deepEqual(
    builder.fields!.map((one) => [
      one.name,
      one.now!(offer),
      one.shown!(offer),
    ]),
    [
      ['forWhom', FOR, true],
      ['worth', FEE, true],
    ],
  );
  const on = applied(keep);
  const [said] = changeHistorySentences(school, on);
  assert.match(
    said!,
    /for whom by “Groups”, and what it would have been worth by “Fee”/u,
  );
  assert.match(said!, /the amount of one record stands on one ask only/u);
  assert.match(said!, /It books and changes nothing, and nobody gets a right/u);
  assert.match(changeHistorySentences(on, school).join(), /no longer kept/u);
  assert.deepEqual(changeHistorySentences(on, on), []);
});

test('it is closed in the real sign-in, alone and inside a set', () => {
  const nothing = new Set<string>();
  assert.ok(partWaits({ patches: [keep] }, nothing), 'open inside a set');
  assert.ok(
    !partWaits(
      {
        patches: [
          { kind: 'declareChangeHistory', entity: entity(EVENING), show: true },
        ],
      },
      nothing,
    ),
  );
});

test('the source is there only where it was chosen, and says only what there is', () => {
  assert.ok(!engineCatalogue(school).sources.has(ASKED_SHORT_SOURCE));
  const { sources, problems } = engineCatalogue(applied(keep));
  assert.deepEqual(problems, []);
  const has = (id: string) =>
    sources
      .get(ASKED_SHORT_SOURCE)!
      .columns.some(({ columnId }) => columnId === id);
  assert.ok(has(A.worth) && has(A.forWhom) && !has(A.where));
  const plain = engineCatalogue(applied(keepAsks(entity(EVENING))));
  const columns = plain.sources
    .get(ASKED_SHORT_SOURCE)!
    .columns.map(({ columnId }) => columnId);
  assert.ok(!columns.includes(A.worth) && !columns.includes(A.forWhom));
});

const ask: AskedShort = {
  asking: { entityId: 'a.b:entity.job', recordId: '1' },
  thing: { entityId: 'a.b:entity.part', recordId: '2' },
  asked: '5',
  short: '2',
};
const heard = async (press: () => Promise<unknown>) => {
  const all: AskedShort[] = [];
  const ended = await hearingShort(press, (asks) => all.push(...asks)).then(
    () => 'done',
    (error: unknown) => String(error),
  );
  return { all, ended };
};

test('a refused press is heard, and the refusal passes as it is', async () => {
  const refusal = new Error('only 3 are there');
  assert.deepEqual(await heard(() => Promise.reject(toldShort(refusal, ask))), {
    all: [ask],
    ended: 'Error: only 3 are there',
  });
  // Wrapped on its way out, it is the same refusal.
  assert.deepEqual(
    (
      await heard(() =>
        Promise.reject(
          new Error('refused', { cause: toldShort(refusal, ask) }),
        ),
      )
    ).all,
    [ask],
  );
  const failing = hearingShort(
    () => Promise.reject(toldShort(refusal, ask)),
    () => {
      throw new Error('keeping failed');
    },
  );
  await assert.rejects(failing, refusal, 'the person read another refusal');
});

test('what a press got over, or did not end for, is no ask', async () => {
  const got = await heard(async () => {
    toldShort(new Error('only 3 are there'), ask);
    return Promise.resolve();
  });
  assert.deepEqual(got, { all: [], ended: 'done' });
  const other = await heard(() => {
    toldShort(new Error('only 3 are there'), ask);
    return Promise.reject(new Error('the month is closed'));
  });
  assert.deepEqual(
    other.all,
    [],
    'a press that ended for something else was kept',
  );
  // Nobody listens: a preview, a rehearsal.
  assert.equal(toldShort(new Error('x'), ask).message, 'x');
});

test('a press inside another one is told once, by the outer one', async () => {
  const inner: AskedShort[] = [];
  const { all } = await heard(() =>
    hearingShort(
      () => Promise.reject(toldShort(new Error('none'), ask)),
      (asks) => inner.push(...asks),
    ),
  );
  assert.deepEqual([inner.length, all.length], [0, 1]);
});
