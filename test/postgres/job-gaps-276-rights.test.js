"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-618 (estimate 200 s)
/**
 * JOB-GAPS-276 on PostgreSQL, the crossings. A price of a ready-made list that
 * starts from an item's cost, once copied, stays hidden from a person who may
 * not see costs: on the page, in the history and from the assistant. And what
 * an action needs (a line, a price, a photo) is asked by several steps in one
 * press and by an action that needs an approval, and then nothing is changed.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_operation_gateway_js_2 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const job_gaps_276_setup_js_1 = require("../helpers/job-gaps-276-setup.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const published_photo_js_1 = require("../helpers/published-photo.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
const N = 'northstar.app:';
const PRICE = 'sells_at';
const LINES = 'custom_sheet_lines';
const COPY = (0, line_fill_fixture_js_1.field)(`sheet_lines_${PRICE}`);
const step = (name, ...patches) => ({
    name,
    draft: () => patches.length === 1 ? patches[0] : { kind: 'changeSet', patches },
});
const cad = {
    label: 'Sells at',
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
};
const alsoMoves = (action, link, does) => ({
    kind: 'addLinkedStep',
    entity: (0, line_fill_fixture_js_1.id)('entity', 'rounds'),
    action,
    link: (0, line_fill_fixture_js_1.relation)(`rounds_${link}`),
    operation: (0, line_fill_fixture_js_1.id)('operation', `extras_action_${does}`),
});
const STEPS = [
    step('Lists and sheets with a price', ...(0, line_fill_fixture_js_1.fillHostPatches)(), ...['pattern_lines', 'sheet_lines'].map((entity) => ({
        kind: 'addField',
        entity: (0, line_fill_fixture_js_1.id)('entity', entity),
        field: cad,
    })), {
        kind: 'addLink',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'),
        target: `${N}entity.item`,
        label: 'Item',
        required: false,
    }),
    step('A list sells an item at its cost', {
        kind: 'declareStartingValue',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'pattern_lines'),
        fieldId: (0, line_fill_fixture_js_1.field)(`pattern_lines_${PRICE}`),
        from: `${(0, line_fill_fixture_js_1.relation)('pattern_lines_item')} ${N}field.item_standard_cost_cad`,
    }),
    step('A sheet takes the lines with their price', (0, job_gaps_276_setup_js_1.pricedFill)({
        amounts: [{ from: (0, line_fill_fixture_js_1.field)(`pattern_lines_${PRICE}`), to: COPY }],
    })),
    step('A sheet shows what was changed', {
        kind: 'declareChangeHistory',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'sheet'),
        show: true,
    }),
    step('Extras and changes', ...(0, job_gaps_276_setup_js_1.extraPatches)('Extras'), ...(0, job_gaps_276_setup_js_1.extraPatches)('Changes')),
    ...['Extras', 'Changes'].flatMap((label) => (0, job_gaps_276_setup_js_1.rulesOn)(label).map((rule) => step(`${label}: ${rule.requires.kind}`, rule))),
    step('Rounds move two extras at once', {
        kind: 'addRecordType',
        label: 'Rounds',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, ...['First', 'Second'].map((label) => ({
        kind: 'addLink',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'rounds'),
        target: (0, line_fill_fixture_js_1.id)('entity', 'extras'),
        label,
        required: false,
    })), {
        kind: 'declareLifecycle',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'rounds'),
        initial: 'New',
        states: [{ label: 'New' }, { label: 'Sent' }, { label: 'Checked' }],
        transitions: [
            { label: 'Send', from: 'New', to: 'Sent' },
            { label: 'Check', from: 'New', to: 'Checked' },
        ],
    }),
    step('Send asks for both', alsoMoves('Send', 'first', 'ask'), alsoMoves('Send', 'second', 'ask')),
    step('Check puts both in order', alsoMoves('Check', 'first', 'in_order'), alsoMoves('Check', 'second', 'in_order')),
    ...['Ask', 'In order'].map((action) => step(`${action} of a change needs a yes`, {
        kind: 'requireApproval',
        entity: (0, line_fill_fixture_js_1.id)('entity', 'changes'),
        action,
    })),
];
/** The whole design, installed as one release, and how a person uses it. */
async function openWorld({ connection, pool, }) {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'job-gaps-rights',
        compiledApplication: (0, role_reads_fixture_js_1.roleReadsRelease)(...STEPS.map((one) => one.draft())),
        port: 0,
    });
    const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
    const press = async (operation, input) => {
        const done = await world.invoke(operation, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const revision = async (type, recordId) => (await world.read(type, recordId)).revision;
    const onRecord = async (type, recordId) => ({
        recordId,
        expectedRevision: await revision(type, recordId),
    });
    const create = async (type, values, links = {}) => (await world.create(type, values, links)).recordId;
    const edit = async (type, recordId, values) => press(`${type}_update`, {
        ...(await onRecord(type, recordId)),
        patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [`${N}field.${type}_${k}`, v])),
    });
    const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
    /** One press with the steps it takes along: reviewed, then confirmed. */
    const move = async (type, recordId, action) => {
        const operationId = `${N}operation.${type}_action_${action}`;
        return app.runtime.entry.run(manager, async (view) => {
            strict_1.default.ok((0, semantic_operation_gateway_js_1.moveDeclaresLinkedStep)(view, operationId), action);
            const { operationGateway, operationMediation } = app.runtime;
            const reviewed = await operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY);
            if (!reviewed.grant)
                throw new Error(`refused at the review: ${JSON.stringify(reviewed)}`);
            const done = await operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_2.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: reviewed.grant,
            }, operationMediation.issueInvocation(view, 'UI'));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        });
    };
    const state = async (type, recordId) => String((await world.read(type, recordId)).values[`${N}derived_state_field.machine.${type}`]).split(`state.${type}_`)[1];
    const urlOf = (type, recordId) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${N}surface.${type}_detail`);
        url.searchParams.set('record', recordId);
        url.searchParams.set(`${N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    return {
        app,
        pool,
        world,
        press,
        revision,
        onRecord,
        create,
        edit,
        move,
        state,
        urlOf,
    };
}
/** One extra or change, with what it is given. */
async function extra(w, type, name, has) {
    const recordId = await w.create(type, {
        name,
        ...(has.price && { currency: 'CAD', price: '120' }),
    });
    if (has.task)
        await w.create(`${type}_lines`, { line_number: '1', task: 'Fit' }, { parent: recordId });
    if (has.photo)
        await (0, published_photo_js_1.publishedPhoto)(w, type, recordId);
    return recordId;
}
const saidBy = (work) => work.then(() => 'succeeded', (error) => error.details?.message ?? error.message);
/** What lacks, on which action, and the words it is refused in. */
const CASES = [
    ['no task', 'ask', { price: true }, /has no line under “.*Tasks.*” yet/u],
    ['no price', 'ask', { task: true }, /“Price” on .+ is empty/u],
    ['no photo', 'in_order', {}, /“Photos” is empty/u],
];
const WHOLE = { task: true, price: true, photo: true };
(0, node_test_1.default)('JOB-GAPS-276: a copied cost stays hidden, and what an action needs is asked by several steps and with an approval', { timeout: 1_200_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('job-gaps-rights', async (database) => {
    const w = await openWorld(database);
    try {
        await t.test('a price made of a cost: page, history and assistant tell it only to who may see costs', async () => {
            await w.edit('item', item_cost_people_js_1.ITEM, { standard_cost_cad: '37.31' });
            const list = await w.create('custom_pattern', {
                name: 'Door',
                batch: '1',
            });
            await w.create('custom_pattern_lines', { line_number: '1', note: 'Hinge', amount: '1' }, { parent: list, item: item_cost_people_js_1.ITEM });
            const sheet = await w.create('custom_sheet', { name: 'Job', ordered: '2' }, { pattern: list });
            const { technician, read } = await (0, shown_prices_world_js_1.technicianOf)(w);
            const as = (actor) => ({
                headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            const { input } = await w.app.runtime.entry.run(as('manager'), (view) => w.app.runtime.operationGateway.previewLineFill(view, (0, line_fill_fixture_js_1.id)('operation', 'sheet_fill_pattern'), sheet));
            const done = await w.press('custom_sheet_fill_pattern', input);
            const [line] = done.capabilityResult
                .lines;
            // Corrected by hand once, so that a history could tell both.
            await w.edit(LINES, line, { [PRICE]: '41.73' });
            await w.edit(LINES, line, { [PRICE]: '37.31' });
            await technician();
            const page = async (actor, type, record) => (0, rate_hires_js_1.words)(await (await fetch(w.urlOf(type, record), as(actor))).text());
            const assistant = async (actor) => JSON.stringify(await new index_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: w.app.runtime,
                personHeaders: { cookie: `northstar-demo-actor=${actor}` },
                companyId: agent_world_js_1.COMPANY,
                businessCalendar: {
                    timeZone: 'America/New_York',
                    businessDayBoundary: '00:00',
                },
                autoApproveReversible: true,
                approve: async () => true,
            }).call('erp_query', {
                queryId: `${N}query.${LINES}_get`,
                arguments: { recordId: line },
            }));
            const all = async (actor) => [
                await page(actor, 'custom_sheet', sheet),
                await page(actor, LINES, line),
                await assistant(actor),
            ];
            const FIGURES = /37\.31|41\.73/u;
            const owner = await all('manager');
            strict_1.default.match(owner[0], FIGURES);
            strict_1.default.match(owner[2], FIGURES);
            strict_1.default.match(owner.join(' '), /41\.73/u, 'the history the test looks at is not there');
            const { values, withheldFieldIds = [] } = await read(LINES, line);
            strict_1.default.equal(values[(0, line_fill_fixture_js_1.field)('sheet_lines_note')], 'Hinge');
            strict_1.default.ok(withheldFieldIds.includes(COPY), 'it is not withheld');
            for (const told of await all('buyer')) {
                strict_1.default.match(told, /Hinge|Job/u);
                strict_1.default.doesNotMatch(told, FIGURES, 'the copy tells the cost');
            }
        });
        await t.test('two steps in one press: the second lacks something, and neither the two nor the round moves', async () => {
            for (const [name, action, has, why] of CASES) {
                const first = await extra(w, 'custom_extras', `Whole ${name}`, WHOLE);
                const second = await extra(w, 'custom_extras', name, has);
                const round = await w.create('custom_rounds', { name }, { first, second });
                const press = () => saidBy(w.move('custom_rounds', round, action === 'ask' ? 'send' : 'check'));
                strict_1.default.match(await press(), why, name);
                for (const [type, one] of [
                    ['custom_extras', first],
                    ['custom_extras', second],
                    ['custom_rounds', round],
                ])
                    strict_1.default.equal(await w.state(type, one), 'new', name);
                if (name === 'no photo') {
                    await (0, published_photo_js_1.publishedPhoto)(w, 'custom_extras', second);
                    strict_1.default.equal(await press(), 'succeeded');
                    strict_1.default.equal(await w.state('custom_extras', second), 'in_order');
                }
            }
        });
        await t.test('an action with an approval: asked, approved or pressed, it is refused in the same words', async () => {
            const run = (actor, body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body);
            const { recordApprovals } = w.app.runtime;
            const operation = (action) => `custom_changes_action_${action}`;
            /** Asked by one, answered by another, pressed by the first. */
            const through = async (recordId, action, meanwhile) => saidBy((async () => {
                const asked = await run('manager', async (view) => recordApprovals.submit(view, `${N}operation.${operation(action)}`, {
                    recordId,
                    expectedRevision: await w.revision('custom_changes', recordId),
                }, agent_world_js_1.COMPANY));
                strict_1.default.equal(await run('buyer', (view) => recordApprovals.decide(view, asked, 'APPROVED', 'Good')), 'decided');
                await meanwhile?.();
                await w.press(operation(action), await w.onRecord('custom_changes', recordId));
            })());
            for (const [name, action, has, why] of CASES) {
                const one = await extra(w, 'custom_changes', name, has);
                strict_1.default.match(await through(one, action), why, name);
                strict_1.default.equal(await w.state('custom_changes', one), 'new', name);
            }
            // Whole when it was approved, and its only task gone at the press: the
            // yes was for the record as it was, so it no longer holds.
            const whole = await extra(w, 'custom_changes', 'Later', WHOLE);
            const [task] = await w.world.list(`${N}query.custom_changes_lines_list`, {
                parentScope: {
                    recordId: whole,
                    relationId: (0, line_fill_fixture_js_1.relation)('changes_lines_parent'),
                },
            });
            strict_1.default.match(await through(whole, 'ask', async () => w.press('custom_changes_lines_archive', await w.onRecord('custom_changes_lines', task.recordId))), /needs an approval of the current version/u);
            strict_1.default.equal(await w.state('custom_changes', whole), 'new');
            const good = await extra(w, 'custom_changes', 'Good', WHOLE);
            strict_1.default.equal(await through(good, 'ask'), 'succeeded');
            strict_1.default.equal(await w.state('custom_changes', good), 'waiting');
        });
    }
    finally {
        await w.app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
