/**
 * COMPANY-RULES-1 slice 1: a customer's own rule as the design holds it. The
 * result is a yes or no for each prepared step; one merged list is what every
 * check reads; a rule that does not go with its action is refused in either
 * order of adding; taking it off gives the earlier bytes back; and an
 * application without a rule is byte for byte what it was before this packet
 * (test/fixtures/company-rule-pins.json, taken from the commit before it).
 * Each refusal is asserted by its reason. Controls:
 * test/evidence/COMPANY-RULES-1.expected-red.json.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  CalculationDefinitionSchema,
  companyRuleProblem,
  compiledLinkedSteps,
  COMPANY_RULE_OPERATION_READER,
  LogicBlockDefinitionSchema,
  mergedSteps,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
  STEP_CATALOG,
  stepsOfMove,
} from '../../packages/canonical-model/src/index.js';
import { doneByOwnStep } from '../../packages/canonical-model/src/move-condition.js';
import { linkedStepBypassesRule } from '../../packages/canonical-model/src/posting-rule.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { openedRecordsProblem } from '../../packages/canonical-model/src/opened-record.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { draftingSystemPrompt } from '../../packages/customization/src/ai-draft.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { companyRuleReviewLines } from '../../packages/customization/src/company-rule-review.js';
import {
  describeDrafterKind,
  DRAFTER_KIND_NAMES,
  drafterToolSchema,
} from '../../packages/customization/src/ai-draft-kinds.js';
import { logicBlockFromForm } from '../../packages/customization/src/logic-block-draft.js';
import { stepListSentences } from '../../packages/customization/src/step-list-words.js';
import { linkedStepRemovals } from '../../packages/customization/src/linked-step.js';
import { logicBlocksUsedOn } from '../../packages/postgres-provider/src/logic-block-binding.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { releaseLogicBlockIssues } from '../../packages/postgres-provider/src/logic-block-runtime.js';
import {
  chargeStep,
  cleaningRule,
  cleaningRuleBlock,
  customerBAuthored,
  hireAuthored,
  hireBase,
  hireRelease,
  HIRE,
  HIRE_LOADER,
  CHARGE,
  HOURS,
  LOADER,
  NEEDS_SERVICE,
  proposed,
  releaseDigests,
  RETURNED,
  RETURNED_OP,
  serviceStep,
  takeOffCleaningRule,
  type Row,
} from '../helpers/company-rule-fixture.js';
import '../helpers/company-code-here.js';
import { withoutFreshIds } from '../helpers/without-fresh-ids.js';

const id = (local: string) => `northstar.app:${local}`;
const RAISE = id('operation.custom_hire_extra_charge_generate');
const pins = JSON.parse(
  readFileSync('test/fixtures/company-rule-pins.json', 'utf8'),
) as Record<'customerB' | 'customerABefore' | 'customerBWords', unknown> & {
  base: string;
};

/** As the compiler asks: the rule's own refusals first, then every step's. */
const refusal = (authored: Row): string | undefined => {
  const design = mergedSteps(authored);
  return (
    companyRuleProblem(design) ??
    openedRecordsProblem(design as never) ??
    compiledLinkedSteps(design as never).problem
  )?.rule;
};
const compiledRule = (...change: Parameters<typeof cleaningRuleBlock>) => {
  const block = cleaningRuleBlock(...change);
  return {
    kind: 'saveLogicBlock',
    block: { ...block, compiled: compileLogicBlock(block as never) },
  };
};
const returnedSteps = (authored: Row) => {
  const design = mergedSteps(authored);
  const transition = (design.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((one) => one.transitionId === RETURNED);
  return stepsOfMove(design, transition).map((step) => step.stepId);
};
const issuesOf = (block: Row): string => {
  const parsed = LogicBlockDefinitionSchema.safeParse(block);
  return parsed.success
    ? 'accepted'
    : parsed.error.issues.map(({ message }) => message).join(' | ');
};

test('customer B and customer A without a rule are byte for byte what they were before this packet', () => {
  assert.equal(
    releaseDigests(readCompiledRelease('apps/web/release/app.compiled'))
      .releaseRoot,
    pins.base,
    'the application this tree ships changed: take the pins again from a commit without company rules (test/helpers/company-rule-fixture.ts, releaseDigests)',
  );
  assert.deepEqual(
    releaseDigests(hireRelease(customerBAuthored())),
    pins.customerB,
    'customer B changed',
  );
  assert.deepEqual(
    releaseDigests(hireRelease(hireAuthored())),
    pins.customerABefore,
    'an application without a rule changed',
  );
});

test('no word, form or choice changes for customer B: the form’s offers, the assistant’s prompt and schemas, the approver’s text', () => {
  const normalized = (authored: Row) =>
    normalizeApplicationPackage({
      ...authored,
      package: hireBase().package,
    } as never) as never;
  const live = normalized(customerBAuthored());
  const targets = customizationTargets(live);
  // STANDING-YES-1: what an act is and who may state an answer stand in the same
  // entries; no form, prompt or text says them, so they are left out here.
  const unsaidOfActs = (key: string, value: unknown) =>
    key === 'nature' ||
    key === 'neverAlone' ||
    key === 'workflowMayPrepare' ||
    (key === 'said' && (value === 'states' || value === 'person'))
      ? undefined
      : value;
  const digest = (text: string) =>
    createHash('sha256').update(text).digest('hex');
  assert.deepEqual(
    {
      targets: digest(JSON.stringify(withoutFreshIds(targets), unsaidOfActs)),
      prompt: digest(draftingSystemPrompt(targets)),
      schema: digest(
        JSON.stringify(
          DRAFTER_KIND_NAMES.map((kind) => drafterToolSchema([kind])),
        ),
      ),
      words: digest(DRAFTER_KIND_NAMES.map(describeDrafterKind).join('\n')),
      diff: digest(
        renderReleaseDiff({
          diff: { changes: [], canonicalDiffDigest: '' } as never,
          from: normalized(hireBase()),
          to: live,
          storage: [],
        }).text,
      ),
    },
    pins.customerBWords,
    'customer B reads something else than before company rules',
  );
});

test('taking the only rule off gives the earlier bytes back, and putting it on again gives the same release', () => {
  const rule = compiledRule();
  const on = releaseDigests(hireRelease(hireAuthored([rule])));
  assert.notDeepEqual(on, pins.customerABefore);
  const off = hireAuthored([rule, takeOffCleaningRule]);
  assert.ok(!('logicBlocks' in off), 'an empty part was left behind');
  assert.deepEqual(
    releaseDigests(hireRelease(off)),
    pins.customerABefore,
    'taking the rule off left something behind',
  );
  assert.deepEqual(
    releaseDigests(
      hireRelease(hireAuthored([rule, takeOffCleaningRule, rule])),
    ),
    on,
  );
});

test('a program of the company is taken off this way, and never as part of a set', () => {
  const calculation = {
    kind: 'saveLogicBlock',
    block: {
      logicBlockId: 'twice',
      label: 'Twice',
      description: 'Twice the hours.',
      inputs: [{ key: 'n', label: 'N', type: 'integer' }],
      outputs: [{ key: 'm', label: 'M', type: 'integer' }],
      body: 'return { m: input.n * 2 };',
      examples: [{ label: 'One', input: { n: 1 }, output: { m: 2 } }],
    },
  };
  const outcome = (...patches: unknown[]) =>
    applyCustomizationPatches(hireAuthored(), patches as CustomizationPatch[]);
  const off = (logicBlockId: string) =>
    outcome(calculation, { ...takeOffCleaningRule, logicBlockId });
  assert.equal(
    (off('nothing-here') as { message?: string }).message,
    'There is no company rule, query, drawing or calculation nothing-here.',
  );
  // RING-1: a calculation too; the design is what it was before it.
  const without = off('twice');
  assert.ok(without.status === 'applied', JSON.stringify(without));
  assert.deepEqual(without.authored, hireAuthored());
  // A rule beside a calculation goes alone; the calculation stays.
  const left = outcome(calculation, cleaningRule(), takeOffCleaningRule);
  assert.ok(left.status === 'applied', JSON.stringify(left).slice(0, 300));
  assert.deepEqual(
    (left.authored.logicBlocks as Row[]).map((one) => one.logicBlockId),
    ['twice'],
  );
  // Neither becomes the other under one ID.
  assert.match(
    (
      outcome(
        calculation,
        cleaningRule({ block: { logicBlockId: 'twice' } }),
      ) as {
        message: string;
      }
    ).message,
    /“Twice” is a calculation already\./u,
  );
  for (const member of [takeOffCleaningRule, cleaningRule()])
    assert.notEqual(
      parseCustomizationPatch({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addField',
            entity: HIRE,
            field: { label: 'N', type: 'text' },
          },
          member,
        ],
      }).status,
      'parsed',
      `${member.kind} was admitted in a set`,
    );
});

