"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-730 (estimate 90 s)
/**
 * The whole ledger as a file, behind a company's own button on a record type no
 * line of the program knows: an allotment club notes its yearly meetings and
 * puts "Books for the auditor" on that page in Customize. The form asks for the
 * company and the days, one yes answers with the file: 105.00, 7.00 in, 112.00.
 * Who lacks the right to the reports of the books has no button, and a press
 * sent by hand gets the same words for every company.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const TYPE = 'custom_club_meetings';
const REPORTS = `${monthly_books_world_js_1.NS}:permission.bookkeeping_report_read`;
const NOT_HERE = 'You cannot take this ledger along. You need the right to the reports of the books in that company. No file was made.';
/** The club's record type and its button, made in Customize. */
function club() {
    const type = {
        kind: 'addRecordType',
        label: 'Club meetings',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    };
    const option = (0, popup_actions_js_1.allPopupOptions)((0, monthly_books_world_js_1.booksAuthored)([type])).find((one) => one.surface === `${monthly_books_world_js_1.NS}:surface.${TYPE}_detail` &&
        one.engine?.kind === 'ledgerFile');
    strict_1.default.ok(option, 'the whole ledger cannot be put on a page');
    const button = (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
        label: 'Books for the auditor',
        yes: 'Save the file',
    });
    return { chain: [type, button], actionId: button.actionId };
}
(0, node_test_1.default)('a club takes its whole ledger along by a button of its own', { timeout: 600_000 }, async (t) => {
    const { chain, actionId } = club();
    await (0, monthly_books_world_js_1.withMonthlyBooks)('ledger-file-button', chain, async (books) => {
        const w = await (0, ledger_file_world_js_1.ledgerFileWorld)(books);
        const [club, other] = [
            await w.company('CLUB', 'Harbour Allotments'),
            await w.company('SHED', 'Tool Shed'),
        ];
        for (const [day, amount, against] of [
            ['2025-02-10', 10500, '3000'],
            ['2025-03-05', 700, '4000'],
        ])
            await w.write(club, day, [
                ['1000', 'D', amount],
                [against, 'C', amount],
            ]);
        const meeting = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke(`${TYPE}_create`, {
            recordId: meeting,
            relations: {},
            legalEntityId: club,
            values: { [`${monthly_books_world_js_1.NS}:field.${TYPE}_name`]: 'Spring meeting' },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const page = `/?${new URLSearchParams({
            surface: `${monthly_books_world_js_1.NS}:surface.${TYPE}_detail`,
            record: meeting,
            [`${monthly_books_world_js_1.NS}:parameter.${TYPE}_get_legal_entity_scope`]: club,
        }).toString()}`;
        const as = (actor) => {
            const headers = { cookie: `northstar-demo-actor=${actor}` };
            const http = (0, engine_press_js_1.engineHttp)(w.app.baseUrl, headers);
            return {
                ...http,
                page: async () => (await fetch(new URL(page, w.app.baseUrl), { headers })).text(),
                asks: (company, from, through) => http.review(page, actionId, { company, from, through }),
                /** The yes, with the answer as the browser gets it. */
                yes: async (html) => {
                    const answer = await fetch(new URL(page, w.app.baseUrl), {
                        method: 'POST',
                        headers: {
                            ...headers,
                            origin: new URL(w.app.baseUrl).origin,
                            'content-type': 'application/x-www-form-urlencoded',
                        },
                        body: new URLSearchParams((0, engine_press_js_1.engineForm)(html, 'review')).toString(),
                    });
                    return {
                        status: answer.status,
                        file: answer.headers.get('content-disposition'),
                        // As bytes: `text()` would drop the mark in front.
                        text: Buffer.from(await answer.arrayBuffer()).toString('utf8'),
                    };
                },
            };
        };
        const manager = as('manager');
        await t.test('the button, the days, one yes and the file', async () => {
            strict_1.default.match(await manager.page(), /Books for the auditor/u);
            const form = await manager.open(page, actionId);
            strict_1.default.equal(form.status, 200, (0, visible_text_js_1.visibleText)(form.html).slice(0, 600));
            strict_1.default.match(form.html, /CLUB/u);
            const review = await manager.asks(club, '2025-03-01', '2025-03-31');
            const words = (0, visible_text_js_1.visibleText)(review.html);
            strict_1.default.match(words, /CLUB/u);
            strict_1.default.match(words, /2025-03-01/u);
            strict_1.default.match(words, /Lines now\s*2/u);
            const saved = await manager.yes(review.html);
            strict_1.default.equal(saved.status, 200, saved.text.slice(0, 600));
            strict_1.default.equal(saved.file, 'attachment; filename="whole-ledger-2025-03-01-to-2025-03-31.csv"');
            const lines = saved.text.split('\r\n');
            strict_1.default.equal(lines[0], '\uFEFFWhole ledger,CLUB');
            strict_1.default.deepEqual(lines.slice(lines.indexOf('') + 2, -1), [
                'CAD,1000,Till,Opening balance,2025-03-01,,,,,,,105.00',
                'CAD,1000,Till,Entry,2025-03-05,2,By hand,,,7.00,0.00,112.00',
                'CAD,1000,Till,Closing balance,2025-03-31,,,,,,,112.00',
                'CAD,3000,Owner,Opening balance,2025-03-01,,,,,,,-105.00',
                'CAD,3000,Owner,Closing balance,2025-03-31,,,,,,,-105.00',
                'CAD,4000,Sales,Opening balance,2025-03-01,,,,,,,0.00',
                'CAD,4000,Sales,Entry,2025-03-05,2,By hand,,,0.00,7.00,-7.00',
                'CAD,4000,Sales,Closing balance,2025-03-31,,,,,,,-7.00',
            ]);
        });
        await t.test('days it cannot hold are refused before the yes', async () => {
            const two = await manager.asks(club, '2024-12-01', '2025-01-31');
            strict_1.default.equal(two.status, 422);
            strict_1.default.match((0, visible_text_js_1.visibleText)(two.html), /are in two financial years/u);
            const back = await manager.asks(club, '2025-03-31', '2025-03-01');
            strict_1.default.equal(back.status, 422);
            strict_1.default.match((0, visible_text_js_1.visibleText)(back.html), /not after the last day/u);
        });
        await t.test('who lacks the right to the reports of the books', async () => {
            const buyer = as('buyer');
            const scope = [w.tenantId, w.environmentId];
            const principal = await w.as('buyer', (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
            const all = (await w.pool.query(`SELECT DISTINCT permission_id AS p, resource_id AS r FROM platform.current_policy_permission_grants
              WHERE revoked_at IS NULL AND tenant_id = $1`, [w.tenantId])).rows;
            /** From now on: every right there is but these, in this company. */
            const holds = async (company, left = []) => {
                await w.pool.query('UPDATE platform.current_policy_memberships SET revoked_at = now() WHERE principal_id = $1 AND revoked_at IS NULL', [principal]);
                const role = (0, node_crypto_1.randomUUID)();
                await w.pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [...scope, role, `club-${role.slice(0, 8)}`]);
                await w.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT $1,$2,$3,g->>'p',g->>'r' FROM jsonb_array_elements($4::jsonb) g`, [
                    ...scope,
                    role,
                    JSON.stringify(all.filter(({ p }) => !left.includes(p))),
                ]);
                await w.pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, principal, role, company]);
            };
            const march = (company) => buyer.asks(company, '2025-03-01', '2025-03-31');
            await holds(club);
            strict_1.default.match(await buyer.page(), /Books for the auditor/u);
            const read = await march(club);
            strict_1.default.match((0, visible_text_js_1.visibleText)(read.html), /Lines now\s*2/u);
            // Another company, and one that is not there, read the same.
            const [theirs, nobody] = [
                await march(other),
                await march((0, node_crypto_1.randomUUID)()),
            ];
            strict_1.default.equal(theirs.status, 404);
            strict_1.default.ok((0, visible_text_js_1.visibleText)(theirs.html).includes(NOT_HERE));
            strict_1.default.equal((0, visible_text_js_1.visibleText)(theirs.html), (0, visible_text_js_1.visibleText)(nobody.html));
            // The right goes while the review stands open: the yes gives no file.
            await holds(club, [REPORTS]);
            const late = await buyer.yes(read.html);
            strict_1.default.equal(late.file, null, 'the ledger went to somebody without the right');
            strict_1.default.ok((0, visible_text_js_1.visibleText)(late.text).includes(NOT_HERE));
            const plain = await buyer.page();
            strict_1.default.match(plain, /Spring meeting/u);
            strict_1.default.doesNotMatch(plain, /Books for the auditor/u, 'the button is shown to somebody without the right');
            const pressed = await march(club);
            strict_1.default.equal(pressed.status, 404);
            strict_1.default.doesNotMatch((0, visible_text_js_1.visibleText)(pressed.html), /Lines now/u);
        });
    });
});
