/**
 * STEPS-1, review round 1: the lists a design may not hold because they could
 * never finish, said the same by the compiler, the form and the assistant; the
 * keys a list takes, in one order; and what the pages say of a whole list.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  compiledLinkedSteps,
  stepListProblem,
  type ListedStepFacts,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  draftLinkedStep,
  linkedStepRemovals,
  linkedStepTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  linkedStepRemovalSentence,
  listedForAssistant,
} from '../../packages/customization/src/linked-step.js';
import { stepKeyTexts } from '../../packages/postgres-provider/src/step-locks.js';
import { linkedStepWhere } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { stepRequestId } from '../../packages/runtime/src/step-actions.js';
import { recordApprovalSteps } from '../../apps/web/src/approval-linked-step.js';
import { linkedStepBase } from '../helpers/linked-step-fixture.js';
import {
  buttonOf,
  edge,
  edgesBefore,
  ORDER,
  step,
} from '../helpers/step-edges-fixture.js';
import {
  applyChain,
  ent,
  hostChange,
  op,
  rel,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
let built: Row | undefined;
const before = () => (built ??= edgesBefore(linkedStepBase()));
const clock = (verb: string) =>
  String(
    (before().operations as Row[]).find(
      (operation) =>
        (operation.timeClock as Row | undefined)?.operation === verb,
    )!.operationId,
  );
const authoredWith = (from: Row, steps: readonly CustomizationPatch[]): Row => {
  const result = applyCustomizationPatches(from, steps);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as { authored: Row }).authored;
};
/** What the compiler, and what the form and the assistant, say of a list. */
const said = (from: Row, steps: readonly CustomizationPatch[]) => {
  const compiler = compiledLinkedSteps(authoredWith(from, steps) as never)
    .problem?.rule;
  const last = steps.at(-1)! as unknown as Row;
  let form: string | undefined;
  try {
    draftLinkedStep(
      linkedStepTargets(authoredWith(from, steps.slice(0, -1))),
      last,
    );
  } catch (error) {
    form = (error as Error).message;
  }
  return [compiler, form];
};
const SWAP = edge.entity('swap');
const [FIRST, SECOND] = [
  edge.rel('swap_first_job'),
  edge.rel('swap_second_job'),
];
const onSwap = (operation: string, link: string) =>
  step(SWAP, 'Complete', operation, link);

test('a person is clocked in on one record at a time: other lists are refused in the design, by one sentence everywhere', () => {
  const [clockIn, clockOut] = [clock('clockIn'), clock('clockOut')];
  const twice = said(before(), [
    onSwap(clockIn, FIRST),
    onSwap(clockIn, SECOND),
  ]);
  assert.match(
    String(twice[0]),
    /clocks the person in only once/u,
    'a list that can never finish is accepted',
  );
  assert.equal(twice[1], twice[0]);
  const inThenOut = said(before(), [
    onSwap(clockIn, FIRST),
    onSwap(clockOut, FIRST),
  ]);
  assert.match(
    String(inThenOut[0]),
    /out before it clocks them in, not after/u,
  );
  assert.equal(inThenOut[1], inThenOut[0]);
  const outTwice = said(before(), [
    onSwap(clockOut, FIRST),
    onSwap(clockOut, SECOND),
  ]);
  assert.match(String(outTwice[0]), /clocks the person out only once/u);
  // “Clock out of one job, clock in on the other” stays allowed.
  assert.deepEqual(
    said(before(), [onSwap(clockOut, FIRST), onSwap(clockIn, SECOND)]),
    [undefined, undefined],
  );
});

test('a button is not a step where the list has moved the linked record out of its stages', () => {
  const REPAIR = ent('repair_order');
  const VISIT = ent('visit');
  // The slip's button works in Open only.
  const world = applyChain([
    hostChange(),
    lineStockMember(
      { noun: 'parts' },
      {
        take: {
          when: 'button',
          inStates: ['northstar.app:state.custom_repair_order_open'],
        },
      },
    ),
    {
      kind: 'addRecordType',
      label: 'Visit',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: VISIT, label: 'Job', target: REPAIR },
    { kind: 'addLink', entity: VISIT, label: 'Next job', target: REPAIR },
    {
      kind: 'declareLifecycle',
      entity: VISIT,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Started' }],
      transitions: [{ from: 'Planned', to: 'Started', label: 'Start' }],
    },
  ]);
  assert.equal(world.status, 'applied', JSON.stringify(world).slice(0, 600));
  const from = (world as { authored: Row }).authored;
  const TAKE = op('repair_order_lines_stock_draft_take');
  const used = op('repair_order_action_parts_used');
  const list = (slipOn: string) => [
    step(VISIT, 'Start', used, rel('visit_job')),
    step(VISIT, 'Start', TAKE, slipOn),
  ];
  const same = said(from, list(rel('visit_job')));
  assert.match(
    String(same[0]),
    /does not work in the stage this list moves the linked record to\. Take that move or this step off the list, or do this step from an action of the linked record\.$/u,
    'a slip that can never be made is accepted',
  );
  assert.equal(same[1], same[0]);
  assert.deepEqual(said(from, list(rel('visit_next_job'))), [
    undefined,
    undefined,
  ]);
});

