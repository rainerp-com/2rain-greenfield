"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CODE-READ-1: a query in a design of made-up types: saved, read by its
 * approver, taken off, and beside roles that do not see everything. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_query_js_1 = require("../../packages/canonical-model/src/company-query.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const logic_block_review_js_1 = require("../../packages/customization/src/logic-block-review.js");
const relation_labels_js_1 = require("../../packages/customization/src/relation-labels.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const company_query_engine_js_1 = require("../helpers/company-query-engine.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
(0, node_test_1.default)('two queries of two trades stand in a design, and both plans hold', () => {
    const { authored, said } = (0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)());
    strict_1.default.equal(said, null);
    // As it is drafted, and as a release stores it.
    const stored = (0, company_query_fixture_js_1.tradesRelease)(...(0, company_query_fixture_js_1.QUERIES)());
    const release = (0, index_js_1.parseNormalizedApplicationPackageJson)(Buffer.from(stored.applications.at(-1).normalizedDefinitionBytesBase64, 'base64'));
    for (const definition of [authored, release]) {
        const queries = (0, index_js_1.companyQueries)(definition);
        strict_1.default.deepEqual(queries.ids.map((id) => [id, typeof queries.of(id)]), [
            ['cold-kilns', 'object'],
            ['dear-skiffs', 'object'],
            ['my-dear-skiffs', 'object'],
        ], queries.ids.map((id) => String(queries.of(id))).join(' | '));
    }
});
(0, node_test_1.default)('a query does not stop a role from being kept to less, nor the other way round', () => {
    for (const reads of [company_query_fixture_js_1.hideWorth, company_query_fixture_js_1.ownSkiffs]) {
        strict_1.default.equal((0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)(), reads).said, null);
        strict_1.default.equal((0, company_query_fixture_js_1.trades)(reads, ...(0, company_query_fixture_js_1.QUERIES)()).said, null);
    }
});
(0, node_test_1.default)('the approver reads every list, field, question and limit by its name', () => {
    const { authored } = (0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)());
    const names = (0, company_query_js_1.companyQueryLabels)(authored, (0, relation_labels_js_1.relationLabels)(authored));
    const words = (block) => (0, logic_block_review_js_1.companyQuerySummary)(block, names).join('\n');
    const kilns = words((0, company_query_fixture_js_1.coldKilns)());
    for (const part of [
        'the records of Kilns (northstar.app:query.custom_kilns_list)',
        'Last fired (northstar.app:field.custom_kilns_last_fired)',
        'only where Answer (northstar.app:field.custom_firing_requests_answer) is Refused',
        'at most 500 rows, more is refused',
        'Today (today) is the company’s own day; nobody is asked.',
        'asks for Cold for more than (days) (longerThan); it starts as 20.',
        'Who may not see one of these lists, fields or links gets no answer',
        'It changes nothing',
        '  | return { cold: cold.sort((a, b) => b.days - a.days) };',
    ])
        strict_1.default.ok(kilns.includes(part), `${part}\n${kilns}`);
    strict_1.default.doesNotMatch(kilns, /cannot read other records/u);
    strict_1.default.match(words((0, company_query_fixture_js_1.dearSkiffs)()), /Keeper \(northstar\.app:relation\.custom_skiffs_keeper\), what it is called/u);
    strict_1.default.match(words((0, company_query_fixture_js_1.dearSkiffs)(true)), /for a person who sees only their own records, worked out from those alone/u);
});
(0, node_test_1.default)('a query is taken off, and the last one leaves nothing behind', () => {
    const off = (logicBlockId) => ({
        kind: 'removeCompanyRule',
        logicBlockId,
    });
    const saved = { kind: 'saveLogicBlock', block: (0, company_query_fixture_js_1.coldKilns)() };
    const { authored, said } = (0, company_query_fixture_js_1.trades)(saved, off('cold-kilns'));
    strict_1.default.equal(said, null);
    strict_1.default.ok(!('logicBlocks' in authored));
    strict_1.default.match(String((0, company_query_fixture_js_1.trades)(off('cold-kilns')).said), /no company rule, query or drawing cold-kilns/u);
});
(0, node_test_1.default)('a query never turns into a calculation that somebody saves by', () => {
    const { looksUp, ...rest } = (0, company_query_fixture_js_1.coldKilns)();
    void looksUp;
    const plain = {
        ...rest,
        inputs: rest.inputs.slice(0, 2),
        body: 'return { cold: [] };',
        examples: [
            {
                label: 'Nothing',
                input: { today: '2026-06-30', longerThan: 20 },
                output: { cold: [] },
            },
        ],
    };
    strict_1.default.match(String((0, company_query_fixture_js_1.trades)({ kind: 'saveLogicBlock', block: (0, company_query_fixture_js_1.coldKilns)() }, { kind: 'saveLogicBlock', block: plain }).said), /is a query already/u);
});
(0, node_test_1.default)('the form, the assistant and the stored member are one and the same query', async () => {
    const { compiled, ...block } = (0, company_query_fixture_js_1.dearSkiffs)(true);
    void compiled;
    const member = { kind: 'saveLogicBlock', block };
    strict_1.default.deepEqual((0, index_js_2.logicBlockFromForm)((0, index_js_2.logicBlockForm)(block)), member);
    const { authored } = (0, company_query_fixture_js_1.trades)();
    const targets = (0, index_js_2.customizationTargets)(authored);
    const drafted = await (0, index_js_2.draftPatchFromRequest)((0, drafting_kind_choice_js_1.scriptedDrafter)([
        () => ({
            toolCalls: [{ name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: member }],
        }),
    ]), 'Which skiffs cost more to repair than they are worth?', targets);
    strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted).slice(0, 500));
    strict_1.default.deepEqual(drafted.patch, member);
});
(0, node_test_1.default)('the assistant is told lists, fields, choices and links by name, and no value of a record', () => {
    const offers = (0, index_js_1.companyQueryOffers)((0, company_query_fixture_js_1.trades)().authored, (0, relation_labels_js_1.relationLabels)((0, company_query_fixture_js_1.trades)().authored));
    const kilns = offers.find(({ label }) => label === 'Kilns');
    strict_1.default.deepEqual(kilns.fields.map(({ label, fills, choices }) => [
        label,
        fills,
        choices?.map((one) => one.label),
    ]), [
        ['Name', 'text', undefined],
        ['Kind', 'text', ['Gas', 'Wood']],
        ['Last fired', 'date', undefined],
        // What an engine declares of a kiln stands among its fields.
        ['Heat now', 'integer', undefined],
    ]);
    const skiffs = offers.find(({ label }) => label === 'Skiffs');
    strict_1.default.deepEqual(skiffs.links.map(({ label, to }) => [label, to]), [['Keeper', 'northstar.app:entity.party']]);
});
(0, node_test_1.default)('a company rule is written by neither the form nor the assistant', () => {
    const block = {
        ...(0, company_query_fixture_js_1.coldKilns)(),
        uses: [
            {
                entityId: 'northstar.app:entity.custom_kilns',
                inputs: [],
                sets: [],
                guards: [],
                proposes: {},
            },
        ],
    };
    strict_1.default.equal(index_js_1.AuthoredLogicBlockSchema.safeParse(block).success, false);
});
(0, node_test_1.default)('a query reads an engine’s rows and figures as declared, and never another query', () => {
    const save = (block) => ({
        kind: 'saveLogicBlock',
        block,
    });
    const { authored } = (0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)(), save((0, company_query_engine_js_1.woodByKiln)(true)));
    const queries = (0, index_js_1.companyQueries)(authored);
    const plan = queries.of('wood-and-cost');
    strict_1.default.ok(typeof plan === 'object', String(plan));
    // What it rests on holds what the engine's rows, column and figure rest on.
    strict_1.default.deepEqual(plan.rests.queryIds, [
        'northstar.app:query.custom_kilns_list',
    ]);
    strict_1.default.ok(plan.rests.fieldIds.includes('northstar.app:field.custom_skiffs_worth'));
    // What a column hands on beside itself counts as named: its unit, its name.
    for (const kept of ['unit', 'title']) {
        const more = (0, index_js_1.companyQueries)((0, company_query_fixture_js_1.trades)(save((0, company_query_engine_js_1.woodByKiln)(false, kept))).authored).of(`wood-${kept}-kept`);
        strict_1.default.ok(typeof more === 'object', String(more));
        strict_1.default.ok(more.rests.fieldIds.includes('northstar.app:field.custom_skiffs_worth'), `what a column hands on, its ${kept}, rests on nothing`);
    }
    const change = (at, column) => {
        const block = structuredClone((0, company_query_engine_js_1.woodByKiln)());
        block.looksUp.reads[0].columns[at] = column;
        return (0, index_js_1.companyQueryProblem)(authored, block);
    };
    strict_1.default.match(String(change(2, { key: 'unit', of: 'acme.pottery:column.unit' })), /whose unit can differ from row to row; read it beside it/u);
    strict_1.default.match(String(change(1, { key: 'wood', of: 'acme.pottery:column.gone' })), /does not have/u);
    const read = (0, logic_block_review_js_1.companyQuerySummary)((0, company_query_engine_js_1.woodByKiln)(), (0, company_query_js_1.companyQueryLabels)(authored, (0, relation_labels_js_1.relationLabels)(authored))).join('\n');
    strict_1.default.match(read, /the rows of Firings \(acme\.pottery:source\.firings\): Kiln .*; Wood .*; Wood [^;]*, its unit/u);
    // The catalogue holds the queries and the engine's rows, each once.
    const catalogue = (0, index_js_1.engineCatalogue)(authored);
    const { sources, problems } = catalogue;
    // What is offered to read: the engine's rows, never another query, and no
    // value of a kind a program has no input for.
    const firings = sources.get('acme.pottery:source.firings');
    const offered = (0, index_js_1.companyQuerySourceOffers)({
        ...catalogue,
        sources: new Map([
            ...sources,
            [
                firings.sourceId,
                {
                    ...firings,
                    columns: firings.columns.map((column, at) => at === 2
                        ? { ...column, value: { kind: 'picture' } }
                        : column),
                },
            ],
        ]),
    });
    strict_1.default.deepEqual(offered
        .filter(({ source }) => !source.startsWith('northstar.'))
        .map(({ source, columns }) => [source, columns.length]), [['acme.pottery:source.firings', firings.columns.length - 1]]);
    strict_1.default.deepEqual(problems, []);
    strict_1.default.deepEqual([...sources.keys()].filter((id) => /^(?:company|acme)/u.test(id)), [
        'acme.pottery:source.firings',
        'company.query:source.cold-kilns',
        'company.query:source.dear-skiffs',
        'company.query:source.my-dear-skiffs',
        'company.query:source.wood-and-cost',
    ]);
});
(0, node_test_1.default)('an upgrade that takes away a field a query reads goes through; the query goes idle, and Customize says so', async () => {
    const path = 'apps/web/release/app.authored.json';
    const target = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    const ITEMS = 'northstar.app:query.item_list';
    const GONE = 'northstar.app:field.item_glaze';
    // What the company had: our items with one field more.
    const source = structuredClone(target);
    source.fields.push({
        ...source.fields.find(({ fieldId }) => fieldId === 'northstar.app:field.item_sku'),
        fieldId: GONE,
        label: 'Glaze',
    });
    const items = source.queries.find(({ queryId }) => queryId === ITEMS);
    const selections = items.selections;
    selections.push({
        ...selections[0],
        field: { ...selections[0].field, targetId: GONE },
    });
    const block = JSON.parse(JSON.stringify((0, company_query_fixture_js_1.ownWorth)())
        .replaceAll('northstar.app:query.custom_skiffs_list', ITEMS)
        .replaceAll('northstar.app:field.custom_skiffs_worth', GONE)
        .replaceAll('northstar.app:entity.custom_skiffs', 'northstar.app:entity.item'));
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const done = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(path, 'northstar.app:package.application'),
        base: target,
        chain: [index_js_2.CustomizationPatchSchema.parse({ kind: 'saveLogicBlock', block })],
        origins: [{ patchId: '1', differentBase: true, parent: source }],
        tip: (0, index_js_2.serializeRelease)(tip),
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.equal(done.status, 'compiled', JSON.stringify(done).slice(0, 600));
    const { authored } = (0, index_js_2.applyCustomizationPatches)(target, [
        { kind: 'saveLogicBlock', block },
    ]);
    strict_1.default.equal(typeof (0, index_js_1.companyQueries)(authored).of('my-worth'), 'string');
    const targets = (0, index_js_2.customizationTargets)(authored);
    strict_1.default.deepEqual(targets.idlePrograms, ['my-worth']);
    strict_1.default.equal((0, index_js_2.customizationTargets)((0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)()).authored).idlePrograms, undefined);
});
(0, node_test_1.default)('a query whose example fails stops no release; a calculation still does', async () => {
    const wrong = (block) => ({
        logicBlocks: [
            {
                ...block,
                examples: [{ ...block.examples[0], output: { all: [], charge: 1 } }],
            },
        ],
    });
    strict_1.default.deepEqual(await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)(wrong((0, company_query_fixture_js_1.ownWorth)())), []);
    const { looksUp, ...calculation } = (0, company_query_fixture_js_1.ownWorth)();
    strict_1.default.ok(looksUp);
    strict_1.default.equal((await (0, logic_block_runtime_js_1.releaseLogicBlockIssues)(wrong(calculation))).length, 1);
});
