/** STANDING-YES-1, slice 5: what a workflow says that it would like to do alone. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  standingWishWords,
  StandingWishesSchema,
  wishUpTo,
  wishWithoutAct,
  withoutWishes,
} from '../../packages/canonical-model/src/standing-wish.js';
import { saveWorkflow } from '../../packages/customization/src/apply/workflow.js';

const wish = {
  act: 'northstar.app:operation.settle',
  because: 'It is the same fee every time.',
  aDay: 20,
  amountFieldId: 'northstar.app:field.fee',
  mostOne: '200.00',
  mostDay: '1500.00',
  currency: 'CAD',
} as const;
const workflow = {
  schemaVersion: 'v6',
  workflowId: 'late-fees',
  trigger: 'physical-inventory-receipt-posted',
  bodyDigest: 'a'.repeat(64),
  grants: { operations: [], queries: [], proposes: [wish.act] },
  wishes: [wish],
};

test('a wish is about an act that the program may prepare, once, and in one line', () => {
  assert.deepEqual(StandingWishesSchema.parse([wish]), [wish]);
  for (const wrong of [
    [],
    [wish, wish],
    [{ ...wish, because: 'two\nlines' }],
    [{ ...wish, because: ' ' }],
    // Nothing that closes our quotation marks, or turns what is read after them.
    ...['“', '”', '"', '„', '«', '\u202e', '\u2028', '\u200b'].flatMap(
      (mark) => [
        [{ ...wish, because: `Every time.${mark} We checked it.` }],
        [{ ...wish, unit: `EA${mark}` }],
      ],
    ),
    [{ ...wish, mostOne: '-1' }],
    [{ ...wish, aDay: 0 }],
    [{ ...wish, holder: 'somebody' }],
  ])
    assert.equal(StandingWishesSchema.safeParse(wrong).success, false);
  assert.equal(wishWithoutAct(workflow), null);
  assert.equal(
    wishWithoutAct({ ...workflow, grants: { proposes: [] } }),
    wish.act,
  );
});

test('Customize refuses a wish about an act that the workflow does not propose', () => {
  const save = (one: object) => {
    const authored = {};
    const refused = saveWorkflow(authored, {
      kind: 'saveWorkflow',
      workflow: one,
    } as never);
    return { authored, refused };
  };
  assert.equal(save(workflow).refused, null);
  assert.deepEqual(save(workflow).authored, { workflows: [workflow] });
  const { authored, refused } = save({
    ...workflow,
    grants: { operations: [], queries: [] },
  });
  assert.match(JSON.stringify(refused), /does not propose it/u);
  assert.deepEqual(authored, {});
});

test('it is told in words, and is no part of what runs', () => {
  assert.equal(
    standingWishWords(wish, () => 'Fee'),
    'Up to 20 a day, 200.00 each, 1500.00 a day in all (CAD). Counted by Fee. Its reason: “It is the same fee every time.”.',
  );
  assert.match(
    standingWishWords(
      {
        ...wish,
        amountFieldId: undefined,
        currency: undefined,
        unit: 'EA',
      } as never,
      () => '',
    ),
    /^Up to 20 a day, 200\.00 each, 1500\.00 a day in all\. Its unit: “EA”\. Its reason/u,
  );
  const goods = { ...wish, currency: undefined, unit: 'EA' } as never;
  assert.match(wishUpTo(goods, ['EA', 'KG']), / a day in all \(EA\)$/u);
  assert.match(wishUpTo(goods, ['KG']), /in a unit that no goods here/u);
  assert.equal('wishes' in withoutWishes(workflow), false);
  assert.equal(withoutWishes(workflow).workflowId, 'late-fees');
});
