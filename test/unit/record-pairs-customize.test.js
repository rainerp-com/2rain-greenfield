"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RECORD-FOLLOWS-2: two buttons that make one type from one record, told apart
 * by a choice each writes, in Customize: what the form offers and refuses, that
 * a design without them keeps its bytes, and the dates with a time.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const copied_moment_js_1 = require("../../packages/canonical-model/src/copied-moment.js");
const record_follower_js_1 = require("../../packages/canonical-model/src/record-follower.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const record_pairs_fixture_js_1 = require("../helpers/record-pairs-fixture.js");
const [delivery, collection] = (0, record_pairs_fixture_js_1.orderButtons)();
const DIRECTION = (0, record_follows_fixture_js_1.id)('field', 'job_direction');
const refused = (chain) => {
    const answer = (0, record_follows_fixture_js_1.applyFollows)(chain);
    strict_1.default.equal(answer.status, 'refused', JSON.stringify(answer).slice(0, 300));
    return answer.message;
};
const normal = (chain) => (0, index_js_1.normalizeApplicationPackage)((0, record_follows_fixture_js_1.followsAuthored)(chain));
(0, node_test_1.default)('the second button names what each of the two writes; the first keeps its name and its right', () => {
    const one = (0, record_follows_fixture_js_1.followsAuthored)([...(0, record_pairs_fixture_js_1.pairTypes)(), delivery]);
    const two = (0, record_follows_fixture_js_1.followsAuthored)([...(0, record_pairs_fixture_js_1.pairTypes)(), delivery, collection]);
    const made = (0, index_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)(two)).filter(({ sourceEntityId }) => sourceEntityId === (0, record_follows_fixture_js_1.id)('entity', 'order'));
    strict_1.default.deepEqual(Object.fromEntries(made.map(({ operationId, target }) => [
        operationId,
        target.kind === 'create' && target.mark,
    ])), {
        [(0, record_pairs_fixture_js_1.madeBy)('order', 'job')]: { fieldId: DIRECTION, optionId: record_pairs_fixture_js_1.OUT },
        [(0, record_pairs_fixture_js_1.madeBy)('order', 'job', 'back')]: {
            fieldId: DIRECTION,
            optionId: record_pairs_fixture_js_1.BACK,
        },
    });
    const said = (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(one),
        storage: [],
        to: (0, index_js_1.normalizeApplicationPackage)(two),
    }).text;
    strict_1.default.match(said, /“Plan delivery”: Each one it makes gets “Out” in “Direction”\. Records it made before keep what they have\. Where a record follows by this button, only what the button made follows from now on, not one typed by hand\./u);
});
(0, node_test_1.default)('what cannot be told apart is refused, in the words of what to choose', () => {
    const mark = (value) => ({
        ...collection,
        target: { ...collection.target, mark: value },
    });
    const beside = (value) => refused([...(0, record_pairs_fixture_js_1.pairTypes)(), delivery, mark(value)]);
    strict_1.default.match(beside(undefined), /already has a button that creates a Job/u);
    strict_1.default.match(beside({ field: DIRECTION, option: record_pairs_fixture_js_1.BACK }), /^“Plan delivery” makes a Job from the same Order and writes nothing yet\. Say what it writes too/u);
    strict_1.default.match(beside({ field: DIRECTION, option: record_pairs_fixture_js_1.BACK, first: record_pairs_fixture_js_1.BACK }), /another choice than this one/u);
    strict_1.default.match(refused([
        ...(0, record_pairs_fixture_js_1.pairTypes)(),
        delivery,
        collection,
        {
            ...collection,
            label: 'Plan another',
            target: {
                ...collection.target,
                mark: { field: DIRECTION, option: record_pairs_fixture_js_1.BACK },
            },
        },
    ]), /^“Plan collection” makes a Job from the same Order\. Let this button write another choice/u);
    // A stage is changed by an action only, and a text is no choice.
    for (const field of ['job_state', 'job_driver'])
        strict_1.default.match(refused([
            ...(0, record_pairs_fixture_js_1.pairTypes)(),
            {
                ...delivery,
                target: {
                    ...delivery.target,
                    mark: { field: (0, record_follows_fixture_js_1.id)('field', field), option: record_pairs_fixture_js_1.OUT },
                },
            },
        ]), /^Choose a choice field of Job for Plan delivery to write\./u);
});
(0, node_test_1.default)('two rules stand on one type; without the part a design keeps its bytes and its reader', () => {
    const both = normal([
        ...(0, record_pairs_fixture_js_1.pairTypes)(),
        delivery,
        collection,
        (0, record_pairs_fixture_js_1.firstRule)(),
        (0, record_pairs_fixture_js_1.secondRule)(),
    ]);
    strict_1.default.deepEqual((0, record_follower_js_1.bindRecordFollowers)(both)
        .map(({ label, apart, moment }) => [label, apart, moment])
        .sort()
        .reverse(), [
        ['Job (Out)', true, undefined],
        ['Job (Back)', true, undefined],
    ]);
    strict_1.default.ok((0, record_follower_js_1.declaresRecordsApart)(both));
    strict_1.default.ok(!(0, record_follower_js_1.declaresRecordsApart)(normal((0, record_follows_fixture_js_1.followChain)())));
    strict_1.default.ok(!JSON.stringify(normal((0, record_follows_fixture_js_1.followChain)())).includes('"mark"'));
    strict_1.default.ok(index_js_1.RECORDS_APART_OPERATION_READER > 238);
});
(0, node_test_1.default)('the form offers the second button with the choices that are free, and says what each writes', () => {
    const offer = (chain) => (0, document_generation_draft_js_1.documentGenerationTargets)(normal(chain)).find((one) => one.source === (0, record_follows_fixture_js_1.id)('entity', 'order') &&
        one.entity === (0, record_follows_fixture_js_1.id)('entity', 'job'));
    const first = offer((0, record_pairs_fixture_js_1.pairTypes)());
    strict_1.default.equal(first.whole, undefined);
    const targets = [offer([...(0, record_pairs_fixture_js_1.pairTypes)(), delivery])];
    const [target] = targets;
    strict_1.default.deepEqual(target.whole, { writes: null });
    const input = {
        kind: 'declareDocumentGeneration',
        label: 'Plan collection',
        raiseFrom: target.source,
        creates: target.entity,
        backLink: target.backLinks[0].id,
        copy: [
            { from: (0, record_follows_fixture_js_1.id)('field', 'order_name'), to: (0, record_follows_fixture_js_1.id)('field', 'job_name') },
            { from: (0, record_follows_fixture_js_1.id)('field', 'order_comes_back'), to: (0, record_follows_fixture_js_1.id)('field', 'job_day') },
        ],
    };
    strict_1.default.throws(() => (0, document_generation_draft_js_1.draftDocumentGeneration)(targets, input), /Say what this second button writes into a choice of the Job: Direction/u);
    strict_1.default.throws(() => (0, document_generation_draft_js_1.draftDocumentGeneration)(targets, {
        ...input,
        writesChoice: { field: DIRECTION, option: record_pairs_fixture_js_1.BACK },
    }), /Say what “Plan delivery” writes into Direction from now on/u);
    const member = (0, document_generation_draft_js_1.draftDocumentGeneration)(targets, {
        ...input,
        writesChoice: { field: DIRECTION, option: record_pairs_fixture_js_1.BACK, first: record_pairs_fixture_js_1.OUT },
    });
    strict_1.default.deepEqual(member.target, collection.target);
    strict_1.default.match((0, document_generation_draft_js_1.documentGenerationSentence)(target, member), /It writes “Back” into Direction, and “Plan delivery” writes “Out” there from now on/u);
    const third = offer([...(0, record_pairs_fixture_js_1.pairTypes)(), delivery, collection]);
    strict_1.default.equal(third, undefined, 'no choice is free for a third button');
});
(0, node_test_1.default)('a date with a time: into a day or into a time, never the other way round', () => {
    const bound = (0, record_follower_js_1.bindRecordFollowers)(normal((0, record_pairs_fixture_js_1.pairChain)())).filter(({ sourceLabel }) => sourceLabel === 'Visit');
    strict_1.default.deepEqual(bound.map(({ moment }) => moment), ['time', 'time']);
    const words = refused([
        ...(0, record_pairs_fixture_js_1.pairTypes)(),
        { kind: 'addField', entity: (0, record_follows_fixture_js_1.id)('entity', 'visit'), field: (0, record_follows_fixture_js_1.date)('Due') },
        (0, record_follows_fixture_js_1.button)('Plan pick-up', 'visit', 'trip', ['visit_due', 'trip_at']),
    ]);
    strict_1.default.match(words, /they hold different kinds of value/u);
    strict_1.default.equal((0, record_follows_js_1.dayWords)('2031-06-10T16:30:00.000#-21600'), '10 June 2031, 16:30');
    strict_1.default.deepEqual((0, copied_moment_js_1.dateWrite)('2031-06-10T16:30:00.000#-21600'), {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: '2031-06-10T16:30:00.000',
        offsetSeconds: -21600,
    });
    strict_1.default.equal((0, copied_moment_js_1.dateWrite)('2031-06-10'), '2031-06-10');
    strict_1.default.equal((0, copied_moment_js_1.dateWrite)(null), null);
});
