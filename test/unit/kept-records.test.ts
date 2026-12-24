/**
 * JOB-RIGHT-1: "what was agreed stays" and "no longer offered, old records
 * keep it", as Customize, the assistant and the approver see them; and the
 * refusal of a second action into the stage that posts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { PARTS_SETTLED_OPERATION_READER } from '../../packages/canonical-model/src/move-condition.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  unpostedEntrances,
  unpostedMoveSentence,
} from '../../packages/canonical-model/src/posting-entrances.js';
import {
  declaresKeptRecords,
  keptRecordLines,
  keptRecordsProblem,
  KEPT_SENTENCES,
  keptWhileWords,
  KEPT_RECORDS_OPERATION_READER,
} from '../../packages/canonical-model/src/kept-records.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  keptLinksKind,
  keptWhileKind,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  KEPT,
  keptPatches,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import {
  FIGURES_RULE,
  FIGURES_SETUP,
} from '../helpers/kept-figures-fixture.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { partOf, tryParts } from '../helpers/part-pairs-run.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const TYPES = { kind: 'changeSet', patches: keptPatches() };
const apply = (...changes: unknown[]) =>
  customization.applyCustomizationPatches(base, [TYPES, ...changes].map(parse));
const authored = (...changes: unknown[]) => {
  const applied = apply(...changes);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 400),
  );
  return (applied as { authored: Json }).authored;
};
const refused = (...changes: unknown[]) => {
  const outcome = apply(...changes);
  assert.equal(outcome.status, 'refused');
  return outcome as { code: string; message: string };
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never);
const operationCatalogReader = (
  source: Parameters<typeof postingOperationReaderFloors>[0],
) => Math.max(0, ...postingOperationReaderFloors(source));
const targetsOf = (source: Json) =>
  customization.customizationTargets(normal(source) as never);

test('the shipped application holds nothing new: its bytes are what they were', () => {
  const text = readFileSync(
    resolve('apps/web/release/app.authored.json'),
    'utf8',
  );
  assert.doesNotMatch(text, /"keeps"|"partsBack"|"partsBilled"/u);
});

test('a design without either rule holds nothing new', () => {
  const plain = authored();
  assert.equal(declaresKeptRecords(plain), false);
  assert.doesNotMatch(JSON.stringify(normal(plain)), /"keeps"/u);
  assert.equal(keptRecordsProblem(plain), null);
});

test('both rules are written on the Archive operation, and taken off again to the same bytes', () => {
  const plain = authored();
  const ruled = authored(KEPT.while, KEPT.links);
  assert.equal(declaresKeptRecords(ruled), true);
  assert.equal(keptRecordsProblem(normal(ruled)), null);
  assert.ok(
    operationCatalogReader(normal(ruled)) >= KEPT_RECORDS_OPERATION_READER,
  );
  assert.ok(
    operationCatalogReader(normal(plain)) < KEPT_RECORDS_OPERATION_READER,
  );
  const off = authored(
    KEPT.while,
    KEPT.links,
    { ...KEPT.while, states: [], linkedStates: [], actions: [] },
    { ...KEPT.links, links: [] },
  );
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('the approver reads what stays, which actions still take it out, and what it means to end one', () => {
  const plain = normal(authored());
  const ruled = normal(authored(KEPT.while, KEPT.links));
  const [stays, ends] = keptRecordLines(plain, ruled);
  assert.equal(
    [stays, ends].sort().join('\n'),
    [
      'A Kinds of work record can be archived while Tasks still name it: it is then no longer offered. Old Tasks keep it, with its name and what they read from it, and can still be edited. Nobody can choose it for a new one. Restoring it offers it again.',
      'While the linked Jobs is Agreed or Closed, a Sections record that is Included stays as it is: nobody can edit, archive or restore it, link it to another Jobs, or add, change or remove its lines. “Include” and “Leave out” are refused then too. No other Sections record can be made or linked there.',
    ].join('\n'),
  );
  assert.deepEqual(keptRecordLines(ruled, ruled), []);
  assert.equal(keptRecordLines(ruled, plain).length, 2);
});

test('the approver reads which actions are judged by what they change', () => {
  const made = composeSteps([...FIGURES_SETUP]).authored;
  const ruled = composeSteps([...FIGURES_SETUP, FIGURES_RULE]).authored;
  assert.deepEqual(keptRecordLines(made, ruled), [
    'While the linked Jobs is Agreed or Closed, a Sections record that is Included, Seen or Aside stays as it is: nobody can edit, archive or restore it, link it to another Jobs, or add, change or remove its lines. “Include” is refused then too. “Approve” and “Withdraw” still work, and change what is Included, Seen or Aside. “Look over”, “Look again”, “Set aside” and “Count again”, “Finish”, “Finish with an extra”, “Not finished”, “Drop” and “Take up again” on its Tasks, “Skip” and “Need again” on its Materials and “Skip” and “Need again” on its Outside work still work, but one is refused when it would change “Price” of the Jobs or “Tasks to do and done” or “Outside cost” of the Sections record, or which lines count there. “Hours done” and “Materials needed” of the Sections record can still change. A new Sections record can still be made there.',
  ]);
});

test('a refusal names an action that is possible from where the records stand', () => {
  const { authored: design } = composeSteps([...FIGURES_SETUP]);
  const { entity, linkedStates, states, actions } = FIGURES_RULE.draft();
  const says = (own: string, linked: string | null) =>
    KEPT_SENTENCES.figures(
      keptWhileWords(
        design,
        entity,
        {
          relationId: KEPT.while.link,
          linkedEntityId: 'northstar.app:entity.custom_jobs',
          linkedStateIds: linkedStates,
          stateIds: states,
          transitionIds: actions,
        },
        {
          own: `northstar.app:state.${SECTIONS}_${own}`,
          linked: linked && `northstar.app:state.custom_jobs_${linked}`,
        },
      ),
      ['Price'],
    )
      .split('Nothing was changed. ')
      .at(-1);
  assert.equal(
    says('included', 'closed'),
    'Use “Withdraw” on the Sections record instead.',
  );
  assert.equal(
    says('seen', 'agreed'),
    'To change it, first use “Back to quote” on the Jobs.',
  );
  assert.equal(
    says('seen', 'closed'),
    'No action of the Jobs leads back from where it is now.',
  );
  // Where the job stands is not told to who may not open it.
  assert.equal(says('seen', null), 'Ask somebody who may open the Jobs.');
});

test('what cannot be kept is refused in words', () => {
  const state = (local: string) => `northstar.app:state.${local}`;
  const cases: [unknown[], RegExp][] = [
    [[{ ...KEPT.while, states: [] }], /at least one stage on each side/u],
    [
      [{ ...KEPT.while, states: [state(`${SECTIONS}_new`)] }],
      /The first stage of a record type is not one of them/u,
    ],
    [
      [{ ...KEPT.while, linkedStates: [state('custom_jobs_quote')] }],
      /The first stage of a record type is not one of them/u,
    ],
    [[KEPT.while, KEPT.while], /already stays as it is/u],
    [
      [
        {
          ...KEPT.while,
          actions: ['northstar.app:transition.custom_jobs_agree'],
        },
      ],
      /does not touch the stages you ticked/u,
    ],
    [
      [{ ...KEPT.while, states: [], linkedStates: [], actions: [] }],
      /no such rule to take off/u,
    ],
    [
      [{ ...KEPT.while, entity: 'northstar.app:entity.party' }],
      /a record type you built/u,
    ],
    [
      [{ ...KEPT.links, entity: 'northstar.app:entity.party' }],
      /a record type you built/u,
    ],
    [
      [
        {
          ...KEPT.links,
          links: ['northstar.app:relation.custom_sections_job'],
        },
      ],
      /cannot stay when a Kinds of work record is archived/u,
    ],
    [[KEPT.links, KEPT.links], /can already be archived/u],
    // The Job a Section stays with is itself never archived from under it.
    [
      [
        KEPT.while,
        {
          kind: 'declareKeptLinks',
          entity: 'northstar.app:entity.custom_jobs',
          links: [KEPT.while.link],
        },
      ],
      /cannot stay when a Jobs record is archived/u,
    ],
  ];
  for (const [changes, says] of cases)
    assert.match(refused(...changes).message, says);
});

test('the compiler refuses a rule the writer could not decide', () => {
  const broken = authored(KEPT.while);
  const archive = (broken.operations as Json[]).find(
    (o) => (o.effect as Json).keeps,
  )!;
  const rule = ((archive.effect as Json).keeps as { whileLinked: Json[] })
    .whileLinked[0]!;
  rule.stateIds = [`northstar.app:state.${SECTIONS}_new`];
  assert.match(keptRecordsProblem(broken)!.rule, /never in the first stage/u);
});

test('an action the customer decides, and a lifecycle the platform moves, are never said to be stopped', () => {
  const design = authored(KEPT.while);
  (design as { customerLinks?: Json[] }).customerLinks = [
    {
      lifecycle: 'active',
      purpose: {
        kind: 'decide',
        approveOperationId: `northstar.app:operation.${SECTIONS}_action_include`,
        declineOperationId: `northstar.app:operation.${SECTIONS}_action_leave_out`,
      },
    },
  ];
  assert.match(
    keptRecordsProblem(design)!.rule,
    /an action a customer decides on a link is one of them/u,
  );
  assert.match(
    keptRecordsProblem(authored(KEPT.while), new Set())!.rule,
    /from a type only its own actions move/u,
  );
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(authored());
  for (const [kind, member, form] of [
    [
      keptWhileKind,
      KEPT.while,
      Object.fromEntries([
        ...KEPT.while.linkedStates.map((id) => [`linkedStates:${id}`, 'yes']),
        ...KEPT.while.states.map((id) => [`states:${id}`, 'yes']),
      ]),
    ],
    [
      keptLinksKind,
      KEPT.links,
      Object.fromEntries(KEPT.links.links.map((id) => [`links:${id}`, 'yes'])),
    ],
  ] as const) {
    const offers = customization.changeKindOffers(kind, targets);
    const offer = offers.find(
      (one) => (one as { entityId: string }).entityId === member.entity,
    );
    assert.ok(offer, kind.kind);
    const input = customization.changeKindFormInput(
      kind,
      offer,
      form as Record<string, string>,
    );
    assert.deepEqual(input, member);
    let at = 0;
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: [kind.kind] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: member },
    ];
    const drafted = await customization.draftPatchFromRequest(
      {
        modelId: 'kept-records',
        next: () => {
          const answer = answers[at];
          at += 1;
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer ? [{ id: `c${String(at)}`, ...answer }] : [],
          });
        },
      } as unknown as customization.DraftingModel,
      'What was agreed must stay',
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in drafted && drafted.status === 'parsed',
      JSON.stringify(drafted).slice(0, 400),
    );
    assert.deepEqual(
      drafted.patch,
      customization.changeKindMembers(kind, input, targets)[0],
    );
  }
});

test('an action beside the one that posts is refused, whichever comes last', () => {
  const says =
    /“Agree by phone” would bring Orders to “Agreed” and post nothing to the books: only “Agree” posts there\./u;
  for (const order of [
    ['stage.plain', 'books.order', 'stage.second'],
    ['stage.plain', 'stage.second', 'books.order'],
  ]) {
    const tried = tryParts(order.map(partOf));
    assert.notEqual(tried.stage, 'worked', order.join());
    assert.match(tried.said ?? '', says);
  }
});

test('an app that has such an action already is left as it is, and can still be changed', () => {
  const two = tryParts(['stage.plain', 'books.order'].map(partOf)).authored!;
  const machine = (two.stateMachines as Json[]).find((m) =>
    String((m.entity as Json).targetId).endsWith('custom_orders'),
  )!;
  assert.deepEqual(unpostedEntrances(two), []);
  const agree = (machine.transitions as Json[]).find(
    (t) => t.label === 'Agree',
  )!;
  (machine.transitions as Json[]).push({
    ...agree,
    label: 'Agree by phone',
    transitionId: `${String(agree.transitionId)}_by_phone`,
  });
  assert.equal(unpostedEntrances(two).length, 1);
  const more = parse({
    kind: 'addRecordType',
    label: 'Notes',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  });
  assert.equal(
    customization.applyCustomizationPatches(two, [more]).status,
    'applied',
  );
});

test('a runtime that cannot read the two new waits refuses the release', () => {
  const floors = (parts: readonly string[]) => {
    const tried = tryParts(parts.map(partOf));
    assert.equal(tried.stage, 'worked', tried.said);
    return operationCatalogReader(normal(tried.authored!));
  };
  const stock = ['stage.plain', 'stock.lines'];
  assert.ok(floors(stock) < PARTS_SETTLED_OPERATION_READER);
  assert.ok(
    floors([...stock, 'rule.partsBack']) >= PARTS_SETTLED_OPERATION_READER,
  );
});

test('only an action a record can make unposted is said not to post', () => {
  const N = 'northstar.app:';
  const move = (name: string, from: string, to: string) => ({
    operationId: `${N}operation.${name}`,
    lifecycle: 'active',
    label: name,
    effect: {
      kind: 'transitionStateEffect',
      entity: { targetId: `${N}entity.bill` },
      transition: { targetId: `${N}transition.${name}` },
      fromStateId: from,
      toStateId: to,
    },
  });
  const plain = [
    move('ready', 'draft', 'ready'),
    move('not_ready', 'ready', 'draft'),
    move('issue', 'ready', 'issued'),
    move('pay', 'issued', 'paid'),
    move('open_again', 'paid', 'issued'),
  ];
  const second = [...plain, move('by_phone', 'draft', 'issued')];
  const queries = {
    postingRules: {
      rules: [
        {
          sourceTypeId: `${N}entity.bill`,
          post: { transitionId: `${N}transition.issue`, toStateId: 'issued' },
        },
      ],
    },
  };
  const says = (operations: unknown[], name: string) =>
    unpostedMoveSentence(queries, { operations }, `${N}operation.${name}`);
  for (const name of ['issue', 'open_again', 'pay', 'ready'])
    assert.equal(says(plain, name), null, name);
  // Beside an action that skips the posting, the way back in skips it too.
  for (const name of ['by_phone', 'open_again'])
    assert.match(says(second, name) ?? '', /does not write to the books/u);
  assert.equal(says(second, 'issue'), null);
});

test('a total over records that only link to a kept record is refused, whichever comes last', () => {
  const N = 'northstar.app:';
  const outside = [
    {
      kind: 'addRecordType',
      label: 'Outside work',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        {
          label: 'Cost',
          type: 'money',
          currency: { kind: 'fixed', code: 'CAD' },
          required: true,
        },
        { label: 'Hours', type: 'decimal', scale: 2, required: true },
      ],
    },
    {
      kind: 'addLink',
      entity: `${N}entity.custom_outside_work`,
      target: `${N}entity.${SECTIONS}`,
      label: 'Section',
      required: false,
    },
  ];
  const total = (of: string, label: string, through: string, adds: string) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${N}entity.${of}`,
    value: {
      kind: 'total',
      label,
      relationId: `${N}relation.${through}`,
      operator: 'sum',
      aggregandFieldId: `${N}field.${adds}`,
    },
  });
  const by = (label: string, adds: string) =>
    total(SECTIONS, label, 'custom_outside_work_section', adds);
  const cost = by('Outside cost', 'custom_outside_work_cost');
  const hours = by('Outside hours', 'custom_outside_work_hours');
  const taken = total(
    'custom_jobs',
    'Hours to come',
    `${SECTIONS}_job`,
    `${SECTIONS}_outside_hours`,
  );
  const money =
    /A Sections record stays as it was agreed with its Jobs, but its total “Outside cost” adds Outside work records that only link to it\. Those can still be changed.*Make them lines of the Sections record, leave that total out, or do without the rule/u;
  for (const changes of [
    [cost, KEPT.while],
    [KEPT.while, cost],
  ])
    assert.match(refused(...outside, ...changes).message, money);
  // Hours are no money, and nobody agreed on them.
  authored(...outside, hours, KEPT.while);
  // Until the job takes them.
  for (const changes of [
    [hours, taken, KEPT.while],
    [KEPT.while, hours, taken],
  ])
    assert.match(
      refused(...outside, ...changes).message,
      /its total “Outside hours” adds Outside work records .*\(“Hours to come” of the Jobs\)/u,
    );
  // Without the rule nothing is asked.
  authored(...outside, cost, hours, taken);
  // And the compiler refuses a design that says it anyway.
  const design = authored(...outside, cost);
  const ruled = authored(...outside, KEPT.while);
  assert.equal(keptRecordsProblem(ruled), null);
  assert.match(
    keptRecordsProblem({ ...ruled, rollups: design.rollups })?.rule ?? '',
    money,
  );
});
