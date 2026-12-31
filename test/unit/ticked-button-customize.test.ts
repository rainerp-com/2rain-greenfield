/**
 * TICK-ACT-1: a button over the ticked rows of a list, as Customize, the
 * assistant and the approver see it: a place of the one button block. Two
 * trades: the bills of an office, and the jobs of a repair shop. A company that
 * did not ask for it keeps every byte.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { linkableAction } from '../../packages/canonical-model/src/linked-step.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  bindTickActions,
  tickedTypes,
  TICK_ACTIONS_OPERATION_READER,
} from '../../packages/canonical-model/src/tick-actions.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  newTickedButtonProblem,
  tickedButtonOffers,
  tickedButtonSentences,
  tickedOptionId,
} from '../../packages/customization/src/ticked-button.js';
import { STAFF_PARTS_CLOSED } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { tickTotals } from '../../packages/canonical-model/src/amount-totals.js';
import {
  cleaningRule,
  HIRE,
  hireAuthored,
  RETURNED,
} from '../helpers/company-rule-fixture.js';
import { lineTypes } from '../helpers/line-host-fixture.js';
import {
  booksAuthored,
  booksChain,
  NS,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  DEPOSIT,
  forfeitMember,
  postingRuleCustomized,
  step as stepId,
} from '../helpers/posting-rule-fixture.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

type Request = Parameters<customization.DraftingModel['next']>[0];
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;
const op = (local: string) => `${NS}:operation.${local}`;
const JOBS = `${NS}:surface.custom_job_list`;
const JOB_NAME = `${NS}:field.custom_job_name`;
const shop = lineTypes as unknown as readonly Json[];
const plain = booksAuthored(shop);
const jobs = tickedButtonOffers(plain).find((one) => one.surface === JOBS)!;
const CLOSE = jobs.type.entries.find((one) => one.name === 'Close')!;
type Ticked = Parameters<typeof tickedButton>[1];
const closing: Ticked = {
  list: JOBS,
  label: 'Close the ticked jobs',
  action: CLOSE.operationId,
  together: 'each',
};
const renaming: Ticked = {
  list: JOBS,
  label: 'Rename',
  action: op('custom_job_update'),
  together: 'all',
  askInRow: [JOB_NAME],
};
const refused = (ticked: Partial<Ticked>, on = plain) => {
  try {
    tickedButton(on, { ...closing, ...ticked });
  } catch (error) {
    return (error as Error).message;
  }
  return 'accepted';
};

test('a button is added, changed in its place and taken off; a list without one keeps every byte', () => {
  const close = tickedButton(plain, closing);
  const on = booksAuthored([...shop, close, tickedButton(plain, renaming)]);
  assert.deepEqual(
    bindTickActions(normal(on)).map((one) => [
      one.button,
      one.kind,
      one.does,
      one.together,
      one.asks.map((ask) => [ask.label, ask.per]),
    ]),
    [
      ['Close the ticked jobs', 'move', 'Close', 'each', []],
      ['Rename', 'setField', 'Change fields', 'all', [['Name', 'row']]],
    ],
  );
  const chain = [...shop, close, tickedButton(plain, renaming)];
  const changed = booksAuthored([
    ...chain,
    tickedButton(
      on,
      { ...closing, label: 'Finish them', together: 'all' },
      closing.label,
    ),
  ]);
  assert.deepEqual(
    bindTickActions(changed).map((one) => [one.button, one.together]),
    [
      ['Finish them', 'all'],
      ['Rename', 'all'],
    ],
  );
  const off = booksAuthored([
    ...shop,
    close,
    tickedButton(booksAuthored([...shop, close]), closing, closing.label, true),
  ]);
  assert.deepEqual(bindTickActions(off), []);
  assert.deepEqual(on.permissions, plain.permissions);
  assert.deepEqual(on.operations, plain.operations);
  const floors = (authored: Json) =>
    postingOperationReaderFloors(normal(authored)).includes(
      TICK_ACTIONS_OPERATION_READER,
    );
  assert.deepEqual([plain, on, off].map(floors), [false, true, false]);
});

test('what cannot be done on ticked rows is refused in words', () => {
  assert.match(
    refused({ askOnce: [JOB_NAME] }),
    /asks for a field that its action does not take/u,
  );
  assert.match(
    refused({ ...renaming, askInRow: [] }),
    /asks for at least one/u,
  );
  assert.match(
    refused({ action: op('custom_job_create') }),
    /Choose what the button does/u,
  );
  assert.match(refused({ addUp: JOB_NAME }), /no number of these rows/u);
  assert.match(
    refused(
      { label: 'close  THE ticked jobs' },
      booksAuthored([...shop, tickedButton(plain, closing)]),
    ),
    /has a button .* already/u,
  );
  // Where the books say so, only one of the two is offered.
  const office = booksAuthored([supplierTypes()]);
  const bills = `${NS}:surface.custom_office_bill_list`;
  assert.match(
    refused(
      {
        list: bills,
        action: op('custom_office_allocation_create'),
        together: 'each',
      },
      office,
    ),
    /only be done for all ticked rows or for none/u,
  );
  assert.match(
    refused(
      {
        list: bills,
        action: op('custom_office_bill_action_issue'),
        together: 'all',
      },
      office,
    ),
    /only be done row by row/u,
  );
  // A draft written by hand is asked the same.
  const forged = structuredClone(tickedButton(plain, closing));
  (forged.target as Json).operationId = op('custom_tool_update');
  assert.match(
    newTickedButtonProblem(booksAuthored([...shop, forged]), [
      forged as never,
    ])!,
    /cannot be done on ticked rows of this list/u,
  );
});

test('a button whose action went is idle: it does nothing, says why, and stops no other change', () => {
  const on = booksAuthored([...shop, tickedButton(plain, closing)]);
  const without = structuredClone(on);
  const close = (without.operations as Json[]).find(
    (one) => one.operationId === CLOSE.operationId,
  )!;
  close.lifecycle = 'retired';
  assert.deepEqual(bindTickActions(without), []);
  assert.match(
    tickedButtonOffers(without).find((one) => one.surface === JOBS)!
      .existing[0]!.idle!,
    /cannot be done on ticked rows/u,
  );
  assert.match(
    tickedButtonSentences(on, without)[0]!,
    /the button “Close the ticked jobs” stops working/u,
  );
});

test('a move says what it writes and is offered as it can be done: by a posting rule, a warning, a credit limit, the steps of a company rule', () => {
  type Row = Record<string, unknown>;
  const rowsOf = (from: unknown, key: string) => (from as Row)[key] as Row[];
  const moveOf = (design: Row, local: string) =>
    rowsOf(design, 'stateMachines')
      .flatMap((machine) => rowsOf(machine, 'transitions'))
      .find(({ transitionId }) => transitionId === stepId(local))!;
  const told = (design: Row, entity: string) =>
    Object.fromEntries(
      tickedTypes(design)
        .get(entity)!
        .entries.filter(({ kind }) => kind === 'move')
        .map(({ name, effects, ticked }) => [
          name,
          [...effects, ticked.together.join(' ')].join(' '),
        ]),
    );
  const POSTS = 'It posts to the books. each';
  const { authored } = postingRuleCustomized([forfeitMember]);
  assert.deepEqual(told(authored, DEPOSIT), {
    Forfeit: POSTS,
    Return: 'all each',
    Restore: POSTS,
    Recheck: 'all each',
  });
  // An ended rule posts nothing more, and still takes back what it posted.
  const ended = structuredClone(authored);
  rowsOf(ended, 'postingRules')[0]!.retired = true;
  assert.equal(told(ended, DEPOSIT).Forfeit, 'all each');
  assert.equal(told(ended, DEPOSIT).Restore, POSTS);
  // A warning is worked out for one record, after the one before it.
  const warned = structuredClone(authored);
  moveOf(warned, 'deposit_return').conditions = [
    { kind: 'clocksStopped', otherwise: 'warn' },
  ];
  assert.equal(told(warned, DEPOSIT).Return, 'each');
  assert.throws(
    () =>
      tickedButton(warned, {
        list: DEPOSIT.replace(':entity.', ':surface.') + '_list',
        label: 'Return them',
        action: DEPOSIT.replace(':entity.', ':operation.') + '_action_return',
        together: 'all',
      }),
    /can only be done row by row/u,
  );
  // To let a record through at its credit limit, its own page is needed.
  const limited = structuredClone(authored);
  moveOf(limited, 'deposit_return').conditions = [
    { kind: 'creditLimit', otherwise: 'warn' },
  ];
  assert.equal(told(limited, DEPOSIT).Return, undefined);
  moveOf(limited, 'deposit_return').conditions = [
    { kind: 'creditLimit', otherwise: 'refuse' },
  ];
  assert.equal(told(limited, DEPOSIT).Return, 'all each');
  // Steps that only a company rule proposes are the move's as well.
  const ruled = hireAuthored([
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(cleaningRule()),
    ),
  ]);
  const returned = rowsOf(ruled, 'stateMachines')
    .flatMap((machine) => rowsOf(machine, 'transitions'))
    .find(({ transitionId }) => transitionId === RETURNED)!;
  delete returned.linkedSteps;
  assert.equal(told(ruled, HIRE)[String(returned.label)], undefined);
  delete ruled.logicBlocks;
  assert.ok(told(ruled, HIRE)[String(returned.label)]);
});

test('settling is offered only where a payment can be made whole by a press', () => {
  const pays = (authored: Json) =>
    tickedButtonOffers(authored)
      .find((one) => one.surface.endsWith('custom_office_bill_list'))!
      .type.entries.some((one) => one.kind === 'settle');
  assert.equal(pays(booksAuthored([supplierTypes()])), true);
  const asks = {
    kind: 'addField',
    entity: `${NS}:entity.custom_office_payment`,
    field: { label: 'Reason', type: 'text', required: true },
  };
  assert.equal(pays(booksAuthored([supplierTypes(), asks])), false);
});

test('an entry that pays is started by a yes to ticked rows and by nothing else', () => {
  const office = booksAuthored([supplierTypes()]);
  for (const entry of Object.values(STEP_CATALOG)) {
    if (entry.onlyByYes) {
      assert.equal(entry.proposable, undefined, entry.kind);
      assert.ok(entry.notAStep, entry.kind);
      for (const { operationId } of office.operations as {
        operationId: string;
      }[])
        for (const entity of ['bill', 'payment', 'allocation'])
          assert.notEqual(
            linkableAction(
              office as never,
              operationId,
              `${NS}:entity.custom_office_${entity}`,
            )?.kind,
            entry.kind,
            `${entry.kind} can be a step of another action`,
          );
    }
    if (entry.posts && entry.ticked)
      assert.deepEqual(
        entry.ticked.together,
        [entry.ticked.by === 'row' ? 'each' : 'all'],
        entry.kind,
      );
  }
});

test('the design is walked once, however many lists and actions it has', () => {
  const large = structuredClone(plain);
  const jobType = (large.entities as Json[]).find((one) =>
    String(one.entityId).endsWith('custom_job'),
  )!;
  for (let at = 0; at < 100; at += 1)
    (large.entities as Json[]).push({
      ...jobType,
      entityId: `${NS}:entity.custom_type_${String(at)}`,
    });
  const walks: Record<string, number> = {};
  const counted = new Proxy(large, {
    get(target, key: string) {
      if (Array.isArray(target[key])) walks[key] = (walks[key] ?? 0) + 1;
      return target[key];
    },
  });
  tickedTypes(counted);
  for (const key of ['operations', 'fields', 'stateMachines', 'entities'])
    assert.ok(
      (walks[key] ?? 0) <= 4,
      `${key} is read ${String(walks[key])} times`,
    );
});

test('the approver reads what the button does, on how many rows, and that no right is added', () => {
  const to = booksAuthored([...shop, tickedButton(plain, closing)]);
  const [sentence, ...more] = tickedButtonSentences(plain, to);
  assert.equal(more.length, 0);
  assert.match(
    sentence!,
    /“Job” gets the button “Close the ticked jobs” over the ticked rows\. It does “Close”/u,
  );
  assert.match(sentence!, /at most 50 at a time/u);
  assert.match(sentence!, /a refused one is named, and the others are done/u);
  assert.match(sentence!, /No permission is added/u);
  assert.match(
    tickedButtonSentences(to, plain)[0]!,
    /no longer has the button/u,
  );
  assert.deepEqual(tickedButtonSentences(to, to), []);
});

test('a ready list and its button are written when they are drafted: another catalogue, or none, replays to the same bytes', () => {
  const base = booksAuthored([supplierTypes()]);
  const targets = customization.customizationTargets(normal(base));
  const ready = targets.lists
    .flatMap((one) => one.ofSource?.ready ?? [])
    .find((one) => one.label === 'Bills to pay')!;
  const parsed = customization.parseCustomizationPatch(
    JSON.parse(
      JSON.stringify({ kind: 'changeSet', patches: ready.patches }),
    ) as Json,
  );
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 400));
  const recorded = customization.recordedChange(parsed.patch, normal(base));
  const replay = () => {
    const result = customization.applyCustomizationPatches(
      base,
      [recorded],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Json;
  };
  const now = replay();
  assert.deepEqual(
    bindTickActions(now).map((one) => [one.button, one.kind, one.together]),
    [['Pay', 'settle', 'all']],
  );
  const catalogue = STEP_CATALOG as unknown as Record<string, Json>;
  const { settle } = catalogue;
  const others: [string, Json | undefined, number][] = [
    [
      'other words',
      {
        ...settle,
        ticked: { ...(settle!.ticked as Json), says: 'Something else.' },
      },
      1,
    ],
    [
      'other ways',
      {
        ...settle,
        ticked: { ...(settle!.ticked as Json), together: ['each'] },
      },
      0,
    ],
    ['no longer ticked', { ...settle, ticked: undefined }, 0],
  ];
  for (const [what, entry, buttons] of others) {
    catalogue.settle = entry!;
    try {
      assert.equal(JSON.stringify(replay()), JSON.stringify(now), what);
      // The button is idle, the list stays, and Customize opens.
      assert.equal(bindTickActions(now).length, buttons, what);
      assert.ok(customization.customizationTargets(normal(now)).lists.length);
    } finally {
      catalogue.settle = settle!;
    }
  }
});

test('it is closed where people sign in, by its place and by its runner', () => {
  assert.ok(
    STAFF_PARTS_CLOSED.untilOwnReview.addPopupActionRevision!.includes(
      'kind=tickedRows',
    ),
    'a button over ticked rows is open where people sign in',
  );
  // Whoever adds one has it reviewed first; the runner there cannot pay.
  assert.match(
    readFileSync('apps/api/src/pilot-composition-root.ts', 'utf8'),
    /tickRun: tickRun\([^;]*?withoutEngine\(engines, 'settle'\)/u,
  );
});

test('amounts of two currencies are never one sum', () => {
  const amount = (unit: string, value: string) => ({
    unit,
    value,
    money: true,
  });
  assert.deepEqual(
    tickTotals([
      amount('CAD', '100.10'),
      amount('USD', '5'),
      amount('CAD', '0.2'),
    ]).map(({ unit, value }) => `${unit!} ${value}`),
    ['CAD 100.3', 'USD 5'],
  );
});

test('the assistant drafts the same member as the form', async () => {
  const targets = customization.customizationTargets(normal(plain));
  const { list, label, ...ticked } = closing;
  const input = {
    kind: 'addPopupActionRevision',
    button: {
      option: tickedOptionId({ surface: list }),
      label,
      inputs: [],
      ticked,
    },
  };
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addPopupActionRevision'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'ticked-button',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Let us tick several jobs and close them together',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  // Each press of either gives the button and its version IDs of their own.
  const own = (member: unknown) => {
    const { actionId, revisionId, ...rest } = member as Json;
    assert.ok(actionId && revisionId);
    return rest;
  };
  assert.deepEqual(own(result.patch), own(tickedButton(plain, closing)));
  assert.ok(booksChain([...shop, result.patch as never]).status === 'applied');
});
