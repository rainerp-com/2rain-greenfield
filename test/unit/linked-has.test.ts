/**
 * OUTSIDE-1-A3 without a database: what an action can need to be named by, what
 * a design keeps and refuses, what the approver, the form and the assistant
 * read, and that it stays closed. All of it on record types a company made.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  askedNow,
  compiledAskedWhen,
} from '../../packages/canonical-model/src/asked-when.js';
import {
  ConditionSchema,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import {
  declaresLinkedHas,
  linkedHasOffers,
} from '../../packages/canonical-model/src/linked-has.js';
import {
  LINKED_HAS_OPERATION_READER,
  linkedHasKey,
} from '../../packages/canonical-model/src/linked-has-schema.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledMoveConditions,
  moveConditionProblem,
} from '../../packages/canonical-model/src/move-condition.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import { asksFactElsewhere } from '../../packages/customization/src/record-fact-draft.js';
import { linkedHasFact } from '../../packages/postgres-provider/src/linked-has.js';
import {
  everyKindOpened,
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { recordFactForms } from '../../apps/web/src/record-fact-forms.js';
import {
  linkedHasQuestion,
  linkedHasSubmission,
  namerRows,
} from '../../apps/web/src/linked-has-forms.js';
import { askedOfRecords } from '../../apps/web/src/customize-screen.js';
import {
  field,
  HAS_PERMIT,
  LINKED_HAS_DESIGN,
  LINKED_HAS_RULES,
  needs,
  not,
  OF_ITSELF,
  OF_VENDLE,
  PERMIT,
  QUIMBY,
  relation,
  state,
  text,
  VENDLE,
} from '../helpers/linked-has-design.js';

type Row = Record<string, unknown>;
const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify(read));
  return read.patch;
};
const applied = (base: Row, patches: readonly unknown[]) =>
  applyCustomizationPatches(base, patches.map(parsed));
const made = applied(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row,
  LINKED_HAS_DESIGN,
);
assert.ok(made.status === 'applied', JSON.stringify(made));
const BASE = made.authored as Row;
const authored = (...patches: readonly unknown[]): Row => {
  const next = applied(BASE, patches);
  assert.ok(next.status === 'applied', JSON.stringify(next));
  return next.authored as Row;
};
const refused = (...patches: readonly unknown[]): string => {
  const next = applied(BASE, patches);
  assert.ok(next.status !== 'applied', 'it was not refused');
  return JSON.stringify(next);
};
const normalized = (design: Row) =>
  normalizeApplicationPackage(
    design as Parameters<typeof normalizeApplicationPackage>[0],
  );
const machineOf = (design: Row) =>
  (design.stateMachines as Row[]).find(
    (one) => (one.entity as { targetId: string }).targetId === QUIMBY,
  )!;
const moveOf = (design: Row, label: string) =>
  (machineOf(design).transitions as Row[]).find((one) => one.label === label)!;
const targets = customizationTargets(normalized(BASE) as never);
const target = targets.guardMoves!.find((one) => one.entityId === QUIMBY)!;

test('what names the record or a linked one is offered, also where every company shares that one', () => {
  assert.deepEqual(
    linkedHasOffers(normalized(BASE), QUIMBY)
      .map((one) => [
        one.through ?? null,
        one.label,
        one.states.length,
        one.theirDays.map(({ label }) => label),
        one.ownDays.map(({ label }) => label),
      ])
      .map((one) => JSON.stringify(one))
      .sort(),
    [
      ['Member', 'Lesson', 2, ['Holds until'], ['Ends on', 'Back at']],
      ['Member', 'Quimby', 11, ['Ends on', 'Back at'], ['Ends on', 'Back at']],
      [
        'Vendle',
        'Permit',
        3,
        ['Good until', 'Good till'],
        ['Ends on', 'Back at'],
      ],
      ['Vendle', 'Quimby', 11, ['Ends on', 'Back at'], ['Ends on', 'Back at']],
      [null, 'Permit', 3, ['Good until', 'Good till'], ['Ends on', 'Back at']],
    ].map((one) => JSON.stringify(one)),
  );
  // A record of every company has none of whose company it could be asked.
  assert.deepEqual(linkedHasOffers(normalized(BASE), VENDLE), []);
});

test('two links of one type to the same record are told apart', () => {
  const design = authored({
    kind: 'addLink',
    entity: PERMIT,
    label: 'Issuer',
    target: VENDLE,
  });
  assert.deepEqual(
    linkedHasOffers(normalized(design), QUIMBY)
      .filter(({ through, label }) => through && label.startsWith('Permit'))
      .map(({ label }) => label)
      .sort(),
    ['Permit (Issuer)', 'Permit (Vendle)'],
  );
});

test('a design keeps it, a release carries it, and it asks for its own reader', () => {
  const design = normalized(authored(...LINKED_HAS_RULES)) as unknown as Row;
  assert.equal(
    moveConditionProblem(design, guardableMachineIds(design as never)),
    null,
  );
  const [condition] = compiledMoveConditions(
    design,
    machineOf(design) as never,
    moveOf(design, 'Open it'),
  )!;
  assert.deepEqual(condition, {
    kind: 'linkedHas',
    through: {
      relationId: relation('quimby_vendle'),
      entityId: VENDLE,
      words: 'Vendle',
      nameFieldId: field('vendle_name'),
      readQueryId: 'northstar.app:query.custom_vendle_get',
    },
    relationId: relation('permit_vendle'),
    sourceEntityId: PERMIT,
    label: 'Permit',
    sourceStateFieldId:
      condition?.kind === 'linkedHas' ? condition.sourceStateFieldId : '',
    stateIds: [state('permit_accepted')],
    until: {
      theirs: { fieldId: field('permit_good_until'), label: 'Good until' },
      own: { fieldId: field('quimby_ends_on'), label: 'Ends on' },
    },
    readQueryId: 'northstar.app:query.custom_permit_get',
    otherwise: 'refuse',
  });
  assert.equal(declaresLinkedHas(design), true);
  assert.ok(
    postingOperationReaderFloors(design as never).includes(
      LINKED_HAS_OPERATION_READER,
    ),
  );
  // "Asked only when" alone asks for it too; without either nothing changes.
  assert.equal(
    declaresLinkedHas(
      authored(needs('Note it', text('note'), { askedWhen: HAS_PERMIT })),
    ),
    true,
  );
  assert.equal(declaresLinkedHas(BASE), false);
});

test('what cannot be asked is refused in words', () => {
  const wrong = (requires: object, over: Row = {}) =>
    refused(needs('Open it', requires, over));
  assert.match(
    wrong({ ...OF_VENDLE, named: relation('lesson_member') }),
    /No record type with stages names what that link of Quimby leads to/u,
  );
  assert.match(
    wrong({ ...OF_VENDLE, states: ['Lost'] }),
    /Permit has no stage \\"Lost\\"\. Its stages are: Waiting, Accepted, Withdrawn/u,
  );
  assert.match(
    wrong({
      ...OF_VENDLE,
      until: { ...OF_VENDLE.until, theirs: field('permit_name') },
    }),
    /Permit has no such date/u,
  );
  assert.match(
    wrong({
      ...OF_VENDLE,
      until: { ...OF_VENDLE.until, own: field('quimby_note') },
    }),
    /Quimby has no such date/u,
  );
  assert.match(
    refused(needs('Open it', OF_VENDLE), needs('Open it', OF_VENDLE)),
    /already looks at this/u,
  );
  // One line of a list is asked of itself, never of what names the record.
  assert.equal(
    parseCustomizationPatch(
      needs('Note it', text('note'), {
        askedWhen: {
          kind: 'someLine',
          schemaVersion: 'v6',
          relationId: relation('quimby_member'),
          term: HAS_PERMIT,
        },
      }),
    ).status === 'parsed',
    false,
  );
  // No list, report or part of a page takes it.
  assert.equal(ConditionSchema.safeParse(HAS_PERMIT).success, false);
  assert.equal(
    asksFactElsewhere({ kind: 'saveListView', where: HAS_PERMIT }),
    true,
  );
});

test('a date that is taken off later cannot leave the rule asking for nothing', () => {
  const design = structuredClone(authored(needs('Open it', OF_VENDLE)));
  (design.fields as Row[]).find(
    ({ fieldId }) => fieldId === field('permit_good_until'),
  )!.lifecycle = 'retired';
  assert.match(
    moveConditionProblem(design, guardableMachineIds(design as never))!.rule,
    /Permit has no such date/u,
  );
});

test('the approver reads all of it', () => {
  const [line] = moveConditionLines(
    BASE as never,
    authored(needs('Open it', OF_VENDLE)) as never,
  );
  assert.equal(
    line,
    'Open it on Quimby is refused unless there is a Permit record that names its Vendle and is Accepted, with “Good until” not before its “Ends on”. One is enough. A Quimby that names no Vendle is refused too. Where that date is empty it does not count, and a Quimby whose own date is empty is refused too. Only one of the same company counts, never an archived one. When doubles are merged, a finished one that still names the old record does not count. Everybody reads what is missing; which records there are and how they stand is told only to a person who may read them. It is looked at when the action is made: what happens to that record afterwards changes nothing here.',
  );
});

test('there is one, there is none, and nobody can tell', () => {
  const asked = (when: object, truth?: 'true' | 'false' | 'unknown') => {
    const found = compiledAskedWhen(
      normalized(BASE),
      QUIMBY,
      when as unknown as Condition,
    );
    assert.ok(!('rule' in found), JSON.stringify(found));
    assert.equal(found.namers?.length, 1);
    return askedNow(
      found,
      new Map(),
      new Map(),
      null,
      truth && new Map([[linkedHasKey(HAS_PERMIT), truth]]),
    );
  };
  assert.deepEqual(
    (['true', 'false', 'unknown', undefined] as const).map((truth) => [
      asked(HAS_PERMIT, truth),
      asked(not(HAS_PERMIT), truth),
    ]),
    [
      [true, false],
      [false, true],
      [true, true],
      [true, true],
    ],
    'OUTSIDE-1-A3 truth',
  );
});

test('the form asks which record, then its stages and dates', () => {
  const form = recordFactForms(target).find(
    ({ requires }) => requires === 'linkedHas',
  )!;
  assert.equal(form.choices, undefined);
  const first = linkedHasQuestion(target, {
    requires: 'linkedHas',
    operationId: target.moves[0]!.operationId,
  })!;
  assert.deepEqual(
    [...first.ask.matchAll(/<option[^>]*>([^<]*)/gu)]
      .map(([, label]) => label)
      .sort(),
    [
      'Lesson that names its Member',
      'Permit that names its Vendle',
      'Permit that names the Quimby itself',
      'Quimby that names its Member',
      'Quimby that names its Vendle',
    ],
  );
  const chosen = {
    requires: 'linkedHas',
    named: `${relation('quimby_vendle')}|${relation('permit_vendle')}`,
    operationId: target.moves[0]!.operationId,
    askedOf: 'some',
  };
  const asks = linkedHasQuestion(target, chosen)!;
  assert.match(asks.ask, /name="askedOf" value="some"/u);
  assert.match(asks.ask, /Accepted/u);
  assert.doesNotMatch(asks.ask, /role="alert"/u);
  const half = {
    ...chosen,
    namedSaid: 'yes',
    [`stage:${state('permit_accepted')}`]: 'on',
    untilTheirs: OF_VENDLE.until.theirs,
  };
  assert.match(linkedHasQuestion(target, half)!.ask, /role="alert"/u);
  const whole = { ...half, untilOwn: OF_VENDLE.until.own };
  assert.equal(linkedHasQuestion(target, whole), null);
  assert.deepEqual(linkedHasSubmission(target, whole), OF_VENDLE);
});

test('and the page "asked only when" has rows for it', () => {
  const page = {
    kind: 'guardMove',
    operationId: target.moves[0]!.operationId,
    askedOf: 'some',
    askedSaid: 'yes',
    asked_match: 'all',
    namer1Is: 'none',
    namer1Of: `${relation('quimby_vendle')}|${relation('permit_vendle')}`,
    namer1Stages: 'accepted',
    namer1Theirs: OF_VENDLE.until.theirs,
    namer1Own: OF_VENDLE.until.own,
  };
  assert.deepEqual(askedOfRecords(target, page as never), {
    askedWhen: not(HAS_PERMIT),
  });
  const filled = {
    asked_test_1_of: field('quimby_note'),
    asked_test_1_is: 'filled',
  };
  assert.deepEqual(
    (
      askedOfRecords(target, { ...page, ...filled } as never) as unknown as {
        askedWhen: { kind: string; terms: Row[] };
      }
    ).askedWhen.terms.map(({ kind }) => kind),
    ['required', 'not'],
  );
  // What is not clear is said, and nothing is drafted by half of it.
  for (const [over, said] of [
    [{ namer1Stages: 'Lost' }, /has no stage “?"?Lost/u],
    [{ namer1Own: '' }, /both dates or none/u],
    [{ namer1Theirs: field('lesson_holds_until') }, /Permit has no such date/u],
  ] as const) {
    const again = askedOfRecords(target, {
      ...page,
      ...filled,
      ...over,
    } as never);
    assert.ok(again && 'ask' in again);
    assert.match(again.ask.replaceAll('&quot;', '"'), said);
  }
  assert.match(namerRows(target, {}), /Or by a record that names it/u);
});

test('the assistant says it with listed IDs', async () => {
  const { kind, ...wanted } = OF_VENDLE;
  void kind;
  const action = target.moves.find(({ label }) => label === 'Open it')!;
  let told = '';
  const drafted = (over: Row) => {
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['guardMove'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'guardMove',
          entity: QUIMBY,
          action: action.operationId,
          ...over,
        },
      },
    ];
    return draftPatchFromRequest(
      {
        modelId: 'linked-has-scripted',
        next(...of: readonly unknown[]) {
          told += JSON.stringify(of);
          const answer = answers.shift();
          return Promise.resolve({
            text: '',
            toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
          });
        },
      },
      'Open it only with an accepted permit that is good until the end',
      targets,
    );
  };
  const right = await drafted({ linkedHas: wanted });
  assert.ok(
    'status' in right && right.status === 'parsed',
    JSON.stringify(right),
  );
  assert.deepEqual(right.patch, parsed(needs('Open it', OF_VENDLE)));
  // What names a type is listed once, however many types link to it.
  assert.match(told, /custom_vendle is named by [^;]*custom_permit_vendle/u);
  assert.match(
    told,
    /linkedHas is possible [^;]*with link northstar\.app:relation\.custom_quimby_vendle/u,
  );
  for (const wrong of [
    { linkedHas: { ...wanted, named: relation('none') } },
    { linkedHas: wanted, notBooked: true },
  ]) {
    const no = await drafted(wrong);
    assert.ok(!('status' in no && no.status === 'parsed'), JSON.stringify(no));
  }
});

test('it waits for its own review, alone and in a set, whatever is opened', () => {
  const open = openedKinds(['guardMove', 'addField']);
  const beside = {
    kind: 'addField',
    entity: QUIMBY,
    field: { label: 'Left on', type: 'date' },
  };
  const linked = needs('Open it', {
    kind: 'linkedIn',
    link: relation('permit_quimby'),
    states: ['Open'],
  });
  const set = (one: object) =>
    partWaits({ kind: 'changeSet', patches: [one, beside] }, open);
  assert.equal(set(linked), false);
  for (const requires of [OF_VENDLE, OF_ITSELF]) {
    const change = needs('Open it', requires);
    assert.equal(
      everyKindOpened(parsed(change), open),
      false,
      'OUTSIDE-1-A3 closed',
    );
    assert.equal(set(change), true, 'OUTSIDE-1-A3 closed set');
    // The reader of a set of a ready form refuses it before that.
    assert.notEqual(
      parseCustomizationPatch({ kind: 'changeSet', patches: [change, beside] })
        .status,
      'parsed',
    );
  }
});

test('one that came into its stage between two looks is no error of the program: the person tries again', async () => {
  const column = (canonicalFieldId: string, physicalName: string) => ({
    canonicalFieldId,
    physicalName,
  });
  const kept = (entityId: string, physicalTableName: string) => ({
    entityId,
    physicalTableName,
    recordIdentity: { column: 'record_id' },
    legalEntity: { column: 'company_id' },
    archive: { archivedAtColumn: 'archived_at' },
    columns: [column(`${entityId}.stage`, 'stage')],
  });
  const [own, paper] = ['x.y:entity.own', 'x.y:entity.paper'];
  // First nothing counts; then the list finds one, accepted meanwhile or not.
  const fact = (found: string) => {
    const answers = [
      [{ named: 'r', there: true, day: null }],
      [],
      [],
      [{ id: 'p', state: found }],
    ];
    return linkedHasFact({
      client: {
        query: () => Promise.resolve({ rows: answers.shift() ?? [] }),
      },
      storage: {
        entities: [kept(own, 'own'), kept(paper, 'paper')],
        relations: [
          {
            relationId: 'x.y:relation.of',
            sourceEntityId: paper,
            relationColumn: { physicalName: 'of' },
          },
        ],
      },
      given: { entityId: own, recordId: 'r', company: 'c', subject: 'Q' },
      condition: {
        kind: 'linkedHas',
        relationId: 'x.y:relation.of',
        sourceEntityId: paper,
        sourceStateFieldId: `${paper}.stage`,
        stateIds: ['accepted'],
        label: 'Permit',
        otherwise: 'refuse',
      },
      names: {
        state: (_: string, id: string) => id,
        told: () => Promise.resolve(() => ({ title: 'P1' })),
      },
    } as never);
  };
  await assert.rejects(fact('accepted'), /Try again/u);
  assert.match(JSON.stringify(await fact('waiting')), /There is none\./u);
});
