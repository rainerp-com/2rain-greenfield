"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OPENED-FILLS-1, without a database: which steps may open a record that names
 * what is booked, and when the clock of a record asks for its open tasks; the
 * words, and what is refused. The presses are in
 * test/postgres/opened-fills.test.ts and clock-open-work.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const opened_record_schema_js_1 = require("../../packages/canonical-model/src/opened-record-schema.js");
const opened_record_js_1 = require("../../packages/canonical-model/src/opened-record.js");
const declare_clock_stages_js_1 = require("../../packages/customization/src/change-kinds/declare-clock-stages.js");
const clock_stage_words_js_1 = require("../../packages/customization/src/clock-stage-words.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const opened_record_js_2 = require("../../packages/customization/src/opened-record.js");
const clock_stages_fixture_js_1 = require("../helpers/clock-stages-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const opened_fills_steps_js_1 = require("../helpers/opened-fills-steps.js");
const proof_hire_stock_steps_js_1 = require("../helpers/proof-hire-stock-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const app = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const composed = (...more) => (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)([...proof_hire_stock_steps_js_1.CHECK_STEPS, ...more]).authored);
const before = composed();
const after = composed(opened_fills_steps_js_1.CONFIRM_OPENS);
const CONFIRM = `${proof_names_js_1.N}operation.${proof_hire_stock_steps_js_1.HIRE}_pump_confirm`;
const readers = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(design);
const offerOf = (design) => (0, index_js_1.openedRecordTargets)(design).find((t) => t.operation === CONFIRM && t.opens.id === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.CHECK));
(0, node_test_1.default)('Confirm of a booked unit is offered, and its form speaks of what is booked', () => {
    const offer = offerOf(before);
    strict_1.default.ok(offer?.confirms);
    strict_1.default.deepEqual(offer.bookedLinks.map((link) => link.label), ['Pump']);
    strict_1.default.match((0, customize_screen_js_1.openedRecordForms)([offer]), /Pumps that is booked/u);
    // A Hold lapses by itself and opens nothing; the ways back stay as they were.
    strict_1.default.ok(!(0, index_js_1.openedRecordTargets)(before).some((t) => /_pump_hold$/u.test(t.operation)));
    strict_1.default.ok((0, index_js_1.openedRecordTargets)(before).every((t) => t.confirms === undefined || t.operation === CONFIRM));
});
(0, node_test_1.default)('the approver reads what it opens, and what that record does not follow', () => {
    const [said, ...more] = (0, opened_record_js_2.openedRecordLines)(before, after);
    strict_1.default.equal(more.length, 0);
    strict_1.default.match(said, /confirms Confirm Pump on a Hires, the same confirmation also opens one Checks record linked to it and to the Pumps that is booked\./u);
    strict_1.default.match(said, /The Checks record stays as it is when the booking is cancelled later, and when Exchange Pump puts another Pumps in its place: before the hand-over that opens no Checks record for the other one\./u);
    strict_1.default.doesNotMatch(said, /came back/u);
});
(0, node_test_1.default)('a move that opens one says that its link to what is booked stays empty, and which action fills it', () => {
    const agreed = composed((0, returned_unit_setup_js_1.opening)({
        from: proof_hire_stock_steps_js_1.HIRE,
        action: 'Agree',
        opens: proof_hire_stock_steps_js_1.CHECK,
        copies: { Name: 'Name' },
    }));
    strict_1.default.match((0, opened_record_js_2.openedRecordLines)(before, agreed).join(' '), /The Pump of the Checks record stays empty: this action does not know what is booked\. Opened by Confirm Pump instead, it names what was booked\./u);
    strict_1.default.ok(!readers(agreed).includes(opened_record_schema_js_1.OPENING_CONFIRM_OPERATION_READER));
});
(0, node_test_1.default)('only a Confirm that opens a record asks for the new reader', () => {
    strict_1.default.ok(!readers(before).includes(opened_record_schema_js_1.OPENING_CONFIRM_OPERATION_READER));
    strict_1.default.ok(readers(after).includes(opened_record_schema_js_1.OPENING_CONFIRM_OPERATION_READER));
});
(0, node_test_1.default)('a Confirm that a set presses for its members opens nothing, so it is refused and not offered', () => {
    const inSet = (design) => {
        const copy = structuredClone(design);
        copy.operations.push({
            operationId: `${proof_names_js_1.N}operation.set_confirm`,
            lifecycle: 'active',
            booking: {
                bindingVersion: 'booking.exactSet/v1',
                operation: 'confirm',
                memberOperations: [CONFIRM],
            },
        });
        return copy;
    };
    strict_1.default.equal((0, opened_record_js_1.openedRecordsProblem)(after), null);
    strict_1.default.deepEqual((0, opened_record_js_1.openedRecordsProblem)(inSet(after)), {
        subject: CONFIRM,
        rule: opened_record_js_1.SET_AND_OPENED_RECORD,
    });
    strict_1.default.equal(offerOf(inSet(before)), undefined);
});
const TIME = [...(0, line_host_fixture_js_1.withClocks)(app, line_host_fixture_js_1.lineTypes, [line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID]), clock_stages_fixture_js_1.TASK_DONE];
const timed = (...more) => (0, index_js_1.applyCustomizationPatches)(app, [...TIME, ...more]);
const design = (...more) => {
    const made = timed(...more);
    strict_1.default.equal(made.status, 'applied', JSON.stringify(made).slice(0, 600));
    return made.authored;
};
const no = (...more) => {
    const made = timed(...more);
    strict_1.default.equal(made.status, 'refused');
    return made.message;
};
const OPEN = ['to_do', 'doing'].map((stage) => (0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, stage));
const ON_TASKS = (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, OPEN);
(0, node_test_1.default)('time goes on the open tasks of a job: offered, said, and taken off to the same bytes', () => {
    const plain = design();
    const offer = (0, declare_clock_stages_js_1.clockStagesOffers)(plain).find((one) => one.openWork);
    strict_1.default.deepEqual([offer?.entityId, offer?.of, offer?.now], [line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, []]);
    strict_1.default.equal(declare_clock_stages_js_1.clockStagesKind.builder.offerLabel(offer), 'Job: time goes on its Tasks while one is open');
    const ruled = design(ON_TASKS);
    strict_1.default.deepEqual((0, clock_stage_words_js_1.clockStageChangeSentences)(plain, ruled), [
        'While one of the Tasks of a Job is To do or Doing, a clock starts on one of them and not on the Job: the page of the Job asks which.',
        'Time clocked on Tasks is not time of the Job itself: the pay rates of the Job do not cost it, and what bills the time of the Job does not bill it. A clock that already runs on a Job goes on until its person stops it, and “Correct time” asks nothing. A work plan of Job counts time on Tasks as begun, for whoever may see it, and does not take its hours off.',
    ]);
    const off = design(ON_TASKS, (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, []));
    strict_1.default.equal(JSON.stringify(off), JSON.stringify(plain));
    strict_1.default.deepEqual((0, clock_stage_words_js_1.clockStageChangeSentences)(ruled, off), [
        'People can clock in on Job again also while one of its Tasks is open.',
    ]);
    // Only this choice asks for the new reader; the other rules stay beside it.
    const asks = (one) => readers((0, three_in_one_setup_js_1.normalized)(one)).includes(clock_stages_js_1.CLOCK_OPEN_WORK_OPERATION_READER);
    strict_1.default.deepEqual([asks(plain), asks(ruled)], [false, true]);
    strict_1.default.equal((0, clock_stages_js_1.clockStagesProblem)(design(ON_TASKS, (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open')]))), null);
});
(0, node_test_1.default)('a choice under which nobody could clock in, or a step would be refused, is refused in words', () => {
    const onlyDoing = (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.TASK_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, 'doing')]);
    strict_1.default.match(no(onlyDoing, ON_TASKS), /No clock can start on Tasks at To do, so nobody could clock in while one is there\./u);
    // The other order: the compiler says it.
    strict_1.default.match((0, clock_stages_js_1.clockStagesProblem)(design(ON_TASKS, onlyDoing))?.rule ?? '', /No clock can start on Tasks at To do/u);
    const step = (0, line_host_fixture_js_1.patch)({
        kind: 'addLinkedStep',
        entity: line_host_fixture_js_1.JOB_ID,
        action: 'Resume',
        operation: line_host_fixture_js_1.JOB_ID.replace(':entity.', ':operation.') + '_clock_in',
    });
    strict_1.default.match(no(step, ON_TASKS), /“Resume” also clocks the person in on Job, which is refused while work that belongs to it is open\./u);
    strict_1.default.match(no(ON_TASKS, ON_TASKS), /already goes on its Tasks/u);
    strict_1.default.match(no((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, [])), /nothing to take off/u);
    strict_1.default.match(no((0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open')])), /Choose each stage once, from the stages of Tasks/u);
});
(0, node_test_1.default)('a type that also links to its own line keeps the older choice: a clock on the line only while its record is open', () => {
    const current = (0, line_host_fixture_js_1.patch)({
        kind: 'addLink',
        entity: line_host_fixture_js_1.JOB_ID,
        target: line_host_fixture_js_1.TASK_ID,
        label: 'Current task',
        required: false,
    });
    const older = (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID, [(0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.JOB, 'open')]);
    const plain = design(current);
    strict_1.default.equal((0, declare_clock_stages_js_1.clockStagesOffers)(plain).filter((one) => one.entityId === line_host_fixture_js_1.TASK_ID && one.of === line_host_fixture_js_1.JOB_ID).length, 1, 'one choice is listed with two meanings');
    const ruled = design(current, older);
    strict_1.default.deepEqual((0, clock_stage_words_js_1.clockStageChangeSentences)(plain, ruled), [
        'People can clock in on Tasks only while its Job is Open.',
        'Clock out is always possible. A clock that is running when the record moves on keeps running until its person stops it.',
    ]);
    const off = design(current, older, (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID, []));
    strict_1.default.equal(JSON.stringify(off), JSON.stringify(plain));
});
(0, node_test_1.default)('time that would go round in a circle is refused in words, in either order', () => {
    const types = ['Visit', 'Trip'].flatMap((label) => [
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
        (0, line_host_fixture_js_1.patch)({
            kind: 'declareLifecycle',
            entity: `${proof_names_js_1.N}entity.custom_${label.toLowerCase()}`,
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Over', role: 'success' }],
            transitions: [{ label: 'End', from: 'Open', to: 'Over' }],
        }),
    ]);
    const [visit, trip] = ['visit', 'trip'].map((local) => `${proof_names_js_1.N}entity.custom_${local}`);
    const link = (from, to, label) => (0, line_host_fixture_js_1.patch)({
        kind: 'addLink',
        entity: from,
        target: to,
        label,
        required: false,
    });
    const chain = (0, line_host_fixture_js_1.withClocks)(app, [...types, link(visit, trip, 'Trip'), link(trip, visit, 'First visit')], [visit, trip]);
    const [onTrips, onVisits] = [
        (0, clock_stages_fixture_js_1.clockStages)(visit, trip, [`${proof_names_js_1.N}state.custom_trip_open`]),
        (0, clock_stages_fixture_js_1.clockStages)(trip, visit, [`${proof_names_js_1.N}state.custom_visit_open`]),
    ];
    strict_1.default.equal((0, index_js_1.applyCustomizationPatches)(app, [...chain, onTrips]).status, 'applied');
    for (const both of [
        [onTrips, onVisits],
        [onVisits, onTrips],
    ])
        strict_1.default.match(JSON.stringify((0, index_js_1.applyCustomizationPatches)(app, [...chain, ...both])), /goes round in a circle: while they are open nobody could clock in on any of them/u);
});
(0, node_test_1.default)('BATCH-282: a set that first gives a list its stages still offers a step that opens a record', (t) => {
    const logged = t.mock.method(console, 'error', () => undefined);
    // As the assistant reads the offers for the next member of the same set.
    const live = (0, three_in_one_setup_js_1.composeSteps)([...proof_hire_stock_steps_js_1.CHECK_STEPS]).authored;
    const drafted = (0, index_js_1.applyCustomizationPatches)(live, [
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Folder',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        }),
        (0, line_host_fixture_js_1.patch)({
            kind: 'declareLifecycle',
            entity: `${proof_names_js_1.N}entity.custom_folder`,
            initial: 'New',
            states: [{ label: 'New' }, { label: 'Filed' }],
            transitions: [{ from: 'New', to: 'Filed', label: 'File' }],
        }),
    ]);
    strict_1.default.equal(drafted.status, 'applied', JSON.stringify(drafted).slice(0, 300));
    const { authored } = drafted;
    const offers = (design) => {
        const { openedRecords, madeTotals } = (0, index_js_1.customizationTargets)(design);
        return {
            opened: openedRecords?.map((one) => `${one.operation} ${one.opens.id}`),
            madeTotals,
        };
    };
    const drafting = offers(authored);
    strict_1.default.ok(drafting.opened?.includes(`${CONFIRM} ${(0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.CHECK)}`));
    // All of them: what the whole design offers, in the same order.
    strict_1.default.deepEqual(drafting, offers((0, three_in_one_setup_js_1.normalized)(authored)));
    strict_1.default.equal(logged.mock.callCount(), 0, 'a catalogue could not be read');
});
