"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-752 (estimate 60 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: issued papers as rows of a list that Customize
 * makes over a paper a company invented, and "Sent" beside each. It says what
 * the page of the paper says, and to whom only to who may see the customer.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const document_send_js_1 = require("../../packages/canonical-model/src/document-send.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const issued_papers_js_1 = require("../helpers/issued-papers.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('issued papers as rows of any list', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('paper-source', async ({ connection, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, issued_papers_js_1.issuedPapersApplication)(),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'paper-source',
            port: 0,
        });
        const { runtime } = app;
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const invoke = async (local, input) => {
                const result = await world.invoke(local, input);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const companyB = (0, node_crypto_1.randomUUID)();
            await invoke('legal_entity_create', {
                recordId: companyB,
                relations: {},
                values: {
                    [`${NS}field.legal_entity_name`]: 'Second company',
                    [`${NS}field.legal_entity_code`]: 'PAPB',
                    [`${NS}field.legal_entity_is_default`]: false,
                    [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
            });
            const { recordId: account } = await invoke('custom_account_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: { [`${NS}field.custom_account_name`]: 'Harbour Clinic' },
            });
            const revision = (recordId, company) => runtime.entry.run(MANAGER, async (view) => {
                const { records } = await runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}query.custom_fee_note_get`,
                    arguments: {
                        recordId,
                        [`${NS}parameter.custom_fee_note_get_legal_entity_scope`]: company,
                    },
                });
                return records[0].revision;
            });
            const paper = async (name, issue = true, company = agent_world_js_1.COMPANY) => {
                const { recordId } = await invoke('custom_fee_note_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: { [(0, open_item_fixture_js_1.note)('name')]: name, [(0, open_item_fixture_js_1.note)('currency')]: 'CAD' },
                    relations: { [open_item_fixture_js_1.NOTE_ACCOUNT]: account },
                });
                const row = await invoke('custom_fee_note_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                        [(0, open_item_fixture_js_1.line)('item')]: 'Service',
                        [(0, open_item_fixture_js_1.line)('amount')]: '40',
                    },
                    relations: { [open_item_fixture_js_1.NOTE_LINES_PARENT]: recordId },
                });
                if (issue)
                    await invoke(ISSUE, {
                        recordId,
                        expectedRevision: await revision(recordId, company),
                        arguments: {
                            total: '40.00',
                            lineSetDigest: (0, index_js_1.openItemLineSetDigest)([row]),
                        },
                    });
                return recordId;
            };
            const press = async (recordId, operation, args, company = agent_world_js_1.COMPANY) => invoke(operation, {
                recordId,
                expectedRevision: await revision(recordId, company),
                arguments: args,
            });
            const mark = (recordId, way, company = agent_world_js_1.COMPANY) => press(recordId, ISSUE + document_send_js_1.DOCUMENT_SEND_SUFFIX.sent, { sentOn: '2026-06-03', way, sentTo: 'Accounts, Harbour' }, company);
            const read = (label, company = agent_world_js_1.COMPANY) => runtime.entry.run(MANAGER, (view) => (0, source_lists_js_1.readSourceView)(runtime.queryGateway, view, issued_papers_js_1.PAPERS_LIST, label, company));
            const said = ({ rows }, ...columns) => rows
                .map(({ text }) => columns.map((column) => text[column] ?? ''))
                .sort();
            await paper('Still a draft', false);
            await paper('Never sent');
            const sent = await paper('Sent by hand');
            await mark(sent, 'byHand');
            const again = await paper('Sent, taken back');
            await mark(again, 'email');
            const back = await runtime.entry.run(MANAGER, (view) => runtime.documentSends(view, open_item_fixture_js_1.NOTE, [agent_world_js_1.COMPANY], [again]));
            await press(again, ISSUE + document_send_js_1.DOCUMENT_SEND_SUFFIX.notSent, {
                ...(0, document_send_js_1.documentSendNamed)(back.get(again).sends[0]),
                reason: 'Wrong address',
            });
            const gone = await paper('Sent, then voided');
            await mark(gone, 'post');
            await press(gone, 'custom_fee_note_action_void', {});
            const there = await paper('Of the other company', true, companyB);
            await mark(there, 'email', companyB);
            await t.test('what is issued and stands, sent or not', async () => {
                const all = await read('All');
                strict_1.default.deepEqual(said(all, index_js_1.PAPERS.title, index_js_1.PAPERS.state, index_js_1.PAPERS.way, index_js_1.PAPERS.to), [
                    ['Never sent', 'Not sent yet', '', ''],
                    ['Sent by hand', 'Sent', 'By hand', 'Accounts, Harbour'],
                    ['Sent, taken back', 'Not sent yet', '', ''],
                ]);
                const open = await read('Issued, not sent');
                strict_1.default.equal(open.total, 2);
                strict_1.default.deepEqual(said(open, index_js_1.PAPERS.title), [
                    ['Never sent'],
                    ['Sent, taken back'],
                ]);
            });
            await t.test('beside each paper, as its page says it', async () => {
                const { records } = await runtime.entry.run(MANAGER, (view) => runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${NS}query.custom_fee_note_list`,
                    arguments: {
                        [`${NS}parameter.custom_fee_note_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        includeArchived: false,
                        list: {
                            cursor: null,
                            matchMode: 'substring',
                            pageSize: 25,
                            relationLabels: [],
                            schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                            search: '',
                            sort: [],
                            engine: [issued_papers_js_1.NOTE_SENT],
                        },
                    },
                }));
                strict_1.default.deepEqual(records
                    .map(({ values }) => [
                    values[(0, open_item_fixture_js_1.note)('name')],
                    values[issued_papers_js_1.NOTE_SENT] ?? null,
                    values[index_js_1.PAPERS.note] ?? null,
                ])
                    .sort(), [
                    ['Never sent', index_js_1.PAPER_STATES.notSent, null],
                    ['Sent by hand', index_js_1.PAPER_STATES.sent, '2026-06-03, by hand'],
                    ['Sent, taken back', index_js_1.PAPER_STATES.notSent, null],
                    [
                        'Sent, then voided',
                        index_js_1.PAPER_STATES.sent,
                        '2026-06-03, by post; voided after',
                    ],
                    ['Still a draft', null, null],
                ]);
            });
            await t.test('another company reads its own', async () => {
                strict_1.default.deepEqual(said(await read('All', companyB), index_js_1.PAPERS.title), [
                    ['Of the other company'],
                ]);
            });
            await t.test('without one list, each in turn', async () => {
                const { asked } = await (0, one_list_away_js_1.oneListAway)({
                    admin: pool,
                    gateway: runtime.queryGateway,
                    run: (work) => runtime.entry.run(MANAGER, (view) => work(view)),
                    company: agent_world_js_1.COMPANY,
                });
                strict_1.default.deepEqual(asked, [
                    'northstar.papers:source.issued',
                    issued_papers_js_1.NOTE_SENT,
                ]);
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