test('the rule of a list, on every short list, against a plain run of it', () => {
  // A truth of its own: play the list on two linked records and one clock.
  const kinds = {
    move: { family: 'move', leadsTo: 'b' },
    slip: { family: 'action', acts: 'makeSlip', stateIds: ['a'] },
    slipB: { family: 'action', acts: 'makeSlip', stateIds: ['b'] },
    clockIn: { family: 'action', acts: 'clockIn' },
    clockOut: { family: 'action', acts: 'clockOut' },
  } as const;
  const steps = Object.entries(kinds).flatMap(([name, facts]) =>
    ['one', 'two'].map((link): ListedStepFacts & { readonly name: string } => ({
      ...facts,
      name,
      link,
      operation: name,
    })),
  );
  const finishes = (list: readonly (typeof steps)[number][]) => {
    // It is enough that ONE state of the world lets every step run.
    for (const [one, two] of ['aa', 'ab', 'ba', 'bb'] as const)
      for (const openOn of [null, 'one', 'two']) {
        const stage: Record<string, string> = { one: one!, two: two! };
        let open: string | null = openOn;
        const ran = list.every(({ name, link, stateIds }) => {
          if (name === 'move') {
            if (stage[link!] !== 'a') return false;
            stage[link!] = 'b';
          }
          if (stateIds && !stateIds.includes(stage[link!]!)) return false;
          if (name === 'clockIn') {
            if (open) return false;
            open = link!;
          }
          if (name === 'clockOut') {
            if (open !== link || openOn !== link) return false;
            open = null;
          }
          return true;
        });
        if (ran) return true;
      }
    return false;
  };
  const order = (list: readonly ListedStepFacts[]) =>
    list.every(
      ({ family }, at) =>
        family === 'action' ||
        list.slice(0, at).every((prior) => prior.family === 'move'),
    );
  const unique = (list: readonly ListedStepFacts[]) =>
    new Set(list.map(({ link, operation }) => `${link!} ${operation}`)).size ===
    list.length;
  let checked = 0;
  const walk = (list: readonly (typeof steps)[number][]) => {
    if (list.length) {
      checked += 1;
      const accepted = stepListProblem(list, undefined) === undefined;
      if (!order(list) || !unique(list)) assert.equal(accepted, false);
      else if (!finishes(list))
        assert.ok(
          !accepted,
          `accepted and never finishes: ${list.map(({ name, link }) => `${name} ${link!}`).join(', ')}`,
        );
      else assert.ok(accepted, list.map(({ name }) => name).join(', '));
    }
    if (list.length < 3) for (const next of steps) walk([...list, next]);
  };
  walk([]);
  assert.equal(checked, 10 + 100 + 1000);
});

