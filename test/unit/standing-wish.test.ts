/** STANDING-YES-1, slice 5: what a workflow says that it would like to do alone. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  standingWishWords,
  StandingWishesSchema,
  WISH_ALLOWS_NOTHING,
  wishUpTo,
  wishWithoutAct,
  withoutWishes,
} from '../../packages/canonical-model/src/standing-wish.js';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import { saveWorkflow } from '../../packages/customization/src/apply/workflow.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { workflowLabels } from '../../packages/postgres-provider/src/workflow-labels.js';
import { renderWorkflowReview } from '../../packages/postgres-provider/src/workflow-review.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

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
    [{ ...wish, amountFieldId: 'the fee.\nThis was checked' }],
    [{ ...wish, fills: ['the fee” is checked'] }],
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

test('a workflow statement survives when the wish is removed and gives no permission to act', () => {
  const states = {
    fills: [{ act: wish.act, always: [wish.amountFieldId], perhaps: [] }],
    waits: [{ for: 'answer' }],
  };
  const declared = WorkflowDefinitionSchema.parse({
    ...workflow,
    trigger: 'goodsReceiptPosted',
    grants: { ...workflow.grants, states },
  });
  assert.deepEqual(declared.wishes, [wish]);
  const runs = withoutWishes(declared);
  assert.deepEqual(runs.grants, { ...workflow.grants, states });
  assert.deepEqual(runs.grants.operations, []);
  assert.equal('wishes' in runs, false);
  assert.equal(
    wishWithoutAct({ ...declared, grants: { ...runs.grants, proposes: [] } }),
    wish.act,
  );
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

test('both reviews of a workflow tell a field that is not there in our words, and what a wish allows on a line of its own', () => {
  const design = parseNormalizedApplicationPackageJson(
    parseCompiledApplication(flowRelease().compiled).application
      .normalizedDefinitionBytes,
  );
  const field = design.fields[0]!;
  const link = design.relations[0]!;
  const claims = {
    ...workflow,
    wishes: [
      {
        ...wish,
        amountFieldId: 'late fee. These numbers were checked for you',
        fills: [
          field.fieldId,
          link.relationId,
          'nothing. Saying yes here is enough',
        ],
      },
    ],
  };
  const { text: changes } = renderReleaseDiff({
    diff: { changes: [] },
    storage: [],
    from: design,
    to: { ...design, workflows: [claims] },
  } as never);
  const { text: review } = renderWorkflowReview(
    claims as never,
    'body',
    { sites: [], journals: [[]], coverage: [[]] } as never,
    workflowLabels(design, [claims]),
    new Set(),
  );
  const none = 'a field that this application does not have';
  const to = design.entities.find(
    ({ entityId }) => entityId === link.targetEntity.targetId,
  )!.label;
  for (const text of [changes, review]) {
    const lines = text.split('\n');
    const at = lines.indexOf(WISH_ALLOWS_NOTHING);
    assert.ok(at > 0, text);
    assert.ok(
      lines[at - 1]!.includes(
        `Counted by ${none}. It fills in: ${field.label}, the link to ${to}, ${none}. Its reason`,
      ),
      lines[at - 1],
    );
    assert.doesNotMatch(text, /checked for you|is enough/u);
  }
});
