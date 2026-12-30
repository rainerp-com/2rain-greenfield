"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-690 (estimate 200 s)
/**
 * BUTTON-ACTS-2: doors 2 to 4 and 6 by clicking, on record types that no line
 * of the program names, each behind a button the company renamed and moved to
 * the front: a job of a repair yard, a sheet cut after a pattern, a fee note.
 * Doors 1, 5 and 7 are clicked in `change-link-button`, `lot-buttons` and
 * `contract-sign-browser`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const as_saved_js_1 = require("../helpers/as-saved.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const clocks_world_js_1 = require("../helpers/clocks-world.js");
const document_email_fixture_js_1 = require("../helpers/document-email-fixture.js");
const document_email_world_js_1 = require("../helpers/document-email-world.js");
const line_fill_fixture_js_1 = require("../helpers/line-fill-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const own_button_clicks_js_1 = require("../helpers/own-button-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const pageOf = (type, recordId) => `/?${new URLSearchParams({
    surface: `${agent_world_js_1.NS}:surface.${type}_detail`,
    record: recordId,
    [`${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
}).toString()}`;
(0, node_test_1.default)('a job: work nobody wrote down gets a clock, and an open job is not merged away', { timeout: 400_000 }, async () => {
    const authored = (0, clocks_fixture_js_1.repairAuthored)();
    (0, as_saved_js_1.placeButtons)([line_host_fixture_js_1.JOB, 'clockInNamed'], [line_host_fixture_js_1.JOB, 'mergeDuplicate'])(authored);
    (0, as_saved_js_1.inOwnWords)([line_host_fixture_js_1.JOB, 'mergeDuplicate', 'These are one job', 'Make them one'], [line_host_fixture_js_1.JOB, 'clockInNamed', 'Something came up', 'Start on it'])(authored);
    const { w } = await (0, clocks_world_js_1.clocksWorld)('own-buttons-clicks', (0, clocks_fixture_js_1.releaseOf)(authored));
    const { runtime } = w.world;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        queryGateway: runtime.queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        timeClock: runtime.timeClock,
        stepButtons: runtime.stepButtons,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const clicks = await (0, own_button_clicks_js_1.clicksAt)(`http://127.0.0.1:${String(server.address().port)}`);
    try {
        const [mine, twin] = [
            await w.record(line_host_fixture_js_1.JOB, 'Winch of the north quay'),
            await w.record(line_host_fixture_js_1.JOB, 'North quay winch'),
        ];
        const there = pageOf(line_host_fixture_js_1.JOB, mine);
        strict_1.default.equal(new URLSearchParams(there.slice(2)).get((0, time_totals_fixture_js_1.GET_SCOPE)(line_host_fixture_js_1.JOB)), agent_world_js_1.COMPANY);
        strict_1.default.deepEqual((await clicks.buttons(there)).slice(0, 2), [
            'These are one job',
            'Something came up',
        ]);
        await w.clock((0, clocks_world_js_1.at)('2031-07-01', '08:00'));
        const work = await clicks.review(there, 'Something came up', {
            text: 'Cut the old cable',
        });
        strict_1.default.match(work, /Whose clock yours/u);
        strict_1.default.match(work, /“Cut the old cable” is written down here/u);
        strict_1.default.match(await clicks.yes('Start on it'), /You are clocked in on “Cut the old cable” now/u);
        const { rows } = await w.admin.query("SELECT count(*)::text AS open FROM platform.time_entry_heads WHERE state='open' AND NOT is_day");
        strict_1.default.equal(rows[0].open, '1');
        // An open job is not finished, so it does not become another one.
        await clicks.choose(pageOf(line_host_fixture_js_1.JOB, twin), 'These are one job', 'other', {
            search: 'Winch of',
            value: mine,
        });
        strict_1.default.match(await clicks.refused(), /cannot be merged yet/u);
    }
    finally {
        await clicks.close();
        await new Promise((resolve) => server.close(() => resolve()));
    }
});
(0, node_test_1.default)('a sheet: its lines come from the pattern it names, and a pattern drawn twice becomes one', { timeout: 300_000 }, async () => {
    const { authored, bindings } = (0, line_fill_fixture_js_1.fillFixture)();
    const design = authored;
    (0, as_saved_js_1.placeButtons)(['custom_sheet', 'fillLines'], ['custom_pattern', 'mergeDuplicate'])(design);
    (0, as_saved_js_1.inOwnWords)(['custom_sheet', 'fillLines', 'Cut it to size', 'Cut'], ['custom_pattern', 'mergeDuplicate', 'Drawn twice', 'Keep one'])(design);
    await (0, postgres_js_1.withEphemeralPostgres)('own-buttons-sheet', async ({ connection }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, bindings),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'own-buttons-sheet',
            port: 0,
        });
        const clicks = await (0, own_button_clicks_js_1.clicksAt)(app.baseUrl);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const custom = (local) => `${agent_world_js_1.NS}:field.custom_${local}`;
            const make = async (type, values, relations = {}) => {
                const made = await world.invoke(`custom_${type}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values,
                    relations,
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                return made.readBack.recordId;
            };
            const pattern = await make('pattern', {
                [custom('pattern_name')]: 'Awning',
                [custom('pattern_batch')]: '4',
            });
            for (const number of ['1', '2'])
                await make('pattern_lines', {
                    [custom('pattern_lines_note')]: `Strip ${number}`,
                    [custom('pattern_lines_amount')]: '2.5',
                    [custom('pattern_lines_line_number')]: number,
                }, { [line_fill_fixture_js_1.fill.sourceLines]: pattern });
            const sheet = await make('sheet', {
                [custom('sheet_name')]: 'Awning for the ferry',
                [custom('sheet_ordered')]: '9',
            }, { [line_fill_fixture_js_1.fill.sourceLink]: pattern });
            const there = pageOf('custom_sheet', sheet);
            strict_1.default.equal((await clicks.buttons(there))[0], 'Cut it to size');
            const read = await clicks.review(there, 'Cut it to size', {});
            // Nine ordered of a pattern for four: 2.5 x 9 / 4.
            for (const strip of ['Strip 1 5.63', 'Strip 2 5.63'])
                strict_1.default.ok(read.includes(strip), read);
            strict_1.default.match(await clicks.yes('Cut'), /2 lines were added/u);
            await clicks.page.goto(there);
            strict_1.default.match(await clicks.text(), /Strip 1/u);
            const twice = await make('pattern', {
                [custom('pattern_name')]: 'Awning, second drawing',
                [custom('pattern_batch')]: '4',
            });
            await clicks.choose(pageOf('custom_pattern', twice), 'Drawn twice', 'other', { search: 'Awning', value: pattern });
            strict_1.default.match(await clicks.reviewed(), /Awning, second drawing/u);
            strict_1.default.match(await clicks.yes('Keep one'), /was merged into/u);
            await clicks.page.goto(pageOf('custom_pattern', pattern));
            strict_1.default.match(await clicks.text(), /Awning/u);
        }
        finally {
            await clicks.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a fee note: mailed once, taken as sent another way, and taken back', { timeout: 400_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-buttons-note', async ({ connection, pool }) => {
        const note = 'custom_fee_note';
        const w = await (0, document_email_world_js_1.openEmailWorld)({
            connection,
            pool,
            slug: 'own-buttons-note',
            application: (0, open_item_fixture_js_1.openItemApplication)({ customize: [...(0, document_email_fixture_js_1.emailTypes)(), (0, document_email_fixture_js_1.noteEmail)()] }, (authored) => {
                (0, as_saved_js_1.placeEvery)('emailPaper')(authored);
                (0, as_saved_js_1.placeButtons)([note, 'markSent'], [note, 'takeBackSent'])(authored);
                (0, as_saved_js_1.inOwnWords)([note, 'emailPaper', 'Mail this paper', 'Off it goes'], [note, 'markSent', 'It went out', 'Yes, it did'], [note, 'takeBackSent', 'It never went', 'Right, it did not'])(authored);
            }),
        });
        const clicks = await (0, own_button_clicks_js_1.clicksAt)(w.app.baseUrl);
        try {
            const harbour = await w.account('Harbour Clinic', 'desk@harbour.test');
            const id = await w.issuedNote(harbour, 'Autumn visit');
            const there = w.path('fee_note', id);
            strict_1.default.deepEqual((await clicks.buttons(there)).slice(0, 2), [
                'Mail this paper',
                'It went out',
            ]);
            const read = await clicks.review(there, 'Mail this paper', {
                subject: 'Your fee note',
            });
            strict_1.default.match(read, /To desk@harbour\.test/u);
            strict_1.default.match(read, /From “Email” of Harbour Clinic/u);
            strict_1.default.match(read, /It sends something out of the company/u);
            strict_1.default.deepEqual(await w.outbox(id), []);
            strict_1.default.match(await clicks.yes('Off it goes'), /desk@harbour\.test/u);
            const [mail, ...more] = await w.outbox(id);
            strict_1.default.deepEqual([mail.to, mail.subject, more.length], ['desk@harbour.test', 'Your fee note', 0]);
            // One on its way is waited for: no button for another.
            strict_1.default.ok(!(await clicks.buttons(there)).includes('Mail this paper'));
            const second = await w.issuedNote(harbour, 'Winter visit');
            const by = w.path('fee_note', second);
            const said = await clicks.review(by, 'It went out', {
                sentOn: '2026-06-03',
                way: 'byHand',
                sentTo: 'Ann <Harbour>',
            });
            strict_1.default.match(said, /2026-06-03, by hand, to Ann <Harbour>/u);
            strict_1.default.match(said, /The app sends nothing itself/u);
            strict_1.default.match(await clicks.yes('Yes, it did'), /It was recorded as sent/u);
            strict_1.default.match(await clicks.review(by, 'It never went', { reason: 'Still here' }), /Sent by hand on 2026-06-03 to Ann <Harbour>/u);
            await clicks.yes('Right, it did not');
            strict_1.default.deepEqual((await clicks.buttons(by)).slice(0, 2), [
                'Mail this paper',
                'It went out',
            ]);
            // A narrow screen: every button is there to press, none is cut off.
            await clicks.page.setViewportSize({ width: 360, height: 740 });
            strict_1.default.equal((await clicks.buttons(by)).length >= 2, true);
            for (const button of await clicks.page
                .locator('form:has(input[name="stepButton"]) button')
                .all()) {
                const box = (await button.boundingBox());
                strict_1.default.ok(box.x >= 0 && box.x + box.width <= 360, 'cut off');
            }
            strict_1.default.ok(await clicks.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways');
        }
        finally {
            await clicks.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
