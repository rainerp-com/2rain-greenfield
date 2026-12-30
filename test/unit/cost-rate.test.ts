/**
 * COST-RATE-1 in Customize, on record types no code names: a rate may name any
 * field of the hour's record or of one it links to, the page asks it, and an
 * owner reads what becomes of the hours before such a field goes away.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledRateAsks,
  RATE_ANY_FIELD_OPERATION_READER,
  rateAskLabel,
  rateAsksOf,
  rateAskWords,
  withRateAsks,
} from '../../packages/canonical-model/src/rate-asks.js';
import { roleReadsProblem } from '../../packages/canonical-model/src/role-reads.js';
import {
  applyCustomizationPatches,
  rateAskLossSentences,
} from '../../packages/customization/src/index.js';
import { labourCostOffers } from '../../packages/customization/src/change-kinds/declare-labour-cost.js';
import { timeClockSentence } from '../../packages/runtime/src/time-words.js';
import {
  BATCH,
  BY,
  costRateAuthored,
  entity,
  field,
  KILN,
  link,
  LOAD,
  MIX,
  ofKiln,
  option,
  personRates,
  ratesOf,
  SIZE,
  WORK,
} from '../helpers/cost-rate-fixture.js';

type Row = Record<string, unknown>;
const none = costRateAuthored([]);
const plain = costRateAuthored([LOAD, BATCH, MIX].map(personRates));
const wide = costRateAuthored();
const pageOf = (authored: Row, type: string) =>
  (authored.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === `northstar.app:surface.${type}_detail`,
  )!;
const asked = (authored: Row, type: string) =>
  (
    (withRateAsks(authored, pageOf(authored, type).composition) as Row)
      .actions as Row[]
  ).find(({ actionId }) => String(actionId).endsWith('_set_rate'));
const bound = (type: string) =>
  compiledRateAsks(wide.authored, {
    entityId: entity(type),
    by: [...rateAsksOf(wide.authored, entity(type))!],
  }).by;
const after = (patch: unknown, from = wide) =>
  applyCustomizationPatches(from.base, [
    ...from.patches,
    patch as never,
  ]) as unknown as { status: string; message?: string; authored: Row };

test('the page asks each thing a rate may name, one link away too, in the words of the design', () => {
  const task = asked(wide.authored, BATCH)!;
  assert.deepEqual(
    (task.inputs as Row[])
      .slice(4)
      .map(({ label, presentation }) => [
        label,
        (presentation as { options?: Row[] } | undefined)?.options?.map(
          ({ value, label: name }) => [value, name],
        ),
      ]),
    [
      ['Only for this Litres (empty: for every one)', undefined],
      [
        'Only for this Toxic (empty: for every one)',
        [
          ['true', 'Yes'],
          ['false', 'No'],
        ],
      ],
      [
        'Only for this Kiln: Shed (never a person’s name; empty: for every one)',
        undefined,
      ],
    ],
  );
  assert.deepEqual(
    ((task.steps as Row[])[0]!.bindings as { path: string[] }[])
      .map(({ path }) => path[1])
      .filter((name) => name?.startsWith('about:')),
    BY[BATCH].map((key) => `about:${key}`),
  );
  assert.equal(rateAskLabel('x'.repeat(400), 'text').length, 240);
});

test('one link away a rate asks the right to read that type, and is a person’s where it leads to one', () => {
  assert.deepEqual(
    bound(MIX).map(({ through, readPermission, person, kind }) => [
      through,
      readPermission,
      person === true,
      kind,
    ]),
    [
      [
        link(MIX, 'kiln'),
        `northstar.app:permission.${KILN}_read`,
        false,
        'day',
      ],
      [
        link(MIX, 'kiln'),
        `northstar.app:permission.${KILN}_read`,
        true,
        'link',
      ],
    ],
  );
  // Whatever a rate names of a record that is a person, is that person's.
  const { work } = labourCostOffers(wide.authored).find(
    ({ entityId }) => entityId === entity(LOAD),
  )!;
  assert.ok(
    work.some(({ id, label }) => id === SIZE && label === 'Kiln: Size'),
  );
});

test('a company without it has the pages of before; taken off and put back, they are the same again', () => {
  const floors = (design: Row) =>
    postingOperationReaderFloors(normalizeApplicationPackage(design) as never);
  assert.ok(floors(wide.authored).includes(RATE_ANY_FIELD_OPERATION_READER));
  assert.ok(!floors(plain.authored).includes(RATE_ANY_FIELD_OPERATION_READER));
  assert.equal(asked(none.authored, LOAD), undefined);
  let design = wide;
  for (const type of [LOAD, BATCH, MIX]) {
    const off = after(personRates(type), design);
    assert.equal(off.status, 'applied', JSON.stringify(off));
    assert.deepEqual(
      asked(off.authored, type),
      asked(plain.authored, type),
      `${type} still asks what was taken off`,
    );
    design = {
      ...design,
      patches: [...design.patches, personRates(type) as never],
      authored: off.authored,
    };
  }
  assert.ok(!floors(design.authored).includes(RATE_ANY_FIELD_OPERATION_READER));
  const on = after(ratesOf(LOAD), design);
  assert.equal(on.status, 'applied', JSON.stringify(on));
  assert.deepEqual(asked(on.authored, LOAD), asked(wide.authored, LOAD));
});

test('before something a rate may name goes away, the owner reads what becomes of the hours', () => {
  assert.deepEqual(rateAskLossSentences(wide.authored, wide.authored), []);
  assert.deepEqual(rateAskLossSentences(none.authored, wide.authored), []);
  const narrowed = after({ ...ratesOf(LOAD), by: [WORK] });
  assert.deepEqual(rateAskLossSentences(wide.authored, narrowed.authored), [
    'No new pay rate of Kiln loads can name “Kiln: Size” and “Kiln”. Rates that name it stay and go on counting; a closer one takes the place of one of them.',
  ]);
  const gone = structuredClone(wide.authored);
  gone.fields = (gone.fields as Row[]).filter(
    ({ fieldId }) => fieldId !== field(KILN, 'size'),
  );
  const [said, ...others] = rateAskLossSentences(wide.authored, gone);
  assert.deepEqual(others, []);
  assert.match(said!, /“Kiln: Size”, which goes away/u);
  assert.match(said!, /go to the next closest rate, or are named as without/u);
});

test('a field a rate names cannot be hidden from a role, one link away either', () => {
  const hides = (design: Row, type: string, name: string) =>
    roleReadsProblem({
      ...design,
      roleReads: [
        {
          roleKey: 'mechanic-driver',
          entityId: entity(type),
          hiddenFieldIds: [field(type, name)],
        },
      ],
    })?.rule ?? null;
  assert.equal(hides(plain.authored, KILN, 'size'), null);
  assert.equal(hides(plain.authored, BATCH, 'litres'), null);
  assert.match(hides(wide.authored, KILN, 'size')!, /Size/u);
  assert.match(hides(wide.authored, BATCH, 'litres')!, /Litres/u);
});

test('a refusal names the other rate, never its amount, and nothing its reader may not read', () => {
  const by = bound(LOAD);
  const words = rateAskWords(by, {
    [WORK]: option(LOAD, 'work', 'firing'),
    [SIZE]: option(KILN, 'size', 'large'),
    [link(LOAD, 'kiln')]: '6b0f2c52-0b3f-4b1a-9d0e-0a5ff3a3c001',
  });
  assert.equal(words, 'Work: Firing and Kiln: Size: Large and one Kiln');
  assert.equal(
    rateAskWords(by, { [SIZE]: null }),
    'something not shown to you',
  );
  assert.equal(
    rateAskWords(bound(BATCH), {
      [field(BATCH, 'toxic')]: 'true',
      [ofKiln(BATCH, 'shed')]: 'n 2',
    }),
    'Toxic: Yes and Kiln: Shed: n 2',
  );
  const said = (closer: boolean) =>
    timeClockSentence('timeClock.rateTied', {
      name: null,
      payRate: true,
      tied: { from: '2031-05-01', words, closer },
    });
  assert.match(
    said(true),
    /as close as the rate from 2031-05-01 for Work: Fi/u,
  );
  assert.match(said(true), /First add a rate that names both/u);
  assert.match(said(false), /No rate can name both here/u);
});