test('a rule answers yes or no to each prepared step and gives nothing else', () => {
  assert.equal(issuesOf(cleaningRuleBlock()), 'accepted');
  const use = (cleaningRuleBlock().uses as Row[])[0]!;
  const cases: readonly (readonly [string, Row, RegExp])[] = [
    [
      'an amount',
      {
        ...cleaningRuleBlock(),
        outputs: [
          { key: 'service', label: 'S', type: 'boolean' },
          { key: 'charge', label: 'C', type: 'integer' },
        ],
      },
      /charge is not a yes-or-no output; a rule only answers yes or no to a step/u,
    ],
    [
      'an answer to no step',
      cleaningRuleBlock({
        use: { proposes: { ...(use.proposes as Row), steps: [serviceStep()] } },
      }),
      /charge decides no step/u,
    ],
    [
      'one answer for two steps',
      cleaningRuleBlock({
        steps: [serviceStep(), chargeStep()],
        use: {
          proposes: {
            ...(use.proposes as Row),
            steps: [serviceStep(), chargeStep(), chargeStep('service')],
          },
        },
      }),
      /an answer decides two steps/u,
    ],
    [
      'a rule that also sets a field',
      cleaningRuleBlock({
        use: { sets: [{ port: 'charge', fieldId: HOURS, when: 'always' }] },
      }),
      /a rule that proposes steps sets no field and guards no save/u,
    ],
    [
      'a rule that also guards a save',
      cleaningRuleBlock({
        use: { guards: [{ port: 'charge', message: 'No' }] },
      }),
      /a rule that proposes steps sets no field and guards no save/u,
    ],
    [
      'a block that calculates in one use and proposes in another',
      cleaningRuleBlock({
        block: {
          uses: [
            use,
            {
              entityId: HIRE,
              inputs: use.inputs,
              sets: [],
              guards: [{ port: 'charge', message: 'No' }],
            },
          ],
        },
      }),
      /a block either calculates or proposes steps, never both/u,
    ],
    [
      'no example without a step',
      cleaningRuleBlock({
        block: {
          examples: [
            {
              label: '251',
              input: { hours: 2510 },
              output: { service: true, charge: true },
            },
          ],
        },
      }),
      /a rule has an example in which it proposes nothing/u,
    ],
    [
      'a step no example asks for',
      cleaningRuleBlock({
        block: {
          examples: [
            {
              label: '249',
              input: { hours: 2490 },
              output: { service: false, charge: false },
            },
            {
              label: '251',
              input: { hours: 2510 },
              output: { service: true, charge: false },
            },
          ],
        },
      }),
      /none answers yes to charge/u,
    ],
  ];
  for (const [what, block, reason] of cases)
    assert.match(issuesOf(block), reason, what);
});

