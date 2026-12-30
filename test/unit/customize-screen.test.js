"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const verification_leftovers_js_1 = require("../../packages/postgres-provider/src/verification-leftovers.js");
const document_template_form_js_1 = require("../../apps/web/src/document-template-form.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const patchId = '11111111-1111-4111-8111-111111111111';
function fakeService(calls) {
    return {
        activate: (id) => {
            calls.push(`activate ${id}`);
            return Promise.resolve({
                releaseId: 'r',
                releaseRoot: 'a'.repeat(64),
                status: 'activated',
            });
        },
        approve: (id) => {
            calls.push(`approve ${id}`);
            return Promise.resolve({
                activationAttemptId: 'x',
                renderedDiff: 'New record type "Equipment" with 1 field:',
                status: 'approved',
            });
        },
        draft: (input, channel) => {
            calls.push(`draft ${channel} ${JSON.stringify(input)}`);
            const parsed = (0, index_js_1.parseCustomizationPatch)(input);
            if (parsed.status === 'unsupported') {
                return Promise.resolve({
                    message: parsed.message,
                    missingCapability: parsed.missingCapability,
                    status: 'unsupported',
                });
            }
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: patchId,
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'New record type "Equipment" with 1 field:\n  - Name (text, required)',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        recover: (mode, expected) => {
            calls.push(`${mode} ${expected.attemptId} ${expected.fence}`);
            return Promise.resolve({ releaseRoot: 'a'.repeat(64) });
        },
        rollback: () => {
            calls.push('rollback');
            return Promise.resolve({
                releaseId: 'r',
                releaseRoot: 'a'.repeat(64),
                status: 'rolledBack',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve({
            choiceFields: [],
            lists: [
                {
                    columns: [
                        { fieldId: 'northstar.app:field.location_code', label: 'Code' },
                        { fieldId: 'northstar.app:field.location_name', label: 'Name' },
                    ],
                    label: 'Location list',
                    surfaceId: 'northstar.app:surface.location_list',
                },
            ],
            recordTypes: [
                {
                    entityId: 'northstar.app:entity.party',
                    label: 'Party',
                    tenantAuthored: false,
                },
            ],
        }),
    };
}
(0, node_test_1.default)('the Customize screen offers the four kinds and the live state', async () => {
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(fakeService([]), 'http://local/?customize', null);
    strict_1.default.equal(response.statusCode, 200);
    for (const kind of [
        'addRecordType',
        'addField',
        'addChoice',
        'arrangeLayout',
    ]) {
        strict_1.default.match(response.html, new RegExp(`data-customize-form="${kind}"|A new choice`, 'u'));
    }
    strict_1.default.match(response.html, /The standard application, with no customizations/u);
    strict_1.default.match(response.html, /<header[^>]*>.*Back to the application.*<h1>Customize this application<\/h1>.*<\/header>/u);
    strict_1.default.match(response.html, /href="#record-types-fields"/u);
    strict_1.default.match(response.html, /Price lines from the catalog <input name="priced_quantity"/u);
    strict_1.default.match(response.html, /<section[^>]+id="record-types-fields"><h3>Record types and fields<\/h3><form method="post" data-customize-form="addRecordType"><fieldset class="panel"><legend>A new record type<\/legend>/u);
    strict_1.default.doesNotMatch(response.html, /<script/u);
});
(0, node_test_1.default)('Customize shows a drafted instant in local display format and retains the ISO value', async () => {
    const createdAt = '2026-11-29T07:45:00.000Z';
    const service = fakeService([]);
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...service,
        async status() {
            return {
                ...(await service.status()),
                patches: [
                    {
                        createdAt,
                        patchId,
                        kind: 'addField',
                        displayLabel: 'Reference',
                        state: 'drafted',
                    },
                ],
            };
        },
    }, '/?customize', null);
    const expectedLocalTime = new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(new Date(createdAt));
    const row = response.html.match(/<tr[^>]+data-patch-state="drafted"[^>]*>.*?<\/tr>/su)?.[0];
    strict_1.default.ok(row);
    strict_1.default.ok(row.includes(`<time datetime="${createdAt}">${expectedLocalTime}</time>`));
});
(0, node_test_1.default)('Customize history says a change was approved by its own author (SOLE-OWNER-APPROVAL-1 ruling 5)', async () => {
    const service = fakeService([]);
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...service,
        async status() {
            return {
                ...(await service.status()),
                patches: [
                    {
                        createdAt: '2026-12-20T07:00:00.000Z',
                        patchId,
                        kind: 'addField',
                        displayLabel: 'Reference',
                        state: 'live',
                        ownApproval: true,
                    },
                ],
            };
        },
    }, '/?customize', null);
    const row = response.html.match(/<tr[^>]+data-patch-state="live"[^>]*>.*?<\/tr>/su)?.[0];
    strict_1.default.ok(row);
    strict_1.default.match(row, /data-own-approval>· approved by its own author; nobody else checked it/u);
});
(0, node_test_1.default)('Customize says it of a live workflow that nothing starts any more', async () => {
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...fakeService([]),
        async workflows() {
            return [
                {
                    workflowId: 'after-receiving',
                    trigger: 'A goods receipt is posted',
                    idle: true,
                    grants: {
                        queries: ['northstar.app:query.item_list'],
                        operations: [],
                    },
                    body: 'sdk.sleep(2);',
                },
            ];
        },
    }, 'http://local/?customize', null);
    strict_1.default.match(response.html, /Nothing starts this workflow any more\. Make one that starts on one of your own record types\./u);
    strict_1.default.doesNotMatch(response.html, /this workflow may read/u);
});
(0, node_test_1.default)('Customize shows bound workflow source and grants read-only', async () => {
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...fakeService([]),
        async workflows() {
            return [
                {
                    workflowId: 'inspection-review',
                    trigger: 'A goods receipt is posted',
                    grants: {
                        queries: ['northstar.app:query.receipt_items'],
                        operations: ['northstar.app:operation.inspection_create'],
                    },
                    body: 'sdk.sleep(2); // <script>',
                },
            ];
        },
    }, 'http://local/?customize', null);
    const section = response.html.match(/<section\b[^>]*\bdata-customize-workflows\b[^>]*>.*?<\/section>/su)?.[0];
    strict_1.default.ok(section);
    strict_1.default.match(section, /A goods receipt is posted/u);
    strict_1.default.match(section, /may use the inspection create action and read receipt items/u);
    strict_1.default.match(section, /northstar\.app:operation\.inspection_create/u);
    strict_1.default.match(section, /northstar\.app:query\.receipt_items/u);
    strict_1.default.match(section, /<code>sdk\.sleep\(2\); \/\/ &lt;script&gt;<\/code>/u);
    strict_1.default.doesNotMatch(section, /<(?:textarea|input|button|script)\b/u);
});
(0, node_test_1.default)('a workflow at rest says why on its card, and each is taken off beside the cards', async () => {
    const card = (workflowId, rests) => ({
        workflowId,
        trigger: 'A posted goods receipt starts it.',
        grants: { queries: [], operations: [] },
        body: '',
        ...(rests && { rests }),
    });
    const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...fakeService([]),
        workflows: () => Promise.resolve([
            card('runs-on'),
            card('at-rest', '“Needs <service>” needs an approval of its own.'),
        ]),
    }, 'http://local/?customize', null);
    strict_1.default.equal(html.match(/data-workflow-rests/gu)?.length, 1);
    strict_1.default.match(html, /It rests: nothing starts it\.<\/strong> “Needs &lt;service&gt;” needs an approval of its own\./u);
    strict_1.default.deepEqual([...html.matchAll(/name="takeOff" value="([^"]+)"/gu)].map(([, id]) => id), ['runs-on', 'at-rest']);
});
(0, node_test_1.default)('adding fields to one record type uses a single review and keeps the single-field shape', async () => {
    const entity = 'northstar.app:entity.party';
    const first = {
        kind: 'addField',
        entity,
        field: { label: 'Contact', type: 'text' },
    };
    const submission = {
        kind: 'addField',
        action: 'draft',
        entity,
        field_1_label: 'Contact',
        field_2_label: ' ',
        field_2_type: 'text',
    };
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)(submission), first);
    const calls = [];
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(fakeService(calls), 'http://local/?customize', {
        ...submission,
        field_3_label: 'Visits',
        field_3_type: 'number',
        field_6_label: 'Tier',
        field_6_type: 'choice',
        field_6_options: 'B, A',
    });
    strict_1.default.equal(calls.length, 1);
    strict_1.default.match(calls[0], /^draft visualBuilder /u);
    const sent = JSON.parse(calls[0].slice('draft visualBuilder '.length));
    strict_1.default.deepEqual(sent, {
        kind: 'changeSet',
        patches: [
            first,
            { kind: 'addField', entity, field: { label: 'Visits', type: 'number' } },
            {
                kind: 'addField',
                entity,
                field: { label: 'Tier', type: 'choice', options: ['B', 'A'] },
            },
        ],
    });
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)(sent).status, 'parsed');
    strict_1.default.match(response.html, /data-customize-action="approve"/u);
});
(0, node_test_1.default)('an unfinished extra field stops the entire form before drafting', async () => {
    for (const partial of [
        { field_2_type: 'date' },
        { field_2_options: 'One, Two' },
        { field_2_unique: 'company' },
        { field_2_required: 'on' },
    ]) {
        const calls = [];
        const response = await (0, customize_screen_js_1.renderCustomizeScreen)(fakeService(calls), 'http://local/?customize', {
            kind: 'addField',
            action: 'draft',
            entity: 'northstar.app:entity.party',
            field_1_label: 'Contact',
            field_2_label: ' ',
            ...partial,
        });
        strict_1.default.deepEqual(calls, []);
        strict_1.default.match(response.html, /Enter a name for field 2/u);
    }
});
(0, node_test_1.default)('a described record type drafts as one typed patch and shows its plain diff with Approve', async () => {
    const calls = [];
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(fakeService(calls), 'http://local/?customize', {
        action: 'draft',
        field_1_label: 'Name',
        field_1_type: 'text',
        field_2_label: 'Status',
        field_2_options: 'In service, Retired',
        field_2_type: 'choice',
        field_3_label: '',
        kind: 'addRecordType',
        label: 'Equipment',
    });
    strict_1.default.equal(response.statusCode, 200);
    strict_1.default.match(response.html, /data-customize-result="drafted"/u);
    strict_1.default.match(response.html, /<section class="panel" data-customize-diff><h2>What this change does<\/h2><pre>New record type &quot;Equipment&quot; with 1 field:\n {2}- Name \(text, required\)<\/pre>/u);
    strict_1.default.match(response.html, /data-customize-action="approve"/u);
    strict_1.default.equal(calls.length, 1);
    strict_1.default.match(calls[0], /^draft visualBuilder /u);
    const sent = JSON.parse(calls[0].replace(/^draft visualBuilder /u, ''));
    const parsed = (0, index_js_1.parseCustomizationPatch)(sent);
    strict_1.default.equal(parsed.status, 'parsed');
    strict_1.default.deepEqual(sent, {
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Status', options: ['In service', 'Retired'], type: 'choice' },
        ],
        kind: 'addRecordType',
        label: 'Equipment',
    });
});
(0, node_test_1.default)('approve, activate and roll back each act once and say what happened', async () => {
    const calls = [];
    const service = fakeService(calls);
    const approved = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'approve',
        patchId,
    });
    strict_1.default.match(approved.html, /data-customize-action="activate"/u);
    const activated = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'activate',
        patchId,
    });
    strict_1.default.match(activated.html, /data-customize-result="activated"/u);
    const rolledBack = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'rollback',
        releaseId: 'r',
        fence: '2',
    });
    strict_1.default.match(rolledBack.html, /data-customize-result="rolledBack"/u);
    strict_1.default.match(rolledBack.html, /Every record entered under it is kept/u);
    strict_1.default.deepEqual(calls, [
        `approve ${patchId}`,
        `activate ${patchId}`,
        'rollback',
    ]);
});
(0, node_test_1.default)('a database conflict on Approve or Activate says pressing it again is safe, never the database words', async () => {
    // STORAGE-DEADLOCK-1: raw, and wrapped by another error.
    const raw = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    for (const error of [raw, new Error('storage failed', { cause: raw })])
        for (const [action, label, says] of [
            ['approve', 'Approve', /Nothing was changed\. Pressing Approve again/u],
            ['activate', 'Activate', /Pressing Activate again is safe/u],
        ]) {
            const response = await (0, customize_screen_js_1.renderCustomizeScreen)({ ...fakeService([]), [action]: () => Promise.reject(error) }, 'http://local/?customize', {
                action,
                patchId,
                ...(action === 'approve' && { reviewedDigest: 'seen' }),
            });
            strict_1.default.equal(response.statusCode, 409);
            strict_1.default.match(response.html, says);
            strict_1.default.doesNotMatch(response.html, /deadlock|storage failed/u);
            strict_1.default.match(response.html, new RegExp(`data-customize-action="${action}".*>${label}</button>`, 'u'));
            if (action === 'approve')
                strict_1.default.match(response.html, /name="reviewedDigest" value="seen"/u);
        }
    // BATCH-253: an earlier check's test records are named by their refusal,
    // even when a deadlock is what kept them from being cleared.
    strict_1.default.deepEqual([...customize_screen_js_1.SPEAKS_FOR_ITSELF].sort(), Object.keys(verification_leftovers_js_1.VERIFICATION_REFUSAL_SENTENCES).sort());
    const named = (0, verification_leftovers_js_1.leadWithVerificationSentence)(Object.assign(new Error('Customer probe 7: deadlock detected'), {
        code: 'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
        cause: raw,
    }));
    for (const error of [
        named,
        Object.assign(new Error(named.message, { cause: raw }), {
            cleanupError: { code: 'VERIFICATION_CLEANUP_INCOMPLETE' },
        }),
    ]) {
        const left = await (0, customize_screen_js_1.renderCustomizeScreen)({ ...fakeService([]), approve: () => Promise.reject(error) }, 'http://local/?customize', { action: 'approve', patchId });
        strict_1.default.match(left.html, /left test records behind/u);
        strict_1.default.match(left.html, /Customer probe 7/u);
        strict_1.default.doesNotMatch(left.html, /Pressing Approve again is safe/u);
    }
    // A refusal of the change itself still speaks for itself.
    const refused = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...fakeService([]),
        approve: () => Promise.reject(Object.assign(new Error('Pick another label.'), {
            code: 'CUSTOMIZE_REFUSED',
        })),
    }, 'http://local/?customize', { action: 'approve', patchId });
    strict_1.default.match(refused.html, /Pick another label\./u);
});
(0, node_test_1.default)('an unsupported request is named and nothing is recorded', async () => {
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(fakeService([]), 'http://local/?customize', { action: 'draft', kind: 'addWorkflow' });
    strict_1.default.equal(response.statusCode, 422);
    strict_1.default.match(response.html, /data-customize-refusal="addWorkflow"/u);
    strict_1.default.match(response.html, /Nothing was recorded/u);
});
(0, node_test_1.default)('an arranged list becomes order, hide and relabel by field', () => {
    const patch = (0, customize_screen_js_1.patchFromForm)({
        column_1_field: 'northstar.app:field.location_code',
        column_1_hide: 'on',
        column_1_label: 'Code',
        column_1_position: '2',
        column_2_field: 'northstar.app:field.location_name',
        column_2_label: 'Location',
        column_2_position: '1',
        columns: '2',
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.location_list',
    });
    strict_1.default.deepEqual(patch, {
        hide: ['northstar.app:field.location_code'],
        kind: 'arrangeLayout',
        order: ['northstar.app:field.location_name'],
        relabel: [
            { field: 'northstar.app:field.location_name', label: 'Location' },
        ],
        surface: 'northstar.app:surface.location_list',
    });
    strict_1.default.equal((0, index_js_1.parseCustomizationPatch)(patch).status, 'parsed');
});
(0, node_test_1.default)('Customize reports activation on another page until the operation settles', async () => {
    const service = fakeService([]);
    let finish;
    const gate = new Promise((resolve) => {
        finish = resolve;
    });
    const activate = service.activate;
    service.activate = async (id) => {
        await gate;
        return activate(id);
    };
    const approving = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'approve',
        patchId,
    });
    strict_1.default.match(approving.html, /Activating your change…/u);
    const work = (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'activate',
        patchId,
    });
    try {
        const overview = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
        strict_1.default.match(overview.html, /Activation is still running/u);
    }
    finally {
        finish();
        await work;
    }
    strict_1.default.doesNotMatch((await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null)).html, /Activation is still running/u);
});
(0, node_test_1.default)('the live platform upgrade is the named and release-bound rollback target', async () => {
    const calls = [];
    const service = fakeService(calls);
    const status = await service.status();
    service.status = () => Promise.resolve({
        ...status,
        rollbackAvailable: true,
        activeReleaseId: 'selected-release',
        activeChain: [{ kind: 'addField', patchId, displayLabel: 'Order note' }],
        upgrades: [
            {
                candidateReleaseId: 'selected-release',
                upgradeId: 'upgrade-b',
                state: 'live',
            },
        ],
        upgradeRefusal: {
            code: 'CUSTOMIZE_BASE_MOVED',
            message: 'This chain cannot be upgraded.',
        },
    });
    service.rollback = (releaseId, fence) => {
        calls.push(releaseId, fence);
        return Promise.resolve({ releaseRoot: 'restored' });
    };
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    strict_1.default.match(page.html, /Latest: Platform upgrade upgrade-b/u);
    strict_1.default.match(page.html, /name="releaseId" value="selected-release"/u);
    strict_1.default.match(page.html, /CUSTOMIZE_BASE_MOVED/u);
    service.status = () => Promise.resolve({
        ...status,
        activeReleaseId: 'selected-release',
        historyUnavailable: true,
        rollbackAvailable: true,
    });
    const unavailable = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    strict_1.default.match(unavailable.html, /customization history is unavailable/u);
    strict_1.default.match(unavailable.html, /name="releaseId" value="selected-release"/u);
    strict_1.default.equal((await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'rollback',
    })).statusCode, 409);
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'rollback',
        releaseId: 'selected-release',
        fence: '2',
    });
    strict_1.default.deepEqual(calls, ['selected-release', '2']);
});
(0, node_test_1.default)('both failed activation actions submit the displayed attempt and fence', async () => {
    const calls = [];
    const service = fakeService(calls);
    const status = await service.status();
    service.status = async () => ({
        ...status,
        failedActivation: { attemptId: patchId, fence: '8' },
    });
    const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    for (const action of ['reverify', 'revert']) {
        const form = page.html.match(new RegExp(`<form method="post" data-customize-action="${action}">([^]*?)</form>`, 'u'))?.[1];
        strict_1.default.ok(form);
        strict_1.default.ok(form.includes(`name="attemptId" value="${patchId}"`));
        strict_1.default.ok(form.includes('name="fence" value="8"'));
        await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
            action,
            attemptId: patchId,
        });
        await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
            action,
            attemptId: patchId,
            fence: '8',
        });
    }
    strict_1.default.deepEqual(calls, [`reverify ${patchId} 8`, `revert ${patchId} 8`]);
});
(0, node_test_1.default)('the template form preserves representable labels and refuses layouts it cannot represent', () => {
    const queryId = 'northstar.app:query.work_get';
    const childQueryId = 'northstar.app:query.work_lines_list';
    const parentRelationId = 'northstar.app:relation.work_lines_parent';
    const fieldId = 'northstar.app:field.work_name';
    const child = {
        fieldId: 'northstar.app:field.work_lines_description',
        label: 'Description',
        kind: 'textFieldType',
    };
    const table = {
        kind: 'table',
        queryId: childQueryId,
        parentRelationId,
        label: 'Work',
        currencyFieldId: null,
        columns: [{ fieldId: child.fieldId, label: 'Instructions' }],
    };
    const revision = {
        schemaVersion: 'v6',
        entityId: 'northstar.app:entity.work',
        templateId: 'northstar.app:template.work',
        revisionId: 'northstar.app:revision.work_first',
        documentKind: 'workOrder',
        label: 'Service work order',
        headerQueryId: queryId,
        identityFieldId: fieldId,
        currencyFieldId: null,
        pageNumbers: true,
        format: {
            locale: 'en-CA',
            timeZone: 'UTC',
            currency: 'CAD',
            dateStyle: 'medium',
            numberGrouping: true,
            pageSize: 'LETTER',
        },
        layout: [
            { kind: 'heading', text: 'Work order' },
            { kind: 'text', text: 'First terms' },
            { kind: 'field', fieldId, label: 'Issued as' },
            table,
        ],
    };
    const form = {
        previousRevisionId: revision.revisionId,
        label: revision.label,
        identity: queryId + '/' + fieldId,
        heading: 'Work order',
        body: 'First terms',
        field_0: queryId + '/' + fieldId,
        column_0: [childQueryId, parentRelationId, child.fieldId].join('/'),
        tableLabel: table.label,
        locale: 'en-CA',
        timeZone: 'UTC',
        currency: 'CAD',
        dateStyle: 'medium',
        pageSize: 'A4',
        pageNumbers: 'on',
        numberGrouping: 'on',
    };
    const target = {
        entityId: revision.entityId,
        label: 'Work',
        queries: [
            { queryId, fields: [{ fieldId, label: 'Name', kind: 'textFieldType' }] },
        ],
        tables: [
            {
                queryId: childQueryId,
                relationId: parentRelationId,
                label: 'Work',
                fields: [child],
            },
        ],
        templates: [revision],
    };
    const revised = (0, document_template_form_js_1.templatePatchFromForm)(form, target);
    strict_1.default.equal(revised.format.pageSize, 'A4');
    strict_1.default.deepEqual(revised.layout, revision.layout);
    for (const layout of [
        [...revision.layout, table],
        [
            revision.layout[0],
            revision.layout[1],
            { kind: 'text', text: 'Second terms' },
            ...revision.layout.slice(2),
        ],
    ]) {
        strict_1.default.throws(() => (0, document_template_form_js_1.templatePatchFromForm)(form, {
            ...target,
            templates: [{ ...revision, layout }],
        }), /This template layout cannot be edited in this form/u);
    }
});