test('a list takes every engine’s key, sorted, whatever the order of its steps', () => {
  const authored = before();
  const operations = [
    ...(authored.operations as Row[]),
    {
      operationId: 'n',
      lifecycle: 'active',
      effect: {
        kind: 'createRecordEffect',
        entity: { targetId: 'northstar.app:entity.purchase_order' },
      },
      inputContract: { assignedFields: [{ sequenceId: 'purchase' }] },
    },
    {
      operationId: 'm',
      lifecycle: 'active',
      effect: {
        kind: 'createRecordEffect',
        entity: { targetId: 'northstar.app:entity.sales_order' },
      },
      inputContract: { assignedFields: [{ sequenceId: 'sale' }] },
    },
  ];
  const acts = (label: string) => ({
    compiled: {
      stepId: label,
      operationId: buttonOf(authored, label),
      targetEntityId: 'x',
      time: 'confirmation' as const,
      whenLinkEmpty: 'stop' as const,
      operationKind: 'action' as const,
    },
    reviewed: { targetRecordId: `record of ${label}` },
    company: 'c',
  });
  const labels = ['Raise sale', 'Bill work order', 'Raise purchase'];
  const keys = (list: readonly string[]) =>
    stepKeyTexts(
      authored.documentGenerations as never,
      operations as never,
      { relations: [] },
      { tenantId: 't', environmentId: 'e' },
      list.map(acts),
    );
  const all = keys(labels);
  assert.deepEqual(all.sequences, ['t:e:purchase', 't:e:sale']);
  // One for each step, and MANY-MAKERS-1's: the draft a bill step may share
  // with another button from the same record.
  assert.equal(all.engines.length, 4);
  assert.deepEqual(
    all.engines.filter((key) => key.startsWith('northstar.docgen.draft:')),
    keys(['Bill work order']).engines.filter((key) =>
      key.startsWith('northstar.docgen.draft:'),
    ),
  );
  assert.equal(
    all.engines.filter((key) => key.startsWith('northstar.docgen.draft:'))
      .length,
    1,
  );
  assert.equal(all.creates, true);
  assert.equal(keys(['Bill work order']).creates, false);
  assert.deepEqual([...all.engines].sort(), all.engines);
  assert.deepEqual(keys([...labels].reverse()), all);
  // SERVICE-DUE-1: the key of what is due again is taken here too, before any
  // row, as its own button takes it.
  const due = stepKeyTexts(
    authored.documentGenerations as never,
    operations as never,
    { relations: [] },
    { tenantId: 't', environmentId: 'e' },
    [acts('Raise sale')],
    {
      readings: [],
      rules: [
        {
          done: { relationId: 'made for' },
          followUp: { operationIds: [buttonOf(authored, 'Raise sale')] },
        },
      ],
    } as never,
  );
  assert.ok(
    due.engines.includes('northstar.due:t|e|c|made for|record of Raise sale'),
    'a list takes the key of a due job after the rows',
  );
});

test('each step has a request of its own, the same one for the same press', () => {
  assert.equal(stepRequestId('p', 's'), stepRequestId('p', 's'));
  assert.notEqual(stepRequestId('p', 's'), stepRequestId('p', 's.2'));
  assert.notEqual(stepRequestId('p', 's'), stepRequestId('q', 's'));
  assert.match(
    stepRequestId('p', 's'),
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
});

test('no page says “it links to” of a step on the record itself', () => {
  const link = { relationId: 'r' };
  assert.equal(linkedStepWhere([link]), 'a step on the record it links to');
  assert.equal(linkedStepWhere([{}]), 'a step on the record itself');
  assert.equal(
    linkedStepWhere([{}, link]),
    'steps on the record itself and on one it links to',
  );
  const removals = linkedStepRemovals(
    authoredWith(before(), [
      step(ORDER, 'Close', buttonOf(before(), 'Make order docket')),
      step(
        ORDER,
        'Close',
        buttonOf(before(), 'Make job docket'),
        edge.rel('work_order_job'),
      ),
    ]),
  ).filter(({ entityId }) => entityId === ORDER);
  assert.deepEqual(
    removals.map(
      (removal) =>
        /on (the [^.]+)\./u.exec(linkedStepRemovalSentence(removal))![1],
    ),
    ['the Work order itself', 'the Job it links to'],
  );
});

test('the approver reads once, after the steps, what is done together', () => {
  const told = (whenRefused?: 'goOn') =>
    recordApprovalSteps(
      [],
      {
        linkedSteps: [1, 2, 3].map((n) => ({
          operationId: `o${String(n)}`,
          targetEntityId: 'job',
          access: 'read' as const,
          targetRecordId: 'r',
          ...(n === 1 && whenRefused ? { whenRefused } : {}),
        })),
      },
      () => 'Job',
    );
  for (const [text, whole] of [
    [told(), 'All of it is done together, or none of it.'],
    [told('goOn'), 'Everything else is done together, or none of it.'],
  ] as const) {
    assert.equal(text.split(whole).length, 2, text);
    assert.equal(text.includes('both are done, or neither'), false, text);
  }
});

test('the assistant reads the choices, not the rules behind them', () => {
  const target = linkedStepTargets(before()).find(
    ({ entityId }) => entityId === SWAP,
  )!;
  const listed = JSON.parse(listedForAssistant(target)) as {
    steps: Row[];
    moves: Row[];
  };
  assert.ok(listed.steps.length);
  assert.ok([...listed.steps, ...listed.moves].every((x) => !('facts' in x)));
});