test('the assistant and the calculation form know no rule', () => {
  assert.equal(
    CalculationDefinitionSchema.safeParse(cleaningRuleBlock()).success,
    false,
  );
  assert.doesNotMatch(
    JSON.stringify(drafterToolSchema(['saveLogicBlock'])) +
      describeDrafterKind('saveLogicBlock'),
    /proposes|position/u,
  );
  const block = cleaningRuleBlock();
  const said = logicBlockFromForm({
    id: 'cleaning-rule',
    label: 'Cleaning rule',
    description: 'x',
    inputs: 'hours | integer | Hours used',
    outputs: 'service | boolean | Service\ncharge | boolean | Charge',
    body: String(block.body),
    examples: '1 | {"hours":1} | {"service":false,"charge":false}',
    uses: JSON.stringify(block.uses),
  });
  assert.match(String(said), /proposes/u);
});

test('the closed list is two kinds of step, marked in platform code; nothing that posts is on it', () => {
  assert.deepEqual(
    Object.values(STEP_CATALOG)
      .filter((entry) => entry.proposable)
      .map(({ kind }) => kind)
      .sort(),
    ['makeRecord', 'move'],
  );
  assert.ok(
    Object.values(STEP_CATALOG).every(
      (entry) => !(entry.proposable && entry.posts),
    ),
  );
});

const NOT_LISTED = /A company rule can ask for two kinds of step/u;

