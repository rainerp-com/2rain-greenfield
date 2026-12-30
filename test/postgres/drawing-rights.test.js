"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-652 (estimate 200 s)
/**
 * CODE-SCREEN-1 on PostgreSQL, through the served pages: a drawing gets the
 * rows its reader may read, and what is kept from them is said and never
 * guessed at. Ana sees everything; Ben is a technician, kept from the purchase
 * price of machines and to his own jobs. Test words only: the platform's code
 * knows neither machines nor jobs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const drawing_rights_fixture_js_1 = require("../helpers/drawing-rights-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
(0, node_test_1.default)('a drawing gets what its reader may read: hidden values, own records, companies, too many rows', async () => {
    const release = await (0, drawing_rights_fixture_js_1.releaseWithDrawings)();
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('drawing-rights', release);
    const machine = (name, company = agent_world_js_1.COMPANY) => w.made(drawing_rights_fixture_js_1.MACHINE, { name, purchase_price: '731.25', sell_price: '900' }, {}, w.ana, company);
    await machine('Loader');
    await machine('Crane');
    await machine('Machine of B', w.companyB);
    const alpha = await w.made(drawing_rights_fixture_js_1.JOB, { name: 'Alpha', value: '200' }, { technician: w.ben.worker });
    const bravo = await w.made(drawing_rights_fixture_js_1.JOB, { name: 'Bravo', value: '3000' }, { technician: w.ana.worker });
    await w.made(drawing_rights_fixture_js_1.VISIT, { name: 'First' }, { job: alpha });
    await w.made(drawing_rights_fixture_js_1.VISIT, { name: 'Second' }, { job: bravo });
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: release,
    });
    // The start gave the demo roles their own names again.
    await w.roleKey(w.ben, 'technician');
    try {
        const read = async (who, type, more, company = agent_world_js_1.COMPANY, headers = {}) => {
            const answer = await fetch(`${app.baseUrl}/?${new URLSearchParams({
                surface: `${agent_world_js_1.NS}:surface.${type}_list`,
                [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: company,
                ...more,
            }).toString()}`, {
                headers: { cookie: `northstar-demo-actor=${who.actor}`, ...headers },
            });
            return answer.text();
        };
        /** The page, and what its frame draws: the names on the links. */
        const drawn = async (who, type, view, company = agent_world_js_1.COMPANY, more = {}) => {
            const viewId = `${agent_world_js_1.NS}:list_view.custom_${type}_list_${view}`;
            const page = await read(who, type, { view: viewId, ...more }, company);
            const src = /<iframe class="drawing-frame" src="([^"]+)"/u.exec(page)?.[1];
            if (!src)
                return { page, frame: null, names: null };
            const frame = await (await fetch(app.baseUrl + src.replaceAll('&amp;', '&'), {
                headers: {
                    cookie: `northstar-demo-actor=${who.actor}`,
                    'sec-fetch-dest': 'iframe',
                    'sec-fetch-site': 'same-origin',
                },
            })).text();
            return {
                page,
                frame,
                names: [...frame.matchAll(/target="_top" title="([^"]+)"/gu)]
                    .map((one) => one[1])
                    .sort(),
            };
        };
        // The look for the drawings itself fails: the list stands, as a table.
        const moved = (from, to) => w.admin.query(`ALTER TABLE platform.${from} RENAME TO ${to}`);
        await moved('customization_patches', 'away_for_now');
        try {
            const { page, frame } = await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'yard');
            strict_1.default.equal(frame, null);
            strict_1.default.match(page, /data-record-id=/u);
            strict_1.default.match(page, /Loader/u);
        }
        finally {
            await moved('away_for_now', 'customization_patches');
        }
        // Ana: two machines with their price; nothing of the other company's.
        const hers = await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'yard');
        strict_1.default.deepEqual(hers.names, ['Crane', 'Loader'], hers.frame ?? hers.page);
        strict_1.default.match(hers.frame, /Purchase price: 731\.25/u);
        strict_1.default.doesNotMatch(hers.page + hers.frame, /Machine of B/u);
        // Ben: the same two, and the price is "not shown", in no way empty.
        const his = await drawn(w.ben, drawing_rights_fixture_js_1.MACHINE, 'yard');
        strict_1.default.deepEqual(his.names, ['Crane', 'Loader'], his.frame ?? his.page);
        strict_1.default.match(his.frame, /Purchase price: not shown/u);
        strict_1.default.doesNotMatch(his.page + his.frame, /731\.25/u);
        // The drawing that cannot do without the price: Ben has the table.
        strict_1.default.deepEqual((await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'prices')).names, [
            'Crane',
            'Loader',
        ]);
        const table = await drawn(w.ben, drawing_rights_fixture_js_1.MACHINE, 'prices');
        strict_1.default.equal(table.frame, null);
        strict_1.default.match(table.page, /rests on something that is not shown to you/u);
        strict_1.default.match(table.page, /data-record-id=/u);
        strict_1.default.doesNotMatch(table.page, /731\.25/u);
        // A fare whose currency Ben may not see: no amount for him; Ana, who sees
        // it, has both, though a role of the company does not.
        await w.made(drawing_rights_fixture_js_1.FARE, { name: 'Ferry', paid_in: 'EUR', fee: '741.25' });
        const fee = (await drawn(w.ana, drawing_rights_fixture_js_1.FARE, 'till')).frame;
        strict_1.default.match(fee, /Fee: [^<]*741\.25/u, fee.slice(0, 3_000));
        strict_1.default.match(fee, /Paid in: EUR/u);
        const noFee = await drawn(w.ben, drawing_rights_fixture_js_1.FARE, 'till');
        strict_1.default.deepEqual(noFee.names, ['Ferry'], noFee.frame ?? noFee.page);
        strict_1.default.match(noFee.frame, /Fee: not shown/u);
        strict_1.default.doesNotMatch(noFee.frame, /741\.25|EUR/u);
        // Jobs: Ben's own alone, and the platform's line says so. Ana's says not.
        const own = await drawn(w.ben, drawing_rights_fixture_js_1.JOB, 'board');
        strict_1.default.deepEqual(own.names, ['Alpha'], own.frame ?? own.page);
        for (const text of [own.page, own.frame]) {
            strict_1.default.match(text, /Only your own records\./u);
            strict_1.default.doesNotMatch(text, /Bravo/u);
        }
        const all = await drawn(w.ana, drawing_rights_fixture_js_1.JOB, 'board');
        strict_1.default.deepEqual(all.names, ['Alpha', 'Bravo']);
        strict_1.default.doesNotMatch(all.page + all.frame, /Only your own records/u);
        // Visits link to jobs. The job that is not Ben's is "not shown" to the
        // program, in no way a job of that name.
        const visits = await drawn(w.ben, drawing_rights_fixture_js_1.VISIT, 'round');
        strict_1.default.deepEqual(visits.names, ['First', 'Second'], visits.frame ?? '');
        strict_1.default.match(visits.frame, /Job: Alpha/u);
        strict_1.default.match(visits.frame, /Job: not shown/u);
        strict_1.default.doesNotMatch(visits.frame, /not visible to you|Bravo/u);
        strict_1.default.match((await drawn(w.ana, drawing_rights_fixture_js_1.VISIT, 'round')).frame, /Job: Bravo/u);
        // His first page: two drawings, the table where he may not see what the
        // drawing needs, and the way to the third.
        const first = await (await fetch(app.baseUrl, {
            headers: { cookie: `northstar-demo-actor=${w.ben.actor}` },
        })).text();
        strict_1.default.equal(first.split('<iframe class="drawing-frame"').length, 3);
        strict_1.default.equal(first.split('>Open the drawing</a>').length, 2);
        strict_1.default.match(first, /Loader/u);
        strict_1.default.doesNotMatch(first, /731\.25|Bravo/u);
        // Company B has a machine of its own, and nothing says there are others.
        strict_1.default.deepEqual((await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'yard', w.companyB)).names, [
            'Machine of B',
        ]);
        // More than one drawing shows: said in words, before any program runs.
        for (let at = 0; at < 499; at += 25)
            await Promise.all(Array.from({ length: Math.min(25, 499 - at) }, (_, one) => machine(`Unit ${String(at + one)}`)));
        const many = await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'yard');
        strict_1.default.deepEqual(many.names, []);
        strict_1.default.match(many.frame, /holds more than 500 records/u);
        // Narrowed by a search it is drawn again, over more than one page of it.
        const narrowed = await drawn(w.ana, drawing_rights_fixture_js_1.MACHINE, 'yard', agent_world_js_1.COMPANY, {
            q: 'Unit',
        });
        strict_1.default.equal(narrowed.names.length, 499, narrowed.frame.slice(0, 900));
    }
    finally {
        await app.close();
        await w.close();
    }
});
