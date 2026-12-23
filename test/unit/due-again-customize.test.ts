/**
 * SERVICE-DUE-1 in Customize: what each of the two kinds writes, what it
 * refuses and in which words, that a design without them keeps its bytes, that
 * an older runtime is refused, and that the form and the scripted AI drafter
 * propose the same member.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DUE_AGAIN_OPERATION_READER,
  bindDueAgain,
  canonicalize,
  nameLocal,
  dueAgainProblem,
  dueRulesBehind,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  dueKind,
  meterReadingKind,
} from '../../packages/customization/src/change-kinds/index.js';
import { dueAgainChangeSentences } from '../../packages/customization/src/due-again-offers.js';
import {
  requireMeterReading,
  type MeterWrite,
} from '../../packages/postgres-provider/src/meter-readings.js';
import { BUILD_CASES, dueDraftProblem } from '../agent/build-eval-cases.js';
import {
  DUE,
  applyDueChain,
  checkDue,
  createJob,
  dueAuthored,
  dueChain,
  dueDefinition,
  dueTypes,
  jobReading,
  plainReading,
  serviceDue,
} from '../helpers/due-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const types = { kind: 'changeSet', patches: dueTypes() };
const live = dueDefinition();
const before = dueAuthored([types]);
const withReadings = dueAuthored([types, jobReading(), plainReading()]);
/** Applies one member over a design and gives its refusal, or null. */
const refusal = (over: Json, member: Json): string | null => {
  const applied = applyDueChain([member], structuredClone(over));
  if (applied.status === 'applied') return null;
  assert.equal(applied.status, 'refused', JSON.stringify(applied));
  const { code, message } = applied as { code: string; message: string };
  assert.equal(
    code,
    member.kind === 'declareDue'
      ? 'CUSTOMIZE_DUE_INVALID'
      : 'CUSTOMIZE_METER_READING_INVALID',
  );
  return message;
};

test('both kinds write one entry each and give nobody a permission', () => {
  const after = dueAuthored([
    types,
    jobReading(),
    plainReading(),
    serviceDue(),
  ]);
  for (const key of Object.keys(after))
    if (key !== 'meterReadings' && key !== 'dueRules')
      assert.equal(
        canonicalize(after[key] as never),
        canonicalize(before[key] as never),
        key,
      );
  assert.equal((after.meterReadings as Json[]).length, 2);
  assert.equal((after.dueRules as Json[]).length, 1);
});

test('a design without them keeps its bytes and its reader', () => {
  const plain = dueDefinition([types]);
  assert.ok(!('dueRules' in plain) && !('meterReadings' in plain));
  assert.ok(
    !postingOperationReaderFloors(plain).includes(DUE_AGAIN_OPERATION_READER),
  );
  assert.deepEqual(dueAgainChangeSentences(before, before), []);
  // Taking the last rule off leaves no empty list behind.
  const taken = applyDueChain(
    [
      {
        kind: 'declareDue',
        entity: DUE.plan,
        followUp: DUE.relation('job_plan'),
        label: DUE.service,
        remove: 'yes',
      },
    ],
    dueAuthored(),
  );
  assert.equal(taken.status, 'applied');
  assert.ok(!('dueRules' in (taken as { authored: Json }).authored));
});

test('a design with them asks for a runtime that keeps them', () => {
  assert.deepEqual(postingOperationReaderFloors(live), [
    DUE_AGAIN_OPERATION_READER,
  ]);
  assert.ok(
    postingOperationReaderFloors(dueDefinition([types, jobReading()])).includes(
      DUE_AGAIN_OPERATION_READER,
    ),
    'readings alone ask for it too',
  );
});

test('the rule is resolved: who does it, when it is open, which button', () => {
  const [rule] = bindDueAgain(live).rules;
  assert.deepEqual(rule!.followUp.openStateIds, [
    DUE.state('job_open'),
    DUE.state('job_working'),
  ]);
  assert.deepEqual(rule!.followUp.operationIds, [DUE.button]);
  assert.equal(rule!.followUp.readingFieldId, DUE.field('job_hours'));
  assert.equal(rule!.about?.entityId, DUE.machine);
});

