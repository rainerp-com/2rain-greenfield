"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const bulk_change_js_1 = require("../../packages/canonical-model/src/bulk-change.js");
const bulk_plan_js_1 = require("../../packages/operations-agent/src/bulk-plan.js");
const loop_js_1 = require("../../packages/operations-agent/src/loop.js");
const tools_js_1 = require("../../packages/operations-agent/src/tools.js");
const bulk_jobs_js_1 = require("../../packages/postgres-provider/src/bulk-jobs.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
// BULK-1: what each record of a job gets, worked out by the one expression
// language, and the AI's short words turned into the languages of a list.
const PRICE = 'some.app:field.part_price';
const COST = 'some.app:field.part_cost';
const DUE = 'some.app:field.part_due';
const NAME = 'some.app:field.part_name';
const field = (fieldKind, more = {}) => ({
    fieldId: PRICE,
    fieldKind,
    required: false,
    bounds: { precision: 12, scale: 2 },
    ...more,
});
const work = (term) => bulk_change_js_1.BulkDescriptionSchema.parse({
    operationId: 'some.app:operation.part_update',
    queryId: 'some.app:query.part_list',
    list: {},
    change: { [PRICE]: { work: term } },
}).change[PRICE];
const own = (fieldId) => ({ kind: 'field', fieldId });
const number = (value) => ({ kind: 'decimalLiteral', value });
const times = (fieldId, factor) => work({
    kind: 'arithmetic',
    operator: 'multiply',
    left: own(fieldId),
    right: number(factor),
});
(0, node_test_1.default)('a percent, an amount and another field, rounded once to the places of the field', () => {
    const money = field('moneyFieldType');
    const of = (value, record) => (0, bulk_change_js_1.bulkValueOf)(money, value, record);
    strict_1.default.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '10' }), {
        value: '10.5',
    });
    // 0.1 x 1.05 is 0.105: a half goes up, and down below nothing.
    strict_1.default.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '0.1' }), {
        value: '0.11',
    });
    strict_1.default.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '-0.1' }), {
        value: '-0.11',
    });
    strict_1.default.deepEqual(of(work({
        kind: 'arithmetic',
        operator: 'subtract',
        left: own(PRICE),
        right: number('2.5'),
    }), { [PRICE]: '10' }), { value: '7.5' });
    // Another field has more places than this one.
    strict_1.default.deepEqual(of(work(own(COST)), { [COST]: '3.14159' }), {
        value: '3.14',
    });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(field('integerFieldType'), times(PRICE, '1.5'), {
        [PRICE]: '3',
    }), { value: '5' });
});
(0, node_test_1.default)('a record that cannot get a value says why, and gets none', () => {
    const money = field('moneyFieldType', { bounds: { precision: 4, scale: 2 } });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(money, times(PRICE, '2'), { [PRICE]: null }), {
        cannot: 'empty',
    });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(money, times(PRICE, '2'), { [PRICE]: '50' }), {
        cannot: 'tooLarge',
    });
    // Not shown to this person: never taken for empty.
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(money, times(PRICE, '2'), {}), {
        cannot: 'notReadable',
    });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(money, times(NAME, '2'), { [NAME]: 'bolt' }), {
        cannot: 'notReadable',
    });
    const must = field('textFieldType', { required: true });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(must, work(own(NAME)), { [NAME]: null }), {
        cannot: 'empty',
    });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(field('textFieldType'), work(own(NAME)), { [NAME]: null }), { value: null });
});
(0, node_test_1.default)('a date moves on the calendar, also one that is kept as an instant', () => {
    const later = work({
        kind: 'shift',
        unit: 'days',
        from: own(DUE),
        amount: number('7'),
    });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(field('dateFieldType'), later, { [DUE]: '2028-02-25' }), { value: '2028-03-03' });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(field('dateTimeFieldType'), later, {
        [DUE]: '2028-02-25T00:00:00.000Z',
    }), { value: '2028-03-03T00:00:00.000Z' });
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkValueOf)(field('dateFieldType'), later, { [DUE]: null }), { cannot: 'empty' });
});
(0, node_test_1.default)('what is no number and no date is only set or copied', () => {
    strict_1.default.equal((0, bulk_change_js_1.bulkValueRefusal)(field('textFieldType'), times(PRICE, '2')), 'notWorkedOut');
    strict_1.default.equal((0, bulk_change_js_1.bulkValueRefusal)(field('textFieldType'), work(own(NAME))), null);
    strict_1.default.equal((0, bulk_change_js_1.bulkValueRefusal)(field('textFieldType'), { set: 'x' }), null);
    strict_1.default.equal((0, bulk_change_js_1.bulkValueRefusal)(field('moneyFieldType'), work({
        kind: 'path',
        relationIds: ['some.app:relation.part_group'],
        fieldId: PRICE,
    })), 'readsALink');
    strict_1.default.deepEqual((0, bulk_change_js_1.bulkReads)(times(PRICE, '2')), [PRICE]);
});
(0, node_test_1.default)('no second language: what is no expression is refused', () => {
    for (const term of [
        { kind: 'script', code: 'price * 2' },
        'price * 2',
        { kind: 'field', fieldId: 'price' },
    ])
        strict_1.default.throws(() => work(term), /no expression/u);
});
(0, node_test_1.default)('the short words of the AI become the conditions and terms that a list has', () => {
    const kinds = {
        price: 'moneyFieldType',
        due: 'dateFieldType',
        name: 'textFieldType',
    };
    const find = (name) => kinds[name] === undefined
        ? undefined
        : {
            fieldId: `some.app:field.part_${name}`,
            fieldKind: kinds[name],
        };
    const bound = (0, bulk_plan_js_1.bulkConditions)([
        { fieldId: 'price', is: 'lessThan', value: 10 },
        { fieldId: 'due', is: 'atMost', value: { today: -30 } },
        { fieldId: 'name', is: 'empty' },
    ], find);
    strict_1.default.ok((0, index_js_1.parseBoundCondition)(bound), 'the list takes it');
    strict_1.default.throws(() => (0, bulk_plan_js_1.bulkConditions)([{ fieldId: 'colour', is: 'filled' }], find), bulk_plan_js_1.BulkWordsError);
    strict_1.default.throws(() => (0, bulk_plan_js_1.bulkConditions)([{ fieldId: 'price', is: 'like', value: 1 }], find), /one of equal/u);
    strict_1.default.deepEqual((0, bulk_plan_js_1.bulkTerm)({
        kind: 'arithmetic',
        operator: 'multiply',
        left: 'price',
        right: 1.05,
    }, (name) => find(name)?.fieldId), {
        kind: 'arithmetic',
        operator: 'multiply',
        left: own(PRICE),
        right: number('1.05'),
    });
});
(0, node_test_1.default)('the AI is told of many records only where jobs over them are open', () => {
    const words = (manyAtOnce) => JSON.stringify([
        (0, loop_js_1.systemPrompt)({ businessMap: 'a map', turnContext: '', manyAtOnce }),
        (0, tools_js_1.operationsAgentTools)(manyAtOnce),
    ]);
    strict_1.default.doesNotMatch(words(false), /many records|"job"|"turn"|"change"/iu);
    strict_1.default.equal((0, loop_js_1.systemPrompt)(), (0, loop_js_1.systemPrompt)({ businessMap: '', turnContext: '' }));
    const open = words(true);
    strict_1.default.match(open, /plan it once with a selection/u);
    strict_1.default.match(open, /"turn":\{"type":"string","enum":\[[^\]]*"rest"/u);
    strict_1.default.match(open, /never select its records again/u);
    strict_1.default.deepEqual((0, tools_js_1.operationsAgentTools)(true).map(({ name }) => name), (0, tools_js_1.operationsAgentTools)(false).map(({ name }) => name));
});
(0, node_test_1.default)('of a job that ended early the AI hears two ways on, and that choosing again does it twice', () => {
    const job = {
        jobId: 'a-job',
        state: 'paused',
        why: 'changed',
        total: 100,
        done: 40,
        skipped: 1,
        failed: 2,
        rest: 0,
    };
    const said = (more) => (0, bulk_plan_js_1.bulkStanding)({ ...job, ...more }, [], []);
    for (const one of [
        said({}),
        said({ state: 'stopped', why: 'owner', rest: 59 }),
    ]) {
        strict_1.default.equal(one.notDoneYet, 59);
        strict_1.default.match(String(one.ways), /"turn": "rest".*"turn": "undo"/u);
        strict_1.default.match(String(one.ways), /changed a second time/u);
        strict_1.default.match(String(one.ways), /1 that was left as it is stays so and is not in it/u);
        strict_1.default.doesNotMatch(String(one.ways), /exactly the records/u);
        strict_1.default.doesNotMatch(JSON.stringify(one), /plan (?:it|the rest) again/u);
    }
    strict_1.default.match((0, bulk_plan_js_1.bulkSentence)({
        job: { ...job, restOf: 'before' },
        left: [],
        amounts: {},
        stays: 3,
    }, 'price'), /3 that were left as they are stay so and are not in it\.$/u);
    // A person paused it, or its rest was taken up: there is nothing to choose.
    strict_1.default.equal(said({ why: null }).ways, undefined);
    strict_1.default.equal(said({ state: 'stopped', why: null }).ways, undefined);
});
(0, node_test_1.default)('the moment that an operation posts by is read from its own declaration', () => {
    const item = { posting: { documentDateFieldId: DUE } };
    const by = (declared, entity = 'some.app:entity.part') => (0, bulk_jobs_js_1.postsBy)({ effect: { kind: 'updateRecordEffect' }, ...declared }, entity);
    strict_1.default.equal(by({ documentPosting: { roles: { effectiveAt: DUE } } }), DUE);
    strict_1.default.equal(by({ documentPosting: { roles: { date: DUE } } }), DUE);
    for (const issue of ['openItem.issue/v1', 'openItem.issue/v2']) {
        const leg = { bindingVersion: issue, item };
        strict_1.default.equal(by({ openItem: leg }), DUE);
        // Issued and applied in one: it is dated as its issue is.
        strict_1.default.equal(by({
            openItem: { bindingVersion: 'openItem.issueApply/v1', issue: leg },
        }), DUE);
    }
    // These have no day of their own, and most operations post nothing.
    strict_1.default.equal(by({ openItem: { bindingVersion: 'openItem.void/v1', item } }), null);
    strict_1.default.equal(by({ openItem: { bindingVersion: 'openItem.issue/v1', item: {} } }), null);
    strict_1.default.equal(by({ documentPosting: { roles: { item: DUE } } }), null);
    strict_1.default.equal(by({}), null);
});
(0, node_test_1.default)('the shipped stock operations say by which moment they post', () => {
    const release = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const target = (of) => of.targetId;
    const said = release.operations.flatMap((one) => {
        const readBackQueryId = target(one.readBack);
        const moment = (0, bulk_jobs_js_1.postsBy)({
            ...one,
            readBackQueryId,
            permissionId: target(one.permission),
        }, readBackQueryId.replace(':query.', ':entity.').replace(/_get$/u, ''));
        return moment === null ? [] : [[String(one.operationId), moment]];
    });
    const at = (kind, name) => `northstar.app:${kind}.${name}`;
    strict_1.default.deepEqual(Object.fromEntries(said), {
        [at('operation', 'inventory_transaction_post')]: at('field', 'inventory_transaction_effective_at'),
        // Its review and its cancelling book nothing, so they have no moment.
        [at('operation', 'stock_count_post')]: at('field', 'stock_count_counted_at'),
        [at('operation', 'bookkeeping_draft_post')]: at('field', 'bookkeeping_draft_date'),
    });
});
