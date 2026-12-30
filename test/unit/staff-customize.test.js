"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const staff_customize_js_1 = require("../../apps/api/src/staff-customize.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const actor = { principalId: 'a person' };
const field = {
    kind: 'addField',
    entity: 'northstar.app:entity.location',
    field: { label: 'Dock', type: 'text' },
};
(0, node_test_1.default)('every setting is off when absent and an unknown value stops the start', () => {
    strict_1.default.equal((0, staff_customize_js_1.staffCustomizeSetting)(undefined, true), false, 'the page is on without the setting');
    strict_1.default.equal((0, staff_customize_js_1.staffCustomizeSetting)('off', true), false);
    strict_1.default.equal((0, staff_customize_js_1.staffCustomizeSetting)('on', true), true);
    for (const value of ['', 'yes', 'ON', 'true'])
        strict_1.default.throws(() => (0, staff_customize_js_1.staffCustomizeSetting)(value, true), value);
    strict_1.default.throws(() => (0, staff_customize_js_1.staffCustomizeSetting)('on', false));
    const none = { model: false, changes: false };
    strict_1.default.deepEqual((0, staff_customize_js_1.staffAssistantSetting)(undefined, true), none);
    strict_1.default.deepEqual((0, staff_customize_js_1.staffAssistantSetting)('off', true), none);
    // `on` means what it meant before, whether or not the page is served.
    for (const page of [true, false])
        strict_1.default.deepEqual((0, staff_customize_js_1.staffAssistantSetting)('on', page), {
            model: true,
            changes: false,
        });
    strict_1.default.deepEqual((0, staff_customize_js_1.staffAssistantSetting)('changes', true), {
        model: true,
        changes: true,
    });
    strict_1.default.throws(() => (0, staff_customize_js_1.staffAssistantSetting)('changes', false));
    strict_1.default.throws(() => (0, staff_customize_js_1.staffAssistantSetting)('all', true));
});
(0, node_test_1.default)("the open kinds are today's, and a set is never open on this page", () => {
    const open = (0, staff_customize_js_1.openReviewKinds)();
    strict_1.default.deepEqual(open, {
        byPerson: ['addField', 'requireApproval'],
        byAssistant: ['requireApproval'],
        inSet: [],
    });
    const set = (...patches) => ({ kind: 'changeSet', patches });
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)(field, open, 'byPerson'), true);
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)(field, open, 'byAssistant'), false);
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)(set(field), open, 'byPerson'), false);
    const wider = { ...open, inSet: ['addField'] };
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)(set(field, field), wider, 'byPerson'), true);
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)(set(field, { kind: 'addRecordType' }), wider, 'byPerson'), false, 'one closed member did not close the set');
    strict_1.default.equal((0, staff_customize_js_1.changeIsOpen)({ ...set(field), reuse: [] }, wider, 'byPerson'), false);
});
(0, node_test_1.default)('what the installer opened is added, and an automation stays closed', () => {
    const open = (0, staff_customize_js_1.openReviewKinds)(new Set(['addPopupActionRevision', 'addField']));
    strict_1.default.deepEqual(open, {
        byPerson: ['addField', 'requireApproval', 'addPopupActionRevision'],
        byAssistant: ['requireApproval', 'addPopupActionRevision', 'addField'],
        inSet: [],
    });
    const button = (kind) => (0, staff_customize_js_1.changeIsOpen)({
        kind: 'addPopupActionRevision',
        target: { kind },
    }, open, 'byPerson');
    strict_1.default.equal(button('operation'), true);
    strict_1.default.equal(button('workflowStart'), false);
});
(0, node_test_1.default)('no migration, starter or release switches the page or a kind on', () => {
    const found = (0, node_child_process_1.spawnSync)('git', [
        'grep',
        '-lE',
        'STAFF_ERP_CUSTOMIZE|STAFF_ERP_ASSISTANT|openReviewKinds',
        '--',
        'db',
        'packages',
        'scripts',
        'apps/web/release',
        'apps/web/scripts',
    ], { encoding: 'utf8' });
    strict_1.default.equal(found.stderr, '');
    strict_1.default.equal(found.stdout, '', 'something installed switches the page on');
});
(0, node_test_1.default)('a type that may not be read answers like one that is not there', () => {
    const known = {
        entities: new Set(['a:entity.open', 'a:entity.shut']),
        hidden: new Set(['a:entity.shut', 'a:field.shut']),
    };
    const asks = (change) => (0, staff_customize_js_1.namesUnavailable)(change, known);
    strict_1.default.equal(asks({ kind: 'addField', entity: 'a:entity.open' }), false);
    for (const entity of ['a:entity.shut', 'a:entity.none'])
        strict_1.default.equal(asks({ kind: 'addField', entity }), true, entity);
    strict_1.default.equal(asks({
        kind: 'addField',
        entity: 'a:entity.open',
        pickFrom: 'a:entity.shut',
    }), true);
    strict_1.default.equal(asks({ kind: 'requireApproval', argumentFields: ['a:field.shut'] }), true);
    const set = (entity) => asks({ kind: 'changeSet', patches: [{ kind: 'addField', entity }] });
    strict_1.default.equal(set('a:entity.shut'), true);
    strict_1.default.equal(set('a:entity.added_by_the_set'), false);
});
(0, node_test_1.default)('a refusal in words never names a record type the person may not read', () => {
    const read = {
        hidden: new Set(['a:entity.pay']),
        hiddenLabels: ['Pay (net)'],
    };
    const answer = (message, more = {}) => (0, staff_customize_js_1.refusedWithoutNames)({ status: 'rejected', message, ...more }, read);
    const general = {
        status: 'refused',
        code: 'CUSTOMIZE_CHANGE_DOES_NOT_FIT',
        message: 'This change does not fit the rest of the application. Nothing was saved. Ask the owner to make it.',
    };
    // The sentence of a step: it names the other record as well.
    strict_1.default.deepEqual(answer('“Agree” on Orders also presses “Settle” on Pay (net).'), general);
    strict_1.default.deepEqual(answer('It does not fit.', { issues: ['a:entity.pay is used'] }), general);
    for (const said of [
        '“Agree” on Orders needs an approval.',
        'Repay (network) is not Pay.',
        'a:entity.pay_day is used',
    ])
        strict_1.default.deepEqual(answer(said), { status: 'rejected', message: said });
});
(0, node_test_1.default)('only a refusal written for the person reaches the page', async () => {
    const failing = (error) => (0, staff_customize_js_1.speakingPlainly)({ review: { send: () => Promise.reject(error) } }, () => Promise.resolve('plain words')).review.send();
    await strict_1.default.rejects(failing(new Error('relation "x" does not exist')), {
        message: 'plain words',
    });
    await strict_1.default.rejects(failing(Object.assign(new Error('said'), { code: 'CUSTOMIZE_X' })), { message: 'said' });
});
(0, node_test_1.default)('an unreadable record type is dropped wherever it is named', () => {
    strict_1.default.deepEqual((0, staff_customize_js_1.withoutHidden)({
        lists: [
            { surfaceId: 's1', columns: [{ fieldId: 'f1' }, { fieldId: 'x' }] },
            { surfaceId: 'x' },
        ],
        types: [{ entityId: 'e1', parent: { entityId: 'x' } }],
        ids: ['x', 'y'],
    }, new Set(['x'])), {
        lists: [{ surfaceId: 's1', columns: [{ fieldId: 'f1' }] }],
        types: [],
        ids: ['y'],
    });
});
/** A service that records who each draft names. */
function recording(targets, seen) {
    return {
        draft: (_input, _channel, _signal, who) => {
            seen.push(who);
            return Promise.resolve({
                status: 'refused',
                message: 'recorded',
            });
        },
        status: () => Promise.reject(new Error('not read')),
        targets: () => Promise.resolve({
            choiceFields: [],
            lists: [],
            recordTypes: [],
            ...targets,
        }),
    };
}
(0, node_test_1.default)('every draft of the page names the person who made it', async () => {
    const seen = [];
    const service = recording({
        timeEntries: [
            {
                entityId: 'northstar.app:entity.custom_job',
                label: 'Job',
                change: { kind: 'addTimeEntries' },
            },
        ],
        guardMoves: [
            {
                entityId: 'e',
                label: 'Job',
                booked: true,
                linkedLifecycles: [],
                moves: [{ operationId: 'o', label: 'Start', to: 's' }],
            },
        ],
    }, seen);
    for (const form of [
        { kind: 'setTimeClockRules', flagOpenAfterHours: '12' },
        { kind: 'addTimeEntries', entityId: 'northstar.app:entity.custom_job' },
        { kind: 'guardMove', entityId: 'e', operationId: 'o', notBooked: '1' },
        { kind: 'addField', entity: 'e', field_1_label: 'Dock' },
    ])
        await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', { action: 'draft', ...form }, '', actor);
    strict_1.default.equal(seen.length, 4, 'a form was not drafted');
    for (const who of seen)
        strict_1.default.equal(who, actor, 'a draft was saved without its person');
    // The rest by their text: each call passes the page's own person last.
    const source = await (0, promises_1.readFile)('apps/web/src/customize-screen.ts', 'utf8');
    const calls = source.split('service.draft(').slice(1);
    strict_1.default.ok(calls.length >= 40);
    for (const call of calls) {
        let depth = 1;
        let end = 0;
        for (; depth; end += 1)
            depth += '([{'.includes(call[end])
                ? 1
                : ')]}'.includes(call[end])
                    ? -1
                    : 0;
        strict_1.default.match(call.slice(0, end - 1), /undefined,\s*actor,?\s*$/u, 'a draft call names no person');
    }
});
(0, node_test_1.default)('each form offered to a signed-in person drafts the kind it stands for', () => {
    const targets = {
        recordTypes: [{ entityId: 'e', label: 'Location', tenantAuthored: false }],
        lists: [
            {
                surfaceId: 's',
                label: 'Locations',
                columns: [],
                savedView: { columns: [], filters: [] },
            },
        ],
        metricLists: [{ surfaceId: 's', label: 'L', views: [], measures: [] }],
        reports: [{ source: { listSurfaceId: 's' }, label: 'L' }],
        choiceFields: [],
    };
    const editors = {
        addMetricCard: 'metric',
        addReportRevision: 'report',
        arrangeLayout: 'arrange',
        saveListView: 'saveView',
    };
    for (const [kind, draw] of Object.entries(customize_screen_js_1.SIGNED_IN_FORMS)) {
        const html = draw(targets);
        const kinds = [...html.matchAll(/name="kind" value="([^"]+)"/gu)].map((match) => match[1]);
        if (editors[kind]) {
            strict_1.default.deepEqual(kinds, []);
            strict_1.default.match(html, new RegExp(`<select[^>]* name="${editors[kind]}"`, 'u'));
        }
        else
            strict_1.default.deepEqual(kinds, [kind]);
    }
});