test('what does not hold together is refused in words', () => {
  const cases: readonly [Json, Json, RegExp][] = [
    [
      before,
      { ...jobReading(), link: DUE.relation('plan_machine') },
      /Choose the link from Job/u,
    ],
    [
      before,
      { ...jobReading(), readingField: DUE.field('job_reason') },
      /number on Job/u,
    ],
    [
      before,
      { ...jobReading(), dayField: DUE.field('job_hours') },
      /date on Job/u,
    ],
    [
      before,
      { ...jobReading(), reasonField: DUE.field('job_hours') },
      /says why/u,
    ],
    [
      before,
      { ...jobReading(), newMeterField: DUE.field('job_reason') },
      /yes\/no/u,
    ],
    [
      before,
      { ...jobReading(), entity: 'northstar.app:entity.party' },
      /you built/u,
    ],
    [withReadings, jobReading(), /already records a reading of Hours/u],
    [withReadings, { ...jobReading(), meter: ' hours ' }, /already records/u],
    [before, serviceDue(), /Nothing records a reading of Hours/u],
    [
      withReadings,
      serviceDue({ doneStates: [DUE.state('job_open')] }),
      /a new one is not done/u,
    ],
    [
      withReadings,
      serviceDue({ doneStates: [] }),
      /stages that mean it is done/u,
    ],
    [
      withReadings,
      serviceDue({ doneDay: DUE.field('job_hours') }),
      /date on Job/u,
    ],
    [
      withReadings,
      serviceDue({ everyField: DUE.field('plan_every_hours') }),
      /whole number on Plan/u,
    ],
    [withReadings, serviceDue({ every: '6' }), /one of the two/u],
    [withReadings, serviceDue({ unit: undefined }), /days or months/u],
    [
      withReadings,
      serviceDue({ meter: undefined }),
      /meter the use is counted on/u,
    ],
    [
      withReadings,
      serviceDue({ useField: undefined, useAmount: '0' }),
      /more than zero/u,
    ],
    [
      withReadings,
      serviceDue({ startDay: undefined }),
      /date that goes with the reading/u,
    ],
    [
      withReadings,
      serviceDue({ followUp: DUE.relation('plan_machine') }),
      /own link to Plan/u,
    ],
    [withReadings, serviceDue({ about: undefined }), /for Plan yet/u],
    [withReadings, serviceDue({ remove: 'yes' }), /nothing due called/u],
  ];
  for (const [over, member, words] of cases)
    assert.match(
      refusal(over, JSON.parse(JSON.stringify(member)) as Json) ??
        'it was accepted',
      words,
      JSON.stringify(member),
    );
});

test('a button that creates it only once is refused, in both orders', () => {
  const words = /only once for a Plan/u;
  const once = dueAuthored([
    types,
    jobReading(),
    plainReading(),
    createJob('once'),
  ]);
  assert.match(refusal(once, serviceDue()) ?? 'accepted', words);
  // The button added after the rule: the compiler asks the same question.
  const later = applyDueChain(
    [createJob('once')],
    dueAuthored([types, jobReading(), plainReading(), serviceDue()]),
  );
  assert.equal(later.status, 'applied');
  assert.match(
    dueAgainProblem((later as { authored: Json }).authored)?.message ??
      'accepted',
    words,
  );
});