test('a step outside the closed list is refused at drafting, by its reason', () => {
  const with_ = (steps: Row[], before: unknown[] = []) =>
    refusal(hireAuthored([cleaningRule({ steps })], before)) ?? 'accepted';
  assert.equal(with_([serviceStep(), chargeStep()]), 'accepted');
  const edit = id('operation.custom_hire_update');
  const cases: readonly (readonly [string, Row[], unknown[], RegExp])[] = [
    [
      'setting a field',
      [
        proposed('service', edit, {
          operationKind: 'action',
          setField: {
            fieldId: id('field.custom_hire_name'),
            value: { kind: 'fixed', value: 'x' },
          },
        }),
      ],
      [],
      NOT_LISTED,
    ],
    [
      'a button on another record',
      [
        proposed('service', RAISE, {
          operationKind: 'action',
          relationId: HIRE_LOADER,
        }),
      ],
      [],
      NOT_LISTED,
    ],
    [
      'a hand-over',
      [proposed('service', NEEDS_SERVICE, { relationId: HIRE_LOADER })],
      [],
      NOT_LISTED,
    ],
    [
      'a step that may stay undone',
      [
        proposed('service', NEEDS_SERVICE, {
          relationId: HIRE_LOADER,
          operationKind: 'move',
          whenRefused: 'goOn',
        }),
      ],
      [],
      /happens or stops the action; it cannot be left undone/u,
    ],
    [
      'a move that needs an approval',
      [serviceStep()],
      [{ kind: 'requireApproval', entity: LOADER, action: 'Needs service' }],
      /a move that needs an approval of its own/u,
    ],
  ];
  for (const [what, steps, before, reason] of cases)
    assert.match(with_(steps, before), reason, what);
  // STEPS-2 and BOOKING-EDGES-1 keys of a step, on a rule's.
  assert.match(
    with_([
      proposed('service', NEEDS_SERVICE, {
        relationId: HIRE_LOADER,
        operationKind: 'move',
        keeps: true,
      }),
    ]),
    /never keeps the other record for this one/u,
  );
  assert.match(
    with_([
      proposed('charge', RAISE, {
        operationKind: 'action',
        madeBy: id('linkedstep.rule_service'),
      }),
    ]),
    /an action that posts to the books or the stock/u,
  );
  // A button that bills lines: an action may do it itself, a rule may not.
  const bills = hireAuthored([cleaningRule({ steps: [chargeStep()] })]);
  (bills.documentGenerations as { target: Row }[])[0]!.target = {
    kind: 'bill',
    lines: { kind: 'relation' },
    repeat: 'once',
  };
  assert.match(
    refusal(bills) ?? 'accepted',
    NOT_LISTED,
    'a rule was bound to billing lines',
  );
  // The same button, drawn to make another record at every press.
  const again = hireAuthored([cleaningRule({ steps: [chargeStep()] })]);
  const [button] = again.documentGenerations as { target: Row }[];
  button!.target.repeat = 'eachPress';
  assert.match(
    refusal(again) ?? 'accepted',
    /only a button that makes its record once for each record/u,
  );
});

test('a rule that does not go with its action is refused in either order of adding, by the same reason', () => {
  const rule = cleaningRule();
  const own = (rest: Row) => ({
    kind: 'addLinkedStep',
    entity: HIRE,
    action: 'Returned',
    ...rest,
  });
  const cases: readonly (readonly [string, unknown, RegExp])[] = [
    [
      'an approval',
      { kind: 'requireApproval', entity: HIRE, action: 'Returned' },
      /cannot stand on an action that needs an approval/u,
    ],
    [
      'a field step on the field the rule reads',
      own({
        operation: id('operation.custom_hire_update'),
        setField: {
          fieldId: id('field.custom_hire_returned_on'),
          value: { kind: 'today' },
        },
      }),
      /The action itself writes Returned on, which the rule reads/u,
    ],
    [
      'the same step twice',
      own({ operation: RAISE }),
      /does the same action on the same record only once/u,
    ],
  ];
  for (const [what, change, reason] of cases) {
    const put = what.startsWith('a field step')
      ? cleaningRule({
          use: {
            inputs: [
              { port: 'hours', fieldId: id('field.custom_hire_returned_on') },
            ],
          },
          block: {
            inputs: [{ key: 'hours', label: 'Back on', type: 'date' }],
            examples: [
              {
                label: 'early',
                input: { hours: '2026-01-01' },
                output: { service: false, charge: false },
              },
              {
                label: 'late',
                input: { hours: '2026-02-01' },
                output: { service: true, charge: true },
              },
            ],
          },
        })
      : rule;
    const ruleLast = refusal(hireAuthored([change, put]));
    const ruleFirst = refusal(hireAuthored([put, change]));
    assert.match(ruleLast ?? 'accepted', reason, `${what}, the rule last`);
    assert.equal(ruleFirst, ruleLast, `${what}, the rule first`);
  }
});

