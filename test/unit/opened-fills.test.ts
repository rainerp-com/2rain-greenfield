/**
 * OPENED-FILLS-1, without a database: which steps may open a record that names
 * what is booked, and when the clock of a record asks for its open tasks; the
 * words, and what is refused. The presses are in
 * test/postgres/opened-fills.test.ts and clock-open-work.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { openedRecordForms } from '../../apps/web/src/customize-screen.js';
import {
  CLOCK_OPEN_WORK_OPERATION_READER,
  clockStagesProblem,
} from '../../packages/canonical-model/src/clock-stages.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { OPENING_CONFIRM_OPERATION_READER } from '../../packages/canonical-model/src/opened-record-schema.js';
import {
  openedRecordsProblem,
  SET_AND_OPENED_RECORD,
} from '../../packages/canonical-model/src/opened-record.js';
import {
  clockStagesKind,
  clockStagesOffers,
} from '../../packages/customization/src/change-kinds/declare-clock-stages.js';
import { clockStageChangeSentences } from '../../packages/customization/src/clock-stage-words.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  openedRecordTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { openedRecordLines } from '../../packages/customization/src/opened-record.js';
import {
  clockStages,
  stageOf,
  TASK_DONE,
} from '../helpers/clock-stages-fixture.js';
import {
  JOB,
  JOB_ID,
  lineTypes,
  patch,
  TASK,
  TASK_ID,
  withClocks,
} from '../helpers/line-host-fixture.js';
import { CONFIRM_OPENS } from '../helpers/opened-fills-steps.js';
import { CHECK, CHECK_STEPS, HIRE } from '../helpers/proof-hire-stock-steps.js';
import { N, entity } from '../helpers/proof-names.js';
import { opening } from '../helpers/returned-unit-setup.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const app = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const composed = (...more: Parameters<typeof composeSteps>[0]) =>
  normalized(composeSteps([...CHECK_STEPS, ...more]).authored);
const before = composed();
const after = composed(CONFIRM_OPENS);
const CONFIRM = `${N}operation.${HIRE}_pump_confirm`;
const readers = (design: unknown) =>
  postingOperationReaderFloors(design as never);
const offerOf = (design: unknown) =>
  openedRecordTargets(design).find(
    (t) => t.operation === CONFIRM && t.opens.id === entity(CHECK),
  );

test('Confirm of a booked unit is offered, and its form speaks of what is booked', () => {
  const offer = offerOf(before);
  assert.ok(offer?.confirms);
  assert.deepEqual(
    offer.bookedLinks.map((link) => link.label),
    ['Pump'],
  );
  assert.match(openedRecordForms([offer]), /Pumps that is booked/u);
  // A Hold lapses by itself and opens nothing; the ways back stay as they were.
  assert.ok(
    !openedRecordTargets(before).some((t) => /_pump_hold$/u.test(t.operation)),
  );
  assert.ok(
    openedRecordTargets(before).every(
      (t) => t.confirms === undefined || t.operation === CONFIRM,
    ),
  );
});

test('the approver reads what it opens, and what that record does not follow', () => {
  const [said, ...more] = openedRecordLines(before, after);
  assert.equal(more.length, 0);
  assert.match(
    said!,
    /confirms Confirm Pump on a Hires, the same confirmation also opens one Checks record linked to it and to the Pumps that is booked\./u,
  );
  assert.match(
    said!,
    /The Checks record stays as it is when the booking is cancelled later, and when Exchange Pump puts another Pumps in its place: before the hand-over that opens no Checks record for the other one\./u,
  );
  assert.doesNotMatch(said!, /came back/u);
});

test('a move that opens one says that its link to what is booked stays empty, and which action fills it', () => {
  const agreed = composed(
    opening({
      from: HIRE,
      action: 'Agree',
      opens: CHECK,
      copies: { Name: 'Name' },
    }),
  );
  assert.match(
    openedRecordLines(before, agreed).join(' '),
    /The Pump of the Checks record stays empty: this action does not know what is booked\. Opened by Confirm Pump instead, it names what was booked\./u,
  );
  assert.ok(!readers(agreed).includes(OPENING_CONFIRM_OPERATION_READER));
});

test('only a Confirm that opens a record asks for the new reader', () => {
  assert.ok(!readers(before).includes(OPENING_CONFIRM_OPERATION_READER));
  assert.ok(readers(after).includes(OPENING_CONFIRM_OPERATION_READER));
});

test('a Confirm that a set presses for its members opens nothing, so it is refused and not offered', () => {
  const inSet = (design: unknown) => {
    const copy = structuredClone(design) as { operations: Row[] };
    copy.operations.push({
      operationId: `${N}operation.set_confirm`,
      lifecycle: 'active',
      booking: {
        bindingVersion: 'booking.exactSet/v1',
        operation: 'confirm',
        memberOperations: [CONFIRM],
      },
    });
    return copy;
  };
  assert.equal(openedRecordsProblem(after as never), null);
  assert.deepEqual(openedRecordsProblem(inSet(after) as never), {
    subject: CONFIRM,
    rule: SET_AND_OPENED_RECORD,
  });
  assert.equal(offerOf(inSet(before)), undefined);
});

const TIME = [...withClocks(app, lineTypes, [TASK_ID, JOB_ID]), TASK_DONE];
const timed = (...more: readonly CustomizationPatch[]) =>
  applyCustomizationPatches(app, [...TIME, ...more]);
const design = (...more: readonly CustomizationPatch[]) => {
  const made = timed(...more);
  assert.equal(made.status, 'applied', JSON.stringify(made).slice(0, 600));
  return (made as { authored: Row }).authored;
};
const no = (...more: readonly CustomizationPatch[]) => {
  const made = timed(...more);
  assert.equal(made.status, 'refused');
  return (made as { message: string }).message;
};
const OPEN = ['to_do', 'doing'].map((stage) => stageOf(TASK, stage));
const ON_TASKS = clockStages(JOB_ID, TASK_ID, OPEN);

test('time goes on the open tasks of a job: offered, said, and taken off to the same bytes', () => {
  const plain = design();
  const offer = clockStagesOffers(plain).find((one) => one.openWork);
  assert.deepEqual(
    [offer?.entityId, offer?.of, offer?.now],
    [JOB_ID, TASK_ID, []],
  );
  assert.equal(
    clockStagesKind.builder.offerLabel!(offer),
    'Job: time goes on its Tasks while one is open',
  );
  const ruled = design(ON_TASKS);
  assert.deepEqual(clockStageChangeSentences(plain, ruled), [
    'While one of the Tasks of a Job is To do or Doing, a clock starts on one of them and not on the Job: the page of the Job asks which.',
    'Time clocked on Tasks is not time of the Job itself: the pay rates of the Job do not cost it, and what bills the time of the Job does not bill it. A clock that already runs on a Job goes on until its person stops it, and “Correct time” asks nothing. A work plan of Job counts time on Tasks as begun, for whoever may see it, and does not take its hours off.',
  ]);
  const off = design(ON_TASKS, clockStages(JOB_ID, TASK_ID, []));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
  assert.deepEqual(clockStageChangeSentences(ruled, off), [
    'People can clock in on Job again also while one of its Tasks is open.',
  ]);
  // Only this choice asks for the new reader; the other rules stay beside it.
  const asks = (one: Row) =>
    readers(normalized(one)).includes(CLOCK_OPEN_WORK_OPERATION_READER);
  assert.deepEqual([asks(plain), asks(ruled)], [false, true]);
  assert.equal(
    clockStagesProblem(
      design(ON_TASKS, clockStages(JOB_ID, JOB_ID, [stageOf(JOB, 'open')])),
    ),
    null,
  );
});

test('a choice under which nobody could clock in, or a step would be refused, is refused in words', () => {
  const onlyDoing = clockStages(TASK_ID, TASK_ID, [stageOf(TASK, 'doing')]);
  assert.match(
    no(onlyDoing, ON_TASKS),
    /No clock can start on Tasks at To do, so nobody could clock in while one is there\./u,
  );
  // The other order: the compiler says it.
  assert.match(
    clockStagesProblem(design(ON_TASKS, onlyDoing))?.rule ?? '',
    /No clock can start on Tasks at To do/u,
  );
  const step = patch({
    kind: 'addLinkedStep',
    entity: JOB_ID,
    action: 'Resume',
    operation: JOB_ID.replace(':entity.', ':operation.') + '_clock_in',
  });
  assert.match(
    no(step, ON_TASKS),
    /“Resume” also clocks the person in on Job, which is refused while work that belongs to it is open\./u,
  );
  assert.match(no(ON_TASKS, ON_TASKS), /already goes on its Tasks/u);
  assert.match(no(clockStages(JOB_ID, TASK_ID, [])), /nothing to take off/u);
  assert.match(
    no(clockStages(JOB_ID, TASK_ID, [stageOf(JOB, 'open')])),
    /Choose each stage once, from the stages of Tasks/u,
  );
});

test('a type that also links to its own line keeps the older choice: a clock on the line only while its record is open', () => {
  const current = patch({
    kind: 'addLink',
    entity: JOB_ID,
    target: TASK_ID,
    label: 'Current task',
    required: false,
  });
  const older = clockStages(TASK_ID, JOB_ID, [stageOf(JOB, 'open')]);
  const plain = design(current);
  assert.equal(
    clockStagesOffers(plain).filter(
      (one) => one.entityId === TASK_ID && one.of === JOB_ID,
    ).length,
    1,
    'one choice is listed with two meanings',
  );
  const ruled = design(current, older);
  assert.deepEqual(clockStageChangeSentences(plain, ruled), [
    'People can clock in on Tasks only while its Job is Open.',
    'Clock out is always possible. A clock that is running when the record moves on keeps running until its person stops it.',
  ]);
  const off = design(current, older, clockStages(TASK_ID, JOB_ID, []));
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
});

test('time that would go round in a circle is refused in words, in either order', () => {
  const types = ['Visit', 'Trip'].flatMap((label) => [
    patch({
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    patch({
      kind: 'declareLifecycle',
      entity: `${N}entity.custom_${label.toLowerCase()}`,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Over', role: 'success' }],
      transitions: [{ label: 'End', from: 'Open', to: 'Over' }],
    }),
  ]);
  const [visit, trip] = ['visit', 'trip'].map(
    (local) => `${N}entity.custom_${local}`,
  ) as [string, string];
  const link = (from: string, to: string, label: string) =>
    patch({
      kind: 'addLink',
      entity: from,
      target: to,
      label,
      required: false,
    });
  const chain = withClocks(
    app,
    [...types, link(visit, trip, 'Trip'), link(trip, visit, 'First visit')],
    [visit, trip],
  );
  const [onTrips, onVisits] = [
    clockStages(visit, trip, [`${N}state.custom_trip_open`]),
    clockStages(trip, visit, [`${N}state.custom_visit_open`]),
  ];
  assert.equal(
    applyCustomizationPatches(app, [...chain, onTrips]).status,
    'applied',
  );
  for (const both of [
    [onTrips, onVisits],
    [onVisits, onTrips],
  ])
    assert.match(
      JSON.stringify(applyCustomizationPatches(app, [...chain, ...both])),
      /goes round in a circle: while they are open nobody could clock in on any of them/u,
    );
});

test('BATCH-282: a set that first gives a list its stages still offers a step that opens a record', (t) => {
  const logged = t.mock.method(console, 'error', () => undefined);
  // As the assistant reads the offers for the next member of the same set.
  const live = composeSteps([...CHECK_STEPS]).authored;
  const drafted = applyCustomizationPatches(live, [
    patch({
      kind: 'addRecordType',
      label: 'Folder',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    }),
    patch({
      kind: 'declareLifecycle',
      entity: `${N}entity.custom_folder`,
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Filed' }],
      transitions: [{ from: 'New', to: 'Filed', label: 'File' }],
    }),
  ]);
  assert.equal(
    drafted.status,
    'applied',
    JSON.stringify(drafted).slice(0, 300),
  );
  const { authored } = drafted as { authored: Row };
  const offers = (design: unknown) => {
    const { openedRecords, madeTotals } = customizationTargets(design as never);
    return {
      opened: openedRecords?.map((one) => `${one.operation} ${one.opens.id}`),
      madeTotals,
    };
  };
  const drafting = offers(authored);
  assert.ok(drafting.opened?.includes(`${CONFIRM} ${entity(CHECK)}`));
  // All of them: what the whole design offers, in the same order.
  assert.deepEqual(drafting, offers(normalized(authored)));
  assert.equal(logged.mock.callCount(), 0, 'a catalogue could not be read');
});
