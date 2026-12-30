"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-648 (estimate 200 s)
/**
 * CODE-SCREEN-1 over CODE-READ-1 on PostgreSQL: a pottery draws the rows of a
 * query of its own. The query's mark stands with the picture, a kiln opens its
 * own page, and who may not see what the query rests on gets no row of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const company_query_run_js_1 = require("../../packages/postgres-provider/src/company-query-run.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const drawing_rights_fixture_js_1 = require("../helpers/drawing-rights-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
(0, node_test_1.default)('rows of a company’s own query are drawn with its mark, and each opens the record it stands for', async (t) => {
    const release = await (0, drawing_rights_fixture_js_1.releaseWithDrawnQuery)();
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('drawing-over-query', release);
    const tall = await w.made(drawing_rights_fixture_js_1.KILN, {
        name: 'Tall kiln',
        kind: (0, company_query_fixture_js_1.option)(`${drawing_rights_fixture_js_1.KILN}_kind_gas`),
        last_fired: '2020-01-10',
    });
    await w.made(drawing_rights_fixture_js_1.KILN, { name: 'New kiln', kind: (0, company_query_fixture_js_1.option)(`${drawing_rights_fixture_js_1.KILN}_kind_gas`) });
    await w.made(company_query_fixture_js_1.REQUEST, {
        name: 'Forty bowls',
        kind: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_kind_gas`),
        day: '2020-02-01',
        answer: (0, company_query_fixture_js_1.option)(`${company_query_fixture_js_1.REQUEST}_answer_refused`),
    });
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release,
    });
    try {
        const read = async (path, headers = {}, who = w.ana) => (await fetch(app.baseUrl + path, {
            headers: {
                cookie: `northstar-demo-actor=${who.actor}`,
                ...headers,
            },
        })).text();
        const page = await read(`/?${new URLSearchParams({
            surface: drawing_rights_fixture_js_1.KILNS_DRAWN,
            'northstar.app:parameter.custom_kilns_list_legal_entity_scope': agent_world_js_1.COMPANY,
        }).toString()}`);
        const src = /<iframe class="drawing-frame" src="([^"]+)"/u.exec(page)?.[1];
        strict_1.default.ok(src, page.slice(0, 3_000));
        const frame = await read(src.replaceAll('&amp;', '&'), {
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
        });
        strict_1.default.match(frame, /Tall kiln/u, frame.slice(0, 3_000));
        strict_1.default.doesNotMatch(frame, /New kiln/u);
        // Above the picture and below it, in the platform's own words.
        strict_1.default.equal(frame.split('Worked out by “Cold kilns while we refused a firing”, a program of your company').length, 3, frame.slice(0, 3_000));
        const href = /<a [^>]*href="([^"]+)"/u
            .exec(frame)?.[1]
            ?.replaceAll('&amp;', '&');
        strict_1.default.ok(href?.includes(tall) === true, href ?? 'no link');
        strict_1.default.match(await read(href), /Tall kiln/u);
        // Who owes them is drawn from the open documents, which name customers that
        // every company shares. Ben may read the bills and no customer: he gets no
        // picture, no row and no count, on the list and by the picture's address.
        const owed = `/?${new URLSearchParams({
            surface: drawing_rights_fixture_js_1.OWED_DRAWN,
            'northstar.app:parameter.custom_kilns_list_legal_entity_scope': agent_world_js_1.COMPANY,
        }).toString()}`;
        const hers = await read(owed);
        const picture = /<iframe class="drawing-frame" src="([^"]+)"/u
            .exec(hers)?.[1]
            ?.replaceAll('&amp;', '&');
        strict_1.default.ok(picture, (0, visible_text_js_1.pageText)(hers).slice(-3_000));
        const asFrame = {
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
        };
        const said = /Worked out by “Who owes us”, a program of your company/u;
        const hersDrawn = await read(picture, asFrame);
        strict_1.default.match(hersDrawn, said);
        strict_1.default.match(hersDrawn, /Open in all: 0/u);
        await w.holdsOnly(w.ben, {
            key: 'technician',
            may: (id) => id !== 'northstar.app:permission.party_read',
        });
        const his = await read(owed, {}, w.ben);
        strict_1.default.doesNotMatch(his, /class="drawing-frame"/u);
        strict_1.default.match((0, visible_text_js_1.pageText)(his), /You may not open List of who-owes/u);
        strict_1.default.doesNotMatch(his, /Open in all/u);
        const hisDrawn = await read(picture, asFrame, w.ben);
        strict_1.default.doesNotMatch(hisDrawn, /Open in all|Worked out by/u);
        // More rows than one page of the list holds: the frame reads them all, and
        // the query runs once for it, not once a page.
        for (let at = 0; at < 120; at += 24)
            await Promise.all(Array.from({ length: 24 }, (_, one) => w.made(drawing_rights_fixture_js_1.KILN, {
                name: `Kiln ${String(at + one)}`,
                kind: (0, company_query_fixture_js_1.option)(`${drawing_rights_fixture_js_1.KILN}_kind_gas`),
                last_fired: '2020-01-10',
            })));
        const places = t.mock.method(company_query_run_js_1.COMPANY_QUERY_SLOTS, 'acquire');
        const many = await read(src.replaceAll('&amp;', '&'), {
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
        });
        strict_1.default.equal(many.split('<a ').length - 1, 121, many.slice(0, 2_000));
        strict_1.default.equal(places.mock.callCount(), 1);
    }
    finally {
        await app.close();
        await w.close();
    }
});