test('a rule on an action that is a step, the first move of an opened record, or that posts is refused by its reason', () => {
  const authored = hireAuthored([cleaningRule()]);
  // Another record type whose action does "Returned" on the hire it links to.
  const visit = [
    {
      kind: 'addRecordType',
      label: 'Close out',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    {
      kind: 'addLink',
      entity: id('entity.custom_close_out'),
      label: 'Hire',
      target: HIRE,
    },
    {
      kind: 'declareLifecycle',
      entity: id('entity.custom_close_out'),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed' }],
      transitions: [{ from: 'Open', to: 'Closed', label: 'Close' }],
    },
  ];
  const stepped = {
    kind: 'addLinkedStep',
    entity: id('entity.custom_close_out'),
    action: 'Close',
    link: id('relation.custom_close_out_hire'),
    operation: RETURNED_OP,
  };
  const reason =
    /cannot stand on an action that another action does as a step/u;
  assert.match(
    refusal(hireAuthored([...visit, stepped, cleaningRule()]))!,
    reason,
  );
  assert.match(
    refusal(hireAuthored([cleaningRule(), ...visit, stepped]))!,
    reason,
  );

  const edited = (change: (design: Row) => void) => {
    const design = structuredClone(authored);
    change(design);
    // The rule's own check alone: these cut-down designs hold only what it reads.
    return companyRuleProblem(mergedSteps(design))?.rule ?? 'accepted';
  };
  const operation = (design: Row, operationId: string) =>
    (design.operations as Row[]).find((op) => op.operationId === operationId)!;
  assert.match(
    edited((design) => {
      operation(design, NEEDS_SERVICE).opens = {
        entityId: HIRE,
        links: [{ relationId: HIRE_LOADER, to: 'record' }],
        moves: [RETURNED_OP],
      };
    }),
    /the first move of a record that another action opens/u,
  );
  assert.match(
    edited((design) => {
      operation(design, RETURNED_OP).documentPosting = {};
    }),
    /an action that posts to the books or the stock/u,
  );
  assert.match(
    edited((design) => {
      design.postingRules = [
        {
          ruleId: id('posting-rule.hire'),
          sourceTypeId: HIRE,
          postStepId: RETURNED,
          legs: [],
        },
      ];
    }),
    /an action that posts to the books or the stock/u,
  );
  // BATCH-267, DELIVER-UNIT-1: its own Hand over moves the unit's stock, or its
  // own Return opens a record.
  const handing = (more: Row, booking: Row = {}) =>
    edited((design) => {
      const HAND_OVER = id('operation.unit_start');
      (design.operations as Row[]).push({
        operationId: HAND_OVER,
        lifecycle: 'active',
        effect: { kind: 'capabilityEffect' },
        booking: { operation: 'start', ...booking },
        ...more,
      });
      (design.stateMachines as Row[])
        .flatMap((machine) => machine.transitions as Row[])
        .find((one) => one.transitionId === RETURNED)!.linkedSteps = [
        {
          kind: 'linkedStep',
          stepId: id('linkedstep.own_hand_over'),
          operationId: HAND_OVER,
          relationId: HIRE_LOADER,
          time: 'confirmation',
        },
      ];
    });
  assert.doesNotMatch(handing({}), /posts to|opens another/u);
  assert.match(
    handing({}, { stock: { item: 'item' } }),
    /an action that posts to the books or the stock/u,
    'a rule stands on an action that moves stock',
  );
  assert.match(
    handing({ opens: { entityId: HIRE, links: [] } }),
    /an action that opens another record/u,
  );
  // Its own list posts what it makes.
  assert.match(
    edited((design) => {
      const transition = (design.stateMachines as Row[])
        .flatMap((machine) => machine.transitions as Row[])
        .find((one) => one.transitionId === RETURNED)!;
      transition.linkedSteps = [
        { ...(chargeStep().step as Row), stepId: id('linkedstep.own') },
        {
          ...(chargeStep().step as Row),
          stepId: id('linkedstep.own_two'),
          madeBy: id('linkedstep.own'),
        },
      ];
    }),
    /an action that posts to the books or the stock/u,
  );
});

test('a rule reads no value the action’s form asks for, no stage, and stands on no built-in record type or missing action', () => {
  const edited = (
    change: (design: Row, transition: Row, block: Row) => void,
  ) => {
    const design = structuredClone(hireAuthored([cleaningRule()]));
    const transition = (design.stateMachines as Row[])
      .flatMap((machine) => machine.transitions as Row[])
      .find((one) => one.transitionId === RETURNED)!;
    change(design, transition, (design.logicBlocks as Row[])[0]!);
    return refusal(design) ?? 'accepted';
  };
  const use = (block: Row) => (block.uses as Row[])[0]!;
  assert.match(
    edited((_design, transition) => {
      transition.argumentFields = [{ targetId: HOURS }];
    }),
    /The action itself writes Hours used, which the rule reads/u,
  );
  assert.match(
    edited((_design, _transition, block) => {
      use(block).inputs = [
        {
          port: 'hours',
          fieldId: id('derived_state_field.machine.custom_hire'),
        },
      ];
    }),
    /The action itself writes the stage, which the rule reads/u,
  );
  assert.match(
    edited((_design, _transition, block) => {
      (use(block).proposes as Row).transitionId = id('transition.gone');
    }),
    /The action this rule is on is not there/u,
  );
  assert.match(
    edited((design, _transition, block) => {
      const machine = (design.stateMachines as Row[]).find(
        (one) => (one.entity as Row).targetId === HIRE,
      )!;
      machine.entity = {
        ...(machine.entity as Row),
        targetId: id('entity.sales_order'),
      };
      use(block).entityId = id('entity.sales_order');
    }),
    /an action of a record type you built/u,
  );
  // The action also opens a record: who has the loader then would be read from
  // the action's own steps only.
  assert.match(
    edited((design) => {
      const press = (design.operations as Row[]).find(
        (one) => one.operationId === RETURNED_OP,
      )!;
      press.opens = { entityId: CHARGE, links: [] };
    }),
    /cannot stand on an action that opens another record/u,
  );
});

test('one merged list: an own step and a rule’s step are refused by the same rule, and two rules run in the order of their positions', () => {
  // The wrong step as the action's own, and as a rule's.
  const wrong = [
    ['a link that is not there', { relationId: id('relation.gone') }],
    [
      'an operation that is no move of the loader',
      { operationId: RETURNED_OP },
    ],
  ] as const;
  for (const [what, change] of wrong) {
    const step = { ...(serviceStep().step as Row), ...change };
    const own = structuredClone(hireAuthored());
    (own.stateMachines as Row[])
      .flatMap((machine) => machine.transitions as Row[])
      .find((one) => one.transitionId === RETURNED)!.linkedSteps = [step];
    const ruled = structuredClone(hireAuthored([cleaningRule()]));
    const steps = (
      ((ruled.logicBlocks as Row[])[0]!.uses as Row[])[0]!.proposes as Row
    ).steps as Row[];
    steps.splice(0, 1, { port: 'service', step });
    const said = refusal(own);
    assert.ok(said, `${what}: the own step was accepted`);
    // On an action that is a step, a rule has its own reason; not these.
    assert.equal(
      compiledLinkedSteps(mergedSteps(ruled) as never).problem?.rule,
      said,
      what,
    );
  }
  const first = cleaningRule({
    steps: [serviceStep()],
    block: { logicBlockId: 'z-first', label: 'First' },
  });
  const second = cleaningRule({
    steps: [chargeStep()],
    use: {
      proposes: { transitionId: RETURNED, position: 2, steps: [chargeStep()] },
    },
    block: { logicBlockId: 'a-second', label: 'Second' },
  });
  const order = [id('linkedstep.rule_service'), id('linkedstep.rule_charge')];
  assert.deepEqual(returnedSteps(hireAuthored([first, second])), order);
  assert.deepEqual(returnedSteps(hireAuthored([second, first])), order);
  // Two moves, so that only the position decides.
  const done = proposed(
    'done',
    id('operation.custom_loader_action_service_done'),
    {
      relationId: id('relation.custom_hire_spare'),
      operationKind: 'move',
    },
  );
  const spare = {
    kind: 'addLink',
    entity: HIRE,
    label: 'Spare',
    target: LOADER,
  };
  const third = cleaningRule({
    steps: [done],
    use: { proposes: { transitionId: RETURNED, position: 2, steps: [done] } },
    block: { logicBlockId: 'a-third', label: 'Third' },
  });
  const both = hireAuthored([third, first], [spare]);
  assert.equal(refusal(both), undefined);
  assert.deepEqual(
    returnedSteps(both),
    [id('linkedstep.rule_service'), id('linkedstep.rule_done')],
    'the rules do not run by position',
  );
  assert.match(
    refusal(
      hireAuthored(
        [
          first,
          cleaningRule({
            steps: [done],
            block: { logicBlockId: 'a-third', label: 'Third' },
          }),
        ],
        [spare],
      ),
    )!,
    /Two rules of one action have the same place in the order/u,
  );
  // The approver and the compiled catalogue show that same order.
  const text = stepListSentences(
    hireAuthored([], [spare]) as never,
    both as never,
  ).join(' ');
  assert.match(
    text,
    /1\. “Needs service”.*\(only when the company rule “First” says yes\); 2\. “Service done”.*\(only when the company rule “Third” says yes\)/u,
  );
  assert.deepEqual(
    compiledLinkedSteps(mergedSteps(both) as never)
      .moves.get(RETURNED_OP)!
      .map(({ stepId, rule }) => [stepId, rule?.logicBlockId]),
    [
      [id('linkedstep.rule_service'), 'z-first'],
      [id('linkedstep.rule_done'), 'a-third'],
    ],
  );
});

test('a rule’s steps and the action’s own must be a list that can finish, and at most four steps stand on one action', () => {
  // The charge button works only once the hire is Lost, and Returned leads
  // elsewhere: refused as an own step would be.
  const design = structuredClone(hireAuthored([cleaningRule()]));
  (design.documentGenerations as Row[])[0]!.gateStateIds = [
    id('state.custom_hire_lost'),
  ];
  assert.match(
    refusal(design)!,
    /button does not work in the stage the action leads to/u,
  );
  // Own buttons of the loader beside the rule's move of it.
  const gated = structuredClone(
    hireAuthored([cleaningRule({ steps: [serviceStep()] })]),
  );
  const transition = (gated.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((one) => one.transitionId === RETURNED)!;
  const buttons = ['one', 'two'].map((name, at) => {
    const operationId = id(`operation.loader_${name}`);
    (gated.operations as Row[]).push({
      operationId,
      confirmation: 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        capability: { targetId: 'northstar.docgen:capability.generate' },
      },
    });
    (gated.documentGenerations as Row[]).push({
      operationId,
      sourceEntityId: LOADER,
      gateStateIds: at
        ? [id('state.custom_loader_in_service')]
        : [
            id('state.custom_loader_in_service'),
            id('state.custom_loader_ready'),
          ],
      target: { kind: 'create', repeat: 'once' },
    });
    return operationId;
  });
  (gated.documentGenerations as Row[])[1]!.gateStateIds = [
    id('state.custom_loader_in_service'),
  ];
  (gated.documentGenerations as Row[]).at(-1)!.gateStateIds = [
    id('state.custom_loader_in_service'),
  ];
  const own = buttons.map((operationId, at) => ({
    ...(chargeStep().step as Row),
    operationId,
    relationId: HIRE_LOADER,
    stepId: id(`linkedstep.own_${String(at)}`),
  }));
  transition.linkedSteps = own;
  assert.equal(refusal(gated), undefined, 'both work in the same stage');
  // Now one of them does not work where the rule brings the loader.
  (gated.documentGenerations as Row[]).at(-1)!.gateStateIds = [
    id('state.custom_loader_ready'),
  ];
  assert.match(
    refusal(gated) ?? 'accepted',
    /does not work in the stage this list moves the linked record to/u,
  );

  const five = structuredClone(hireAuthored([cleaningRule()]));
  (five.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((one) => one.transitionId === RETURNED)!.linkedSteps = own
    .concat(own)
    .slice(0, 3)
    .map((step, at) => ({
      ...step,
      stepId: id(`linkedstep.more_${String(at)}`),
    }));
  assert.match(
    refusal(five)!,
    /up to 4 steps, its own and the rules’ together/u,
  );
});

test('every check sees a rule’s step: a posting it would skip, a condition it may not bring about, and the compiler as a whole', () => {
  const ruled = hireAuthored([cleaningRule()]);
  const inService = id('state.custom_loader_in_service');
  const posting = {
    ...ruled,
    postingRules: [
      {
        ruleId: id('posting-rule.loader'),
        sourceTypeId: LOADER,
        postStepId: id('transition.custom_loader_needs_service'),
        legs: [],
      },
    ],
  };
  assert.equal(
    linkedStepBypassesRule(posting as never),
    id('posting-rule.loader'),
    'a rule’s step skipped a posting unseen',
  );
  // “Only when the loader is In service”: an own step brings that about, so
  // the action does not wait for it; a rule may answer no, so it does.
  const waits = (authored: Row) =>
    !doneByOwnStep(
      authored,
      (mergedSteps(authored).stateMachines as Row[])
        .flatMap((machine) => machine.transitions as Row[])
        .find((one) => one.transitionId === RETURNED),
      {
        kind: 'linkedIn',
        relationId: HIRE_LOADER,
        stateIds: [inService],
      } as never,
    );
  assert.ok(waits(ruled), 'the condition was left out because of a rule');
  const own = hireAuthored([
    {
      kind: 'addLinkedStep',
      entity: HIRE,
      action: 'Returned',
      link: HIRE_LOADER,
      operation: NEEDS_SERVICE,
    },
  ]);
  assert.ok(!waits(own));
  // The compiler itself: the compiled action carries the whole list, and a
  // rule that does not go with its action does not compile.
  const { compiled } = parseCompiledApplication(
    hireRelease(hireAuthored([compiledRule()])),
  ).application;
  const text = compiled.stagedArtifacts
    .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
    .join('\n');
  for (const port of ['service', 'charge'])
    assert.ok(
      text.includes(`"rule":{"logicBlockId":"cleaning-rule","port":"${port}"}`),
      `the compiled action does not name ${port}`,
    );
  assert.throws(
    () =>
      hireRelease(
        hireAuthored([
          compiledRule(),
          { kind: 'requireApproval', entity: HIRE, action: 'Returned' },
        ]),
      ),
    'a rule on an action that needs an approval compiled',
  );
});

test('the reader number is written only when a rule is there', () => {
  const floors = (authored: Row) => postingOperationReaderFloors(authored);
  assert.ok(
    floors(hireAuthored([cleaningRule()])).includes(
      COMPANY_RULE_OPERATION_READER,
    ),
  );
  for (const [what, authored] of [
    ['customer B', customerBAuthored()],
    ['after removal', hireAuthored([cleaningRule(), takeOffCleaningRule])],
  ] as const)
    assert.ok(
      !floors(authored).includes(COMPANY_RULE_OPERATION_READER),
      `${what} asks for the reader of a rule`,
    );
});

test('a rule never runs on a save, and the form that takes steps off lists only the action’s own', () => {
  const design = hireAuthored([cleaningRule()]);
  assert.deepEqual(logicBlocksUsedOn(design as never, HIRE), []);
  assert.deepEqual(linkedStepRemovals(design), []);
  assert.equal(linkedStepRemovals(customerBAuthored()).length, 1);
});

test('the approver reads the rule, its steps in order, what it reads, where it does not run, and each example as a sentence', () => {
  const lines = companyRuleReviewLines(
    hireAuthored() as never,
    hireAuthored([cleaningRule()]) as never,
  );
  const text = lines.join('\n');
  for (const sentence of [
    'Adds company rule “Cleaning rule” (cleaning-rule), for this application only.',
    '  > More than 250 hours: the loader goes to service and the cleaning is charged.',
    'It runs when a person presses “Returned” on a Hire, and at no other time: not on a save, not on a timer, and not for a workflow, an import or the assistant.',
    'It reads only “Hours used” of the Hire, as stored.',
    'If one of these fields is empty and the rule needs it, “Returned” waits until it is filled in. If the rule itself cannot be worked out, the person is told so and may go on with “Returned” without its steps; the history says so.',
    '“Found” leads to the same stage, and the rule does not run there.',
    'Example “250 hours”: Hours used 250: nothing to add.',
  ])
    assert.ok(lines.includes(sentence), `missing: ${sentence}\n${text}`);
  assert.match(
    text,
    /It can ask for these steps and no others: 1\. “Needs service” on the Loader.*; 2\. “Raise cleaning charge”/u,
  );
  assert.match(
    text,
    /Example “251 hours”: Hours used 251: asks for “Needs service”.* and “Raise cleaning charge”/u,
  );
  assert.match(text, /It cannot post, issue, approve or act by itself/u);
  assert.match(text, / {2}\| const over = input\.hours > 2500;/u);
  assert.deepEqual(
    companyRuleReviewLines(
      hireAuthored([cleaningRule()]) as never,
      hireAuthored() as never,
    ),
    [
      'Takes off company rule “Cleaning rule” (cleaning-rule): “Returned” no longer asks for its steps. Records it already moved or made stay as they are.',
    ],
  );
  // A workflow that presses the action is named: a person must read the steps
  // from now on. Where the action had steps of its own that was so before.
  const workflow = {
    workflows: [
      {
        workflowId: 'close-hires',
        grants: { operations: [RETURNED_OP], queries: [] },
      },
    ],
  };
  const refusedWorkflow = (from: Row) =>
    companyRuleReviewLines(
      { ...from, ...workflow } as never,
      {
        ...from,
        ...workflow,
        logicBlocks: hireAuthored([cleaningRule()]).logicBlocks,
      } as never,
    ).filter((line) => line.includes('close-hires'));
  assert.deepEqual(refusedWorkflow(hireAuthored()), [
    'From now on “Returned” is refused to the workflow “close-hires”, because a person must read the steps.',
  ]);
  assert.deepEqual(refusedWorkflow(customerBAuthored()), []);
  assert.doesNotMatch(text, /cannot ask the rule yet/u);
  // Nothing about rules is said of an application that has none.
  assert.deepEqual(
    companyRuleReviewLines(
      hireAuthored() as never,
      customerBAuthored() as never,
    ),
    [],
  );
});

test('a changed result of the engine is named by the rule and its example', async () => {
  const { block } = compiledRule();
  assert.deepEqual(await releaseLogicBlockIssues({ logicBlocks: [block] }), []);
  const changed = {
    ...block,
    compiled: {
      executable: (block.compiled as { executable: string }).executable.replace(
        '2500',
        '2400',
      ),
    },
  };
  assert.deepEqual(await releaseLogicBlockIssues({ logicBlocks: [changed] }), [
    '“Cleaning rule”, example “249 hours”: gave {"charge":true,"service":true}, expected {"charge":false,"service":false}.',
    '“Cleaning rule”, example “250 hours”: gave {"charge":true,"service":true}, expected {"charge":false,"service":false}.',
  ]);
});
