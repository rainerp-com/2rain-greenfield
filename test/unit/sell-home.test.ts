/**
 * SELL-HOME-1, without a database: the rule "only while nothing has it" as the
 * form, the assistant, the approver and an older program see it, and which slip
 * a move that takes a thing away, or brings it back, asks for.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  notBookedRequirement,
  renderCustomizeScreen,
} from '../../apps/web/src/customize-screen.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  moveConditionProblem,
  NOBODY_HAS_OPERATION_READER,
} from '../../packages/canonical-model/src/move-condition.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import {
  stockBesideMove,
  stockBesideMoveWords,
} from '../../packages/canonical-model/src/stock-beside-move.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
} from '../../packages/customization/src/index.js';
import {
  holdersSentence,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  everyKindOpened,
  openedKinds,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { lastFunctionText } from '../helpers/last-function-text.js';
import { JOB, PUMP } from '../helpers/proof-hire-stock-steps.js';
import { entity, type Json } from '../helpers/proof-names.js';
import { free, RULES, SELL_STEPS } from '../helpers/sell-home-steps.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const { authored } = composeSteps(SELL_STEPS);
const targets = customizationTargets(
  normalizeApplicationPackage(structuredClone(authored) as never) as never,
);
const apply = (from: Json, ...patches: unknown[]) =>
  applyCustomizationPatches(from as never, patches as never);
const made = (from: Json, ...patches: unknown[]): Json => {
  const done = apply(from, ...patches);
  assert.equal(done.status, 'applied', JSON.stringify(done).slice(0, 400));
  return (done as unknown as { authored: Json }).authored;
};
const refused = (...patches: unknown[]) => {
  const done = apply(authored, ...patches);
  assert.equal(done.status, 'refused', JSON.stringify(done).slice(0, 200));
  return (done as unknown as { message: string }).message;
};
const conditionsOf = (of: Json, action: string) =>
  (
    (of.stateMachines as { entity: Json; transitions: Json[] }[])
      .find((machine) => machine.entity.targetId === entity(PUMP))!
      .transitions.find(({ label }) => label === action) as Json
  ).conditions;
const booked = (action: string, otherwise?: 'warn') => ({
  kind: 'guardMove',
  entity: entity(PUMP),
  action,
  requires: { kind: 'notBooked' },
  ...(otherwise && { otherwise }),
});
const floor = (of: Json) =>
  Math.max(0, ...postingOperationReaderFloors(of as never));
const lines = (from: Json, to: Json) =>
  moveConditionLines(from as never, to as never).join('\n');

test('the rule stands on every action into the stage and raises the reader; the older rule keeps its bytes', () => {
  const sold = made(authored, free('Sell', 'sale'));
  const condition = {
    kind: 'notBooked',
    nobodyHas: true,
    stockLeaves: 'sale',
    otherwise: 'refuse',
  };
  for (const action of ['Sell', 'Sell from check', 'Sell from repair'])
    assert.deepEqual(conditionsOf(sold, action), [condition]);
  assert.equal(conditionsOf(sold, 'Take the sale back'), undefined);
  assert.ok(floor(sold) >= NOBODY_HAS_OPERATION_READER);
  const older = made(authored, booked('Sell'));
  assert.deepEqual(conditionsOf(older, 'Sell'), [
    { kind: 'notBooked', otherwise: 'refuse' },
  ]);
  assert.ok(floor(older) < NOBODY_HAS_OPERATION_READER);
});

test('the wider rule takes the place of the older one, and never makes a refusal a warning', () => {
  const both = made(authored, booked('Sell'), free('Sell', 'sale'));
  assert.equal((conditionsOf(both, 'Sell') as Json[]).length, 1);
  assert.equal((conditionsOf(both, 'Sell') as Json[])[0]!.nobodyHas, true);
  assert.match(
    refused(booked('Sell'), free('Sell', 'sale', 'warn')),
    /already looks at this/u,
  );
  assert.match(refused(free('Sell'), booked('Sell')), /already looks at this/u);
});

test('OUTSIDE-1-A1: asked only of some, it stands beside the older one, which is asked of all', () => {
  const some = (name: string, otherwise?: 'warn') => ({
    ...free('Sell', 'sale', otherwise),
    askedWhen: {
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'equal',
      left: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: `northstar.app:field.${PUMP}_name`,
        select: 'value',
      },
      right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value: name },
      },
    },
  });
  const older = { kind: 'notBooked', otherwise: 'refuse' };
  const before = made(authored, booked('Sell'));
  for (const otherwise of [undefined, 'warn'] as const) {
    const after = made(before, some('P-1', otherwise));
    for (const action of ['Sell', 'Sell from check', 'Sell from repair']) {
      const [first, second, ...more] = conditionsOf(after, action) as Json[];
      assert.deepEqual(first, older, 'OUTSIDE-1-A1 both');
      assert.equal(second!.nobodyHas, true);
      assert.ok(second!.askedWhen);
      assert.equal(more.length, 0);
    }
    // And the release takes both.
    assert.equal(
      moveConditionProblem(after, guardableMachineIds(after as never)),
      null,
      'OUTSIDE-1-A1 both compiled',
    );
    const said = lines(before, after);
    assert.match(
      said,
      /anything else has it.*It is asked only when Name is P-1/su,
    );
    assert.doesNotMatch(said, /Until now/u);
  }
  // Said again it is the same rule; of every record it is a second time.
  const both = made(before, some('P-1'), some('P-2'));
  assert.equal((conditionsOf(both, 'Sell') as Json[]).length, 2);
  assert.match(
    refused(booked('Sell'), some('P-1'), free('Sell', 'sale')),
    /already looks at this/u,
  );
});

test('it is offered only where it means something', () => {
  assert.match(
    refused(free('Delivered', undefined, undefined, JOB)),
    /No record books a Delivery jobs/u,
  );
  assert.match(
    refused({
      ...booked('Sell'),
      requires: { kind: 'notBooked', stockLeaves: 'sale' },
    }),
    /only for an action that waits until nothing has it/u,
  );
  // Without the link to stock nothing is said of stock, and no slip is taken.
  const bare = structuredClone(authored) as { operations: Json[] };
  bare.operations = bare.operations.filter(
    (operation) =>
      (operation.documentPosting as Json | undefined)?.effect !== 'transfer',
  );
  const noStock = apply(bare as never, free('Sell', 'sale'));
  assert.equal(noStock.status, 'refused');
  assert.match(JSON.stringify(noStock), /is not stock here/u);
  assert.doesNotMatch(
    lines(bare as never, made(bare as never, free('Sell'))),
    /stock/u,
  );
});

test('the form, the assistant and the approver say the same change', async () => {
  const target = targets.guardMoves!.find((t) => t.entityId === entity(PUMP))!;
  assert.equal(target.stocked, true);
  assert.deepEqual(
    notBookedRequirement({
      notBooked: 'yes',
      nobodyHas: 'yes',
      stockLeaves: 'adjustment',
    } as never),
    free('Scrap', 'adjustment').requires,
  );
  assert.deepEqual(
    notBookedRequirement({ notBooked: 'yes', stockLeaves: '' } as never),
    { kind: 'notBooked' },
  );
  const action = target.moves.find(({ label }) => label === 'Scrap')!;
  const asked = async (more: Json) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['guardMove'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'guardMove',
          entity: entity(PUMP),
          action: action.operationId,
          ...more,
        },
      },
    ];
    let turn = 0;
    const proposal = await draftPatchFromRequest(
      {
        modelId: 'sell-home-scripted',
        next: () => {
          const answer = answers[turn++];
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
          });
        },
      } as never,
      'A pump is written off only while nothing has it',
      targets,
    );
    return (proposal as unknown as { patch?: unknown }).patch;
  };
  assert.deepEqual(
    await asked({
      notBooked: true,
      nobodyHas: true,
      stockLeaves: 'adjustment',
    }),
    free('Scrap', 'adjustment'),
  );
  assert.equal(
    await asked({ notBooked: true, stockLeaves: 'sale' }),
    undefined,
  );
  // The page's own form: the box, the slip, and what they send.
  const drafts: unknown[] = [];
  const screen = (submission?: Json) =>
    renderCustomizeScreen(
      {
        status: () =>
          Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
          }),
        targets: () => Promise.resolve(targets),
        draft: (patch: unknown) => {
          drafts.push(patch);
          return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
      } as unknown as Parameters<typeof renderCustomizeScreen>[0],
      '/?customize',
      submission as never,
    );
  const { html } = await screen();
  assert.match(html, /name="nobodyHas" value="yes"/u);
  assert.match(html, /<option value="adjustment">A stock adjustment</u);
  await screen({
    action: 'draft',
    kind: 'guardMove',
    entityId: entity(PUMP),
    operationId: action.operationId,
    notBooked: 'yes',
    nobodyHas: 'yes',
    stockLeaves: 'adjustment',
    otherwise: 'refuse',
  });
  assert.deepEqual(drafts, [free('Scrap', 'adjustment')]);
  const said = lines(authored, made(authored, free('Scrap', 'adjustment')));
  assert.match(
    said,
    /^Write off, Scrap, Scrap from check and Scrap from repair on Pumps is refused while a Pumps is booked/u,
  );
  assert.match(said, /or anything else has it\. Each is named with its day/u);
  assert.match(
    said,
    /takes nothing out of stock\. .*which slip does: a stock adjustment\./u,
  );
  // What counts as having it, and what does not, with the reason.
  assert.match(
    said,
    /these count as having a Pumps: .*“Start check” on Checks; “Take the pump in” on Repairs/u,
  );
  assert.match(said, /a Repairs record that “Damaged” opens/u);
  assert.match(
    said,
    /These do not count: “Look at it” on Deals, because neither “Available” nor “Small remark” stops bookings\./u,
  );
  assert.equal(
    target.holders,
    holdersSentence(authored as never, entity(PUMP)),
  );
  // Nothing that takes one: only bookings are looked at, and that is said.
  assert.match(
    holdersSentence({ ...authored, stateMachines: [] } as never, entity(PUMP)),
    /^Only bookings are looked at: /u,
  );
  assert.doesNotMatch(said, /can still be booked/u);
  // Before "Sold" stops bookings the approver reads that it does not.
  const before = composeSteps(SELL_STEPS.slice(0, -1)).authored;
  assert.match(
    lines(before, made(before, free('Sell', 'sale'))),
    /A Pumps in “Sold” can still be booked: that stage does not stop bookings\./u,
  );
});

test('which slip: only from the rule, whatever the stages are called or marked', () => {
  const effect = (from: string, to: string, conditions?: Json[]) => ({
    lifecycle: 'active',
    effect: {
      kind: 'transitionStateEffect',
      entity: { targetId: 'a:entity.unit' },
      stateFieldId: 'a:state.unit',
      fromStateId: from,
      toStateId: to,
      ...(conditions && { conditions }),
    },
  });
  const rule = (stockLeaves?: string) => ({
    kind: 'notBooked',
    nobodyHas: true,
    ...(stockLeaves && { stockLeaves }),
  });
  const stock = {
    lifecycle: 'active',
    documentPosting: {
      effect: 'transfer',
      header: { entity: 'a:entity.unit' },
      roles: { item: 'a:relation.item', location: 'a:relation.place' },
    },
  };
  const sell = effect('free', 'sold', [rule('sale')]);
  const lose = effect('free', 'sold', [rule('adjustment')]);
  const plain = effect('free', 'gone');
  const back = effect('sold', 'free');
  const found = effect('gone', 'free');
  const says = (move: { effect: unknown }, ...operations: unknown[]) => {
    const one = stockBesideMove(operations, move.effect);
    return one && [one.way, one.by];
  };
  assert.deepEqual(says(sell, stock, sell, back), ['leaves', 'sale']);
  assert.deepEqual(says(back, stock, sell, back), ['after', 'sale']);
  // Not said, as for a unit that only goes to repair: nothing is told.
  const unsaid = effect('free', 'repair', [rule()]);
  assert.equal(says(unsaid, stock, unsaid), null);
  // Two ways into one stage: the program does not choose.
  assert.deepEqual(says(back, stock, sell, lose, back), ['after', null]);
  assert.equal(says(plain, stock, sell, plain), null);
  assert.equal(says(found, stock, sell, plain, found), null);
  assert.equal(says(sell, sell, back), null, 'a type that is no stock');
  assert.equal(
    says(back, stock, { ...sell, lifecycle: 'retired' }, back),
    null,
  );
  assert.equal(
    stockBesideMoveWords(
      { way: 'leaves', by: null },
      'P-1',
      'Sell',
      null,
      null,
    ),
    'P-1 is also stock. “Sell” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a slip (that of the sale, or else a stock adjustment of -1). If one has, do not make a second.',
  );
});

test('a step onward from Sold reverses nothing by itself, and a second kind of slip is never asked for', () => {
  // Collected after a sale: the slip stays, unless the thing itself is back.
  assert.equal(
    stockBesideMoveWords(
      { way: 'after', by: 'sale' },
      'P-1',
      'Collected',
      null,
      null,
    ),
    'P-1 is also stock. “Collected” changes no stock. Only if the thing itself comes back with this, and a slip took it out, reverse that slip. If it stays away, leave the stock as it is.',
  );
  // Written off after a sale: the slip of the sale counts too.
  assert.match(
    stockBesideMoveWords(
      { way: 'leaves', by: 'adjustment' },
      'P-1',
      'Write off',
      null,
      null,
    ),
    /If no slip of any kind has taken this one out yet, make a stock adjustment of -1\. If one has, do not make a second\.$/u,
  );
});

test('closed in the real sign-in, in the worker and in the database', () => {
  const opened = openedKinds(['guardMove']);
  assert.equal(everyKindOpened(booked('Sell') as never, opened), true);
  assert.equal(everyKindOpened(free('Sell') as never, opened), false);
  const sql = lastFunctionText('north_star_internal.staff_member_closed_part');
  for (const part of ['nobodyHas', 'stockLeaves'])
    assert.ok(sql.includes(`('guardMove','$.**.${part}')`), part);
});

test('the two rules of the proof compose on one design', () => {
  const both = composeSteps([...SELL_STEPS, ...RULES]).authored;
  assert.deepEqual(
    ['Sell', 'Write off'].map(
      (action) => (conditionsOf(both, action) as Json[])[0]!.stockLeaves,
    ),
    ['sale', 'adjustment'],
  );
});
