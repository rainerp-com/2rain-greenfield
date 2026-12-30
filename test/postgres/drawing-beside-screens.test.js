"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-691 (estimate 150 s)
/**
 * BATCH-284 joined with the screens: a company draws a view of its moorings its
 * own way, and beside it has a board, a timeline, a form that waits for an
 * answer and buttons on its rows. The drawing shows data and links and changes
 * nothing, whatever the address asks; the table beside it keeps every tool; and
 * no board, timeline, form or record page draws or runs a company's program.
 * The type is one the code never names. All names invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const board_revision_js_1 = require("../../packages/customization/src/board-revision.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const presentation_revision_js_1 = require("../../packages/customization/src/presentation-revision.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const drawing_start_js_1 = require("../helpers/drawing-start.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const TYPE = 'custom_mooring';
const of = (kind, local) => `${change_history_fixture_js_1.NS}:${kind}.${TYPE}_${local}`;
const MOORING = `${change_history_fixture_js_1.NS}:entity.${TYPE}`;
const LIST = of('surface', 'list');
const DESIGN = [
    {
        kind: 'addRecordType',
        label: 'Berth',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Mooring',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Kind', type: 'choice', options: ['Sail', 'Motor'] },
            { label: 'Mast', type: 'text' },
            { label: 'From', type: 'date' },
            { label: 'Until', type: 'date' },
        ],
    },
    {
        kind: 'addLink',
        entity: MOORING,
        label: 'Berth',
        target: `${change_history_fixture_js_1.NS}:entity.custom_berth`,
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: MOORING,
        initial: 'Asked',
        states: [{ label: 'Asked' }, { label: 'Moored' }],
        transitions: [{ from: 'Asked', to: 'Moored', label: 'Moor' }],
    },
];
async function harbour() {
    const design = (0, change_history_fixture_js_1.authoredWith)(DESIGN);
    const timeline = (0, index_js_2.draftTimelineViewFromInput)(design, {
        kind: 'addTimelineViewRevision',
        label: 'Berth plan',
        entity: MOORING,
        relationId: of('relation', 'berth'),
        startFieldId: of('field', 'from'),
        endFieldId: of('field', 'until'),
    });
    const offer = (0, board_revision_js_1.boardTargets)(design).find((one) => one.frame.entityId === MOORING);
    const board = (0, board_revision_js_1.draftBoardRevision)(offer, 'Quay', (0, board_revision_js_1.defaultBoardChoices)(offer));
    const form = (0, fill_form_fixture_js_1.layoutOf)(design, of('surface', 'form'), 'create');
    const sail = form
        .answers.find((one) => one.field === of('field', 'kind'))
        .values.find(({ label }) => label === 'Sail').value;
    const waits = (0, index_js_2.layoutCommand)(form, {
        action: 'showWhen',
        member: of('field', 'mast'),
        when: (0, index_js_1.showWhenCondition)(of('field', 'kind'), [sail], false),
    });
    const pages = (0, presentation_revision_js_1.presentationTargets)(design);
    const page = pages.find((one) => one.surfaceId === of('surface', 'detail')).page;
    const look = (0, presentation_revision_js_1.presentationMember)(pages, {
        kind: 'addPresentationRevision',
        surface: of('surface', 'detail'),
        buttons: [
            {
                button: page.buttons.find(({ label }) => label === 'Edit').id,
                at: 'rows',
            },
        ],
    });
    const before = [...DESIGN, timeline, board, waits, look];
    const applied = (0, change_history_fixture_js_1.applyChain)(before);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const drawing = await (0, drawing_start_js_1.startedDrawing)(applied.authored, LIST, null);
    return {
        release: (0, change_history_fixture_js_1.historyRelease)([...before, drawing]),
        timeline: timeline.surfaceId,
        board: board.surfaceId,
    };
}
(0, node_test_1.default)('a company’s drawing changes nothing beside a board, a timeline, a waiting form and row buttons, and none of them draws', { timeout: 600_000 }, async (t) => {
    const at = await harbour();
    await (0, change_history_world_js_1.withHistoryWorld)(async ({ f, add }) => {
        const berth = await f.invoke('custom_berth_create', {
            recordId: crypto.randomUUID(),
            values: { [`${change_history_fixture_js_1.NS}:field.custom_berth_name`]: 'North pier 7' },
            relations: {},
        }, crypto.randomUUID(), 'manager');
        strict_1.default.equal(berth.outcome, 'succeeded', JSON.stringify(berth));
        const boat = await add(TYPE, { name: 'Sloop', from: '2031-05-05', until: '2031-05-07' }, { berth: berth.readBack.recordId }, 'manager');
        await add(TYPE, { name: 'Ketch' }, {}, 'manager');
        const scope = of('parameter', 'list_legal_entity_scope');
        const get = async (address, headers = {}) => {
            const answer = await fetch(new URL(address, f.app.baseUrl), {
                headers: { cookie: 'northstar-demo-actor=manager', ...headers },
            });
            // The page's own script names the marks it looks for; it is no tool.
            const page = await answer.text();
            const html = (0, visible_text_js_1.scriptElements)(page).reduce((rest, { body }) => (body ? rest.replace(body, () => '') : rest), page);
            return { status: answer.status, html };
        };
        const address = (asked) => `/?${new URLSearchParams({ [scope]: f.scope, ...asked }).toString()}`;
        const OURS = {
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
        };
        /** What the row tools of a list are made of. */
        const TOOLS = /data-list-typing|data-list-display|class="row-typing"|class="cell-edit"|data-row-buttons/u;
        await t.test('the drawn view has no tool of the rows', async () => {
            for (const asked of [
                {},
                { typing: 'on' },
                { typing: boat.recordId, cell: of('field', 'name') },
            ]) {
                const { status, html } = await get(address({ surface: LIST, ...asked }));
                strict_1.default.equal(status, 200);
                strict_1.default.match(html, /<iframe class="drawing-frame"/u);
                strict_1.default.doesNotMatch(html, TOOLS, JSON.stringify(asked));
                strict_1.default.doesNotMatch(html, /name="expectedRevision"/u);
            }
        });
        await t.test('the frame holds data and links alone', async () => {
            const page = await get(address({ surface: LIST, typing: 'on' }));
            const src = /<iframe class="drawing-frame" src="([^"]+)"/u
                .exec(page.html)[1]
                .replaceAll('&amp;', '&');
            const { html } = await get(src, OURS);
            strict_1.default.match(html, /id="drawing"/u);
            strict_1.default.doesNotMatch(html, /<(?:form|button|input|select|textarea|script)\b/u);
            const links = [
                ...html.matchAll(/<a\b[^>]* href="([^"]+)"[^>]* title="([^"]+)"/gu),
            ];
            strict_1.default.deepEqual(links.map((one) => one[2]).sort(), ['Ketch', 'Sloop']);
            const sloop = await get(links.find((one) => one[2] === 'Sloop')[1].replaceAll('&amp;', '&'));
            strict_1.default.match(sloop.html, /Sloop/u);
            strict_1.default.doesNotMatch(sloop.html, /<iframe class="drawing-frame"/u);
        });
        await t.test('the table beside it keeps every tool', async () => {
            const { html } = await get(address({ surface: LIST, drawing: 'table' }));
            strict_1.default.match(html, /data-list-display/u);
            strict_1.default.match(html, /data-row-buttons/u);
            // “Edit rows” stays in the table instead of going back to the drawing.
            const typing = /data-list-typing="off" href="([^"]+)"/u
                .exec(html)[1]
                .replaceAll('&amp;', '&');
            const open = await get(typing);
            strict_1.default.doesNotMatch(open.html, /<iframe/u);
            strict_1.default.match(open.html, /class="cell-edit"/u);
        });
        await t.test('no other screen draws, whatever is asked', async () => {
            const getScope = scope.replace('_list_', '_get_');
            const screens = {
                board: { surface: at.board },
                timeline: { surface: at.timeline, date: '2031-05-05' },
                form: { surface: of('surface', 'form'), [getScope]: f.scope },
                record: {
                    surface: of('surface', 'detail'),
                    record: boat.recordId,
                    [getScope]: f.scope,
                },
            };
            for (const [name, screen] of Object.entries(screens))
                for (const drawing of [undefined, 'frame', 'wall']) {
                    const { html } = await get(address({ ...screen, ...(drawing && { drawing }) }), drawing === 'frame' ? OURS : {});
                    strict_1.default.doesNotMatch(html, /id="drawing"|class="drawing-/u, `${name}, ${String(drawing)}`);
                    if (!drawing && name !== 'form')
                        strict_1.default.match(html, /Sloop/u, `${name} shows the mooring`);
                    if (!drawing && name === 'form')
                        strict_1.default.match(html, /data-show-when/u, 'the form waits');
                }
        });
    }, at.release);
});