test('two rules that one finished record would clear are refused', () => {
  const words =
    /One finished Job would count for both “Service” and “Grease” of the Plan.*Use one record for each kind of work/u;
  assert.match(
    refusal(dueAuthored(), serviceDue({ label: 'Grease' })) ?? 'accepted',
    words,
  );
  // The other order, and a definition written without the form.
  const grease = dueAuthored([
    types,
    jobReading(),
    plainReading(),
    serviceDue({ label: 'Grease' }),
  ]);
  assert.match(
    refusal(grease, serviceDue()) ?? 'accepted',
    /for both “Grease” and “Service”/u,
  );
  const both = dueAuthored();
  const [rule] = both.dueRules as Json[];
  (both.dueRules as Json[]).push({
    ...rule,
    id: 'northstar.app:due.custom_plan_grease',
    label: 'Grease',
  });
  assert.match(dueAgainProblem(both)?.message ?? 'accepted', words);
  // One name twice is no way round it, and other stages are.
  (both.dueRules as Json[])[1]!.label = ' service ';
  assert.match(dueAgainProblem(both)?.message ?? 'accepted', /already has/u);
  assert.equal(
    refusal(
      dueAuthored(),
      serviceDue({
        label: 'Grease',
        doneStates: [DUE.state('job_cancelled')],
      }),
    ),
    null,
  );
});

test('a name is known whole, in any script', () => {
  const names = [
    'Замена масла',
    'Осмотр',
    'Replace the hydraulic oil and the filter, left',
    'Replace the hydraulic oil and the filter, right',
  ];
  const stages = ['job_working', 'job_done', 'job_cancelled'];
  let design = withReadings;
  for (const [at, label] of names.slice(0, 2).entries()) {
    const applied = applyDueChain(
      [serviceDue({ label, doneStates: [DUE.state(stages[at]!)] })],
      structuredClone(design),
    );
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    design = (applied as { authored: Json }).authored;
  }
  assert.deepEqual(
    (design.dueRules as Json[]).map((r) => r.label),
    names.slice(0, 2),
    'the second name replaced the first',
  );
  assert.equal(new Set(names.map(nameLocal)).size, names.length);
  assert.equal(nameLocal('Yearly  check '), nameLocal('yearly check'));
  assert.equal(nameLocal('Yearly check'), 'yearly_check');
  for (const meter of ['Часы', 'Пробег']) {
    const applied = applyDueChain(
      [{ ...jobReading(), meter }],
      structuredClone(before),
    );
    assert.equal(applied.status, 'applied');
  }
  assert.notEqual(nameLocal('Часы'), nameLocal('Пробег'));
});

test('a cancelled stage that can be opened again holds nothing up', () => {
  const design = structuredClone(dueAuthored());
  const machine = (design.stateMachines as Json[]).find(
    (m) => (m.entity as Json).targetId === DUE.job,
  )!;
  const moves = machine.transitions as Json[];
  const cancel = moves.find(
    (t) => (t.toState as Json).targetId === DUE.state('job_cancelled'),
  )!;
  moves.push({
    ...cancel,
    transitionId: 'northstar.app:transition.custom_job_reopen',
    fromState: cancel.toState,
    toState: cancel.fromState,
  });
  const open = () => bindDueAgain(design).rules[0]!.followUp.openStateIds;
  assert.ok(open().includes(DUE.state('job_cancelled')));
  cancel.meaning = 'cancels';
  assert.deepEqual(
    open(),
    [DUE.state('job_open'), DUE.state('job_working')],
    'a cancelled job still holds the button',
  );
});

test('a button waits for every rule behind it', () => {
  const applied = applyDueChain(
    [serviceDue({ label: 'Begun', doneStates: [DUE.state('job_working')] })],
    dueAuthored(),
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const binding = bindDueAgain((applied as { authored: Json }).authored);
  assert.deepEqual(
    dueRulesBehind(binding, DUE.button)
      .map((rule) => rule.label)
      .sort(),
    ['Begun', DUE.service],
    'a rule behind the button is not asked',
  );
  assert.deepEqual(dueRulesBehind(binding, 'northstar.app:operation.x'), []);
});

test('the approver reads that any such record counts for the thing itself', () => {
  const from = dueAuthored();
  const applied = applyDueChain([checkDue()], structuredClone(from));
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  assert.match(
    dueAgainChangeSentences(
      from,
      (applied as { authored: Json }).authored,
    ).join(' '),
    /Every such Job counts, whatever work it was made for, also one made for a Plan\./u,
  );
});

test('naming a rule again changes it, and the approver reads what it means', () => {
  const from = dueAuthored();
  const applied = applyDueChain(
    [serviceDue({ everyField: undefined, every: '6' })].map(
      (m) => JSON.parse(JSON.stringify(m)) as Json,
    ),
    structuredClone(from),
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const to = (applied as { authored: Json }).authored;
  assert.equal((to.dueRules as Json[]).length, 1);
  assert.deepEqual(dueAgainChangeSentences(from, to), [
    'Changes “Service”: a Plan is due again after 6 months or the use in “Every hours” on Hours, whichever comes first, and due soon 14 days before or 25 on Hours before.',
    'It was last done on the day “Done on” of the latest Job that links to it and is Done, or on “Last done” of the Plan itself when that is later. What is due is worked out when somebody looks; nothing is created, sent or refused by itself.',
    'The button that creates a Job waits while the last one is not finished.',
  ]);
  const [reading] = dueAgainChangeSentences(before, from);
  assert.equal(
    reading,
    '“Hours” on Job is a reading of the Hours of the Machine it links to, on “Done on”. A reading lower than the one before it is refused unless “Reason” says why or “New meter” says the meter is new. This holds for every way a Job is written. Records already stored are not changed; those with a day and a reading count too. Where a stored reading is lower than the one before it and does not say why, the use reads “not known” from that day until the reading is explained or corrected.',
  );
});

test('the form and the AI drafter propose the same member', async () => {
  const asForm = (member: Json, skip: readonly string[]) =>
    Object.fromEntries(
      Object.entries(member).flatMap(([key, value]) =>
        skip.includes(key)
          ? []
          : Array.isArray(value)
            ? value.map((one) => [`${key}:${String(one)}`, 'yes'])
            : [[key, String(value)]],
      ),
    );
  for (const [descriptor, over, member, skip] of [
    [meterReadingKind, before, jobReading(), ['kind', 'entity']],
    [dueKind, withReadings, serviceDue(), ['kind', 'entity', 'followUp']],
  ] as const) {
    const targets = customization.customizationTargets(over as never);
    const offer = customization
      .changeKindOffers(descriptor, targets)
      .find((o) =>
        Object.entries(descriptor.builder.offerInput!(o)).every(
          ([key, value]) => member[key] === value,
        ),
      );
    assert.ok(offer, `the form offers ${descriptor.kind}`);
    const input = customization.changeKindFormInput(
      descriptor,
      offer,
      asForm(member, skip),
    );
    assert.deepEqual(input, member);
    const [built] = customization.changeKindMembers(descriptor, input, targets);
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: [descriptor.kind] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const seen: Request[] = [];
    const drafted = await customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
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
      'Say when this is due again',
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in drafted && drafted.status === 'parsed',
      JSON.stringify(drafted).slice(0, 400),
    );
    assert.deepEqual(drafted.patch, built);
  }
});

test('the scored drafting cases accept the asked change and no other', () => {
  for (const [id, over, member] of [
    ['MR01', before, jobReading()],
    [
      'DA01',
      before,
      {
        kind: 'declareDue',
        entity: DUE.plan,
        followUp: DUE.relation('job_plan'),
        label: 'Service',
        everyField: DUE.field('plan_months'),
        unit: 'month',
        soonDays: '14',
        doneStates: [DUE.state('job_done')],
        doneDay: DUE.field('job_done_on'),
      },
    ],
  ] as const) {
    const { expect } = BUILD_CASES.find((c) => c.id === id)!;
    assert.ok(
      expect.outcome === 'meterReading' || expect.outcome === 'dueAgain',
    );
    assert.equal(refusal(over, member), null, id);
    assert.equal(dueDraftProblem(expect, member), null, id);
    assert.ok(dueDraftProblem(expect, { ...member, entity: DUE.machine }));
  }
  assert.equal(dueChain().length, 4);
});

test('a refused reading names its figure only to who may open the list', async () => {
  // The check itself, over a meter that stands at 640; what the store answers
  // is given here, because a person who may write one of these types may
  // always read it too, so no page reaches the other case today.
  const dueAgain = bindDueAgain(live);
  const reading = dueAgain.readings.find((r) => r.entityId === DUE.reading)!;
  const named = [
    reading.dayFieldId,
    reading.readingFieldId,
    reading.reasonFieldId,
    reading.newMeterFieldId!,
  ];
  const entity = (entityId: string, ids: readonly string[]) => ({
    entityId,
    legalEntity: {},
    recordIdentity: { column: 'record_id' },
    archive: { archivedAtColumn: 'archived_at' },
    physicalTableName: entityId.replace(/\W/gu, '_'),
    columns: ids.map((id) => ({
      canonicalFieldId: id,
      physicalName: id.replace(/\W/gu, '_'),
    })),
    derivedStateFields: [],
  });
  const rule = dueAgain.rules[0]!;
  const job = dueAgain.readings.find((r) => r.entityId === DUE.job)!;
  const storage = {
    entities: [
      entity(DUE.reading, named),
      entity(DUE.job, [
        job.dayFieldId,
        job.readingFieldId,
        job.reasonFieldId,
        job.newMeterFieldId!,
      ]),
      entity(DUE.plan, [
        rule.titleFieldId,
        rule.start!.dayFieldId,
        rule.start!.readingFieldId!,
      ]),
    ],
    relations: [
      ...[reading, job].map((r) => [r.relationId, r.entityId] as const),
      [rule.aboutRelationId!, DUE.plan] as const,
    ].map(([relationId, sourceEntityId]) => ({
      relationId,
      sourceEntityId,
      relationColumn: { physicalName: relationId.replace(/\W/gu, '_') },
    })),
  };
  /** `first`: a plan line's own figure at which the meter went down. */
  const refusedTo = async (open: boolean, first = false) => {
    const asked: string[] = [];
    const write: MeterWrite = {
      effectKind: 'createRecordEffect',
      entityId: DUE.reading,
      recordId: '00000000-0000-4000-8000-000000000001',
      patch: {
        [reading.dayFieldId]: '2026-06-11',
        [reading.readingFieldId]: '5',
      },
      relations: {
        [reading.relationId]: '00000000-0000-4000-8000-000000000002',
      },
      company: () => Promise.resolve('00000000-0000-4000-8000-000000000003'),
      mayOpen: (queryId) => {
        asked.push(queryId);
        return Promise.resolve(open);
      },
    };
    const client = {
      query: (sql: string) =>
        Promise.resolve({
          rows: / AS late$/u.test(sql)
            ? [{ late: false }]
            : /^WITH others/u.test(sql)
              ? first
                ? [
                    {
                      rule_no: 0,
                      title: 'Oil',
                      day: '2026-06-09',
                      figure: '3.0',
                    },
                  ]
                : []
              : /planned/u.test(sql)
                ? [
                    {
                      own: true,
                      lastEntity: DUE.reading,
                      lastValue: '640.0',
                      lastDay: '2026-06-10',
                    },
                  ]
                : [],
        }),
    };
    const words = await requireMeterReading(
      client as never,
      storage as never,
      { dueAgain },
      write,
      (message) => new Error(message),
    ).then(
      () => 'stored',
      (error: Error) => error.message,
    );
    assert.deepEqual(asked, [first ? rule.listQueryId : reading.listQueryId]);
    return words;
  };
  assert.match(
    await refusedTo(true),
    /higher than this one: 640 on 2026-06-10\. Say why/u,
  );
  assert.match(
    await refusedTo(false),
    /higher than this one\. Say why/u,
    'a figure was named to somebody who may not read it',
  );
  // A first figure stands on a plan line: its own list is asked about.
  assert.match(
    await refusedTo(true, true),
    /^“Last hours” of “Oil” is 3 on 2026-06-09, .* First add a record in “Reading”/u,
  );
  const hidden = await refusedTo(false, true);
  assert.match(hidden, /at a first figure on a Plan/u);
  assert.doesNotMatch(
    hidden,
    /Oil|2026|\b3\b/u,
    'a first figure was named to somebody who may not read it',
  );
});
