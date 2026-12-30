"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-703 (estimate 320 s)
/**
 * FIND-AND-NOTICE-1: one search over everything, made in Customize with one
 * press, on record types nobody named. What a person may not read is not found,
 * not counted and not told apart from what is not there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const find_source_js_1 = require("../../packages/canonical-model/src/find-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const LIST = `${agent_world_js_1.NS}:surface.custom_find_anything_list`;
const SCOPE = `${agent_world_js_1.NS}:parameter.`;
const CRATE = 'custom_crates';
const SERIAL = (0, role_reads_fixture_js_1.field)(`${CRATE}_serial`);
/** A type of the company: its list hides the name, so the serial takes its
 * place, and the serial is kept from the technician. */
const crates = [
    {
        kind: 'addRecordType',
        label: 'Crates',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Serial', type: 'text' },
            { label: 'Contents', type: 'text' },
        ],
    },
    {
        kind: 'arrangeLayout',
        surface: `${agent_world_js_1.NS}:surface.${CRATE}_list`,
        order: [SERIAL, (0, role_reads_fixture_js_1.field)(`${CRATE}_contents`)],
        hide: [(0, role_reads_fixture_js_1.field)(`${CRATE}_name`)],
    },
    (0, role_reads_fixture_js_1.hide)(CRATE, SERIAL),
    {
        kind: 'declareRecordCodes',
        entity: `${agent_world_js_1.NS}:entity.${CRATE}`,
        codes: 'add',
    },
];
(0, node_test_1.default)('one search over everything', { timeout: 900_000 }, async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.keyedRoleReadsRelease)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)), role_reads_fixture_js_1.ownJobs, ...crates, (0, source_lists_js_1.readyList)(find_source_js_1.FIND_SOURCE));
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('find-anything', compiledApplication);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
    const get = async (path, actor) => {
        const response = await fetch(`${app.baseUrl}${path}`, {
            headers: { cookie: `northstar-demo-actor=${actor}` },
            redirect: 'manual',
        });
        return {
            status: response.status,
            location: response.headers.get('location'),
            body: await response.text(),
        };
    };
    const plain = (html) => html
        .replaceAll(/<[^>]+>/gu, ' ')
        .replaceAll(/\s+/gu, ' ')
        .trim();
    try {
        // The box as any page shows it: where it leads, and with what.
        const start = await get(`/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${role_reads_fixture_js_1.MACHINE}_list`,
            [`${SCOPE}${role_reads_fixture_js_1.MACHINE}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`, w.ana.actor);
        const box = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(start.body)?.[0];
        strict_1.default.ok(box, `every page has the box: ${String(start.status)} ${start.location ?? plain(start.body).slice(0, 300)}`);
        const hidden = [
            ...box.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
        ].map(([, name, value]) => [name, value]);
        const scope = hidden.find(([name]) => name.startsWith(SCOPE))?.[0];
        strict_1.default.ok(scope, 'and says which company');
        const busy = { expected: false };
        const find = async (q, actor = w.ana.actor, company = agent_world_js_1.COMPANY, more = {}) => {
            const parameters = new URLSearchParams({
                surface: LIST,
                [scope]: company,
                q,
                ...more,
            });
            let answer = await get(`/?${parameters.toString()}`, actor);
            // A busy machine took the time a type may have: that says nothing of what
            // is there, so it is asked again. A type that is really gone stays so.
            for (let tries = 1; tries < 3 && !busy.expected; tries += 1)
                if (/data-list-unread/u.test(answer.body))
                    answer = await get(`/?${parameters.toString()}`, actor);
            const rows = [
                ...answer.body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
            ].map(([, row]) => [
                ...row.matchAll(/<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu),
            ].map(([, cell]) => plain(cell)));
            return { ...answer, rows };
        };
        /** Where the records of a type stand. */
        const tableOf = async (type) => (await w.admin.query(`SELECT DISTINCT 'north_star_module.' || quote_ident(e->>'physicalTableName') AS name
             FROM platform.document_storage($1,$2) s, jsonb_array_elements(s->'entities') e
            WHERE e->>'entityId' = $3`, [w.tenant, w.environment, `${agent_world_js_1.NS}:entity.${type}`])).rows[0].name;
        const kiln = await w.made(role_reads_fixture_js_1.MACHINE, {
            name: 'Kestrel kiln',
            remark: 'Quillfeather',
        });
        await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Kestrel' });
        const job = await w.made(role_reads_fixture_js_1.JOB, { name: 'Repaint the Kestrel', value: '10' }, { machine: kiln });
        await w.made(role_reads_fixture_js_1.VISIT, { name: 'Zorblatt visit' }, { job });
        await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Harrowgate' }, {}, w.ana, w.companyB);
        await t.test('the box of every page leads to the list', () => {
            strict_1.default.deepEqual(hidden.find(([name]) => name === 'surface'), ['surface', LIST]);
            strict_1.default.match(box, /name="q"/u);
        });
        await t.test('with no company chosen the page asks for one', async () => {
            const { status, body } = await get(`/?${new URLSearchParams({ surface: LIST, q: 'kestrel' }).toString()}`, w.ana.actor);
            strict_1.default.ok(status < 500, String(status));
            strict_1.default.doesNotMatch(plain(body), /Kestrel kiln/u);
        });
        await t.test('every type, the best first, its kind beside it', async () => {
            const { status, rows, body } = await find('kestrel');
            strict_1.default.equal(status, 200, plain(body).slice(0, 500));
            strict_1.default.deepEqual(rows.map(([name, kind, , fit]) => [name, kind, fit]), [
                ['Kestrel', 'Machines', 'Exactly'],
                ['Kestrel kiln', 'Machines', 'Begins with it'],
                ['Repaint the Kestrel', 'Jobs', 'Has it in it'],
                // By the name of what it links to, as its own list finds it.
                ['Zorblatt visit', 'Visits', 'Has it in it'],
            ]);
            strict_1.default.equal(rows[2][2], 'Name: Repaint the Kestrel');
            strict_1.default.equal(rows[3][2], 'Job: Repaint the Kestrel');
            strict_1.default.doesNotMatch(body, /data-list-partly/u, 'she may open every type');
        });
        await t.test('shared by all companies: a customer, a person', async () => {
            const { rows } = await find(w.ben.name);
            strict_1.default.ok(rows.some(([name]) => name.startsWith(`${w.ben.name} worker`)), JSON.stringify(rows));
        });
        await t.test('nothing typed: no rows, and what to do', async () => {
            const { rows, body } = await find('');
            strict_1.default.deepEqual(rows, []);
            strict_1.default.match(body, /Type a number, a name or a word/u);
        });
        await t.test('a slip: missing, too many, another, changed over', async () => {
            for (const typed of ['zoblatt', 'zorrblatt', 'zorplatt', 'zorbaltt'])
                strict_1.default.deepEqual((await find(typed)).rows.map(([name, , , fit]) => [name, fit]), [['Zorblatt visit', 'Nearly, one letter differs']], typed);
            strict_1.default.deepEqual((await find('zrobaltt')).rows, [], 'two are not one');
        });
        await t.test('one record, exactly: it opens; else the list', async () => {
            const one = await find('Zorblatt visit', w.ana.actor);
            strict_1.default.equal(one.status, 303);
            strict_1.default.match(one.location, /surface=.*custom_visits.*record=/u);
            strict_1.default.equal((await find('kestrel')).status, 200);
            strict_1.default.equal((await find('zorplatt')).status, 200);
        });
        await t.test('another company: not found, in the same words', async () => {
            const here = await find('Harrowgate');
            const never = await find('Harrowxbte');
            strict_1.default.deepEqual(here.rows, []);
            const said = ({ body }) => plain(body).replaceAll(/Harrow(?:ga|xb)te/gu, 'X');
            strict_1.default.equal(said(here), said(never));
            strict_1.default.match(plain(here.body), /Nothing found that you may open/u);
            strict_1.default.match(plain(never.body), /Nothing found that you may open/u);
            strict_1.default.equal((await find('Harrowgate', w.ana.actor, w.companyB)).status, 303, 'there it opens');
        });
        await t.test('a field that is kept from a role finds nothing', async () => {
            strict_1.default.deepEqual((await find('quillfeath')).rows.map(([name, , where]) => [name, where]), [['Kestrel kiln', 'Remark: Quillfeather']]);
            for (const typed of ['quillfeather', 'quilfeather', 'Quillfeather']) {
                const { status, rows, body } = await find(typed, w.ben.actor);
                strict_1.default.equal(status, 200);
                strict_1.default.deepEqual(rows, []);
                strict_1.default.doesNotMatch(plain(body).replaceAll(typed, ''), /quill/iu);
            }
            const seen = await find('kestrel kil', w.ben.actor);
            strict_1.default.deepEqual(seen.rows.map(([name]) => name), ['Kestrel kiln'], 'the record itself is his to find');
            strict_1.default.doesNotMatch(seen.body, /Quillfeather/u);
        });
        await t.test('the title of one type is kept from a role: every search answers', async () => {
            await w.made(CRATE, {
                name: 'Miller crate',
                serial: 'ZQ-771',
                contents: 'Brass hinges',
            });
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Miller press' });
            // A name of another type, and the crate by what the role may read.
            const both = await find('miller', w.ben.actor);
            strict_1.default.equal(both.status, 200, plain(both.body).slice(0, 500));
            strict_1.default.deepEqual(both.rows, [
                ['Miller press', 'Machines', 'Name: Miller press', 'Begins with it'],
                [
                    'not shown to you',
                    'Crates',
                    'Name: Miller crate',
                    'Begins with it',
                ],
            ]);
            strict_1.default.match(both.body, /record=[0-9a-f-]{36}/u);
            strict_1.default.doesNotMatch(both.body, /ZQ-?771|data-list-unread/iu);
            strict_1.default.deepEqual((await find('brass hin', w.ben.actor)).rows.map(([name]) => name), ['not shown to you']);
            // By the serial he finds nothing, in the words of what is not there.
            for (const typed of ['ZQ-771', 'zq771', 'ZQ-772', 'zq7']) {
                const there = await find(typed, w.ben.actor);
                strict_1.default.equal(there.status, 200);
                strict_1.default.deepEqual(there.rows, [], typed);
                strict_1.default.equal(plain(there.body), plain((await find('YV-338', w.ben.actor)).body));
            }
            // Who may read it finds the crate by it, and it opens.
            strict_1.default.equal((await find('ZQ-771')).status, 303);
            strict_1.default.deepEqual((await find('miller cr')).rows.map(([name]) => name), ['ZQ-771']);
        });
        await t.test('the code on a thing finds it: on top as Exactly, and alone it opens', async () => {
            const crate = await w.made(CRATE, { name: 'Copper crate' });
            const codeOf = (who, code) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${who.actor}` } }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: `${agent_world_js_1.NS}:entity.${CRATE}`, recordId: crate }, code));
            await codeOf(w.ana, 'KESTREL');
            await codeOf(w.ana, '5901234123457');
            // Others are called so too: the thing that has the code stands first.
            const several = await find('kestrel');
            strict_1.default.equal(several.status, 200);
            strict_1.default.deepEqual(several.rows
                .slice(0, 3)
                .map(([name, kind, where, fit]) => [name, kind, where, fit]), [
                ['Copper crate', 'Crates', 'Code: kestrel', 'Exactly'],
                ['Kestrel', 'Machines', 'Name: Kestrel', 'Exactly'],
                [
                    'Kestrel kiln',
                    'Machines',
                    'Name: Kestrel kiln',
                    'Begins with it',
                ],
            ]);
            const alone = await find('5901234123457');
            strict_1.default.equal(alone.status, 303);
            strict_1.default.ok(alone.location.includes(crate), alone.location);
            // Nearly a code is no code, and another company has none of it.
            strict_1.default.deepEqual((await find('5901234123458')).rows, []);
            strict_1.default.deepEqual((await find('5901234123457', w.ana.actor, w.companyB)).rows, []);
        });
        await t.test('one value that is just the words does not open by itself', async () => {
            const { status, rows } = await find('Quillfeather');
            strict_1.default.equal(status, 200);
            strict_1.default.deepEqual(rows, [
                [
                    'Kestrel kiln',
                    'Machines',
                    'Remark: Quillfeather',
                    'One value is exactly it',
                ],
            ]);
        });
        await t.test('a role kept to its own finds no other', async () => {
            strict_1.default.deepEqual((await find('repaint', w.ben.actor)).rows, []);
            await w.made(role_reads_fixture_js_1.JOB, { name: 'Repaint the shed', value: '1' }, { technician: w.ben.worker });
            strict_1.default.deepEqual((await find('repaint', w.ben.actor)).rows.map(([name]) => name), ['Repaint the shed']);
            strict_1.default.equal((await find('repaint the she')).rows.length, 1);
        });
        await t.test('a type a role may not open is said of no search', async () => {
            await w.holdsOnly(w.ben, {
                key: 'technician',
                may: (id) => !id.includes(`permission.${role_reads_fixture_js_1.VISIT}`),
            });
            const there = await find('zorblatt', w.ben.actor);
            const not = await find('zorblyyt', w.ben.actor);
            strict_1.default.deepEqual(there.rows, []);
            strict_1.default.equal(plain(there.body).replaceAll('zorblatt', ''), plain(not.body).replaceAll('zorblyyt', ''));
        });
        await t.test('a merged record leads to the one that stayed', async () => {
            const keepId = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Saltmarsh loom' });
            const duplicateId = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Thornwick loom' });
            const pair = { entityId: `${agent_world_js_1.NS}:entity.${role_reads_fixture_js_1.MACHINE}`, duplicateId, keepId };
            const { recordMerges } = w.world.runtime;
            const seen = await w.run(w.ana.actor, (view) => recordMerges.preview(view, pair));
            strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
            const { confirmation } = seen;
            const done = await w.run(w.ana.actor, (view) => recordMerges.confirm(view, {
                ...pair,
                ...confirmation,
                requestKey: (0, node_crypto_1.randomUUID)(),
            }));
            strict_1.default.equal(done.kind, 'merged', JSON.stringify(done));
            for (const typed of ['thornwick', 'thornwik'])
                strict_1.default.deepEqual((await find(typed)).rows.map(([name]) => name), ['Saltmarsh loom'], typed);
        });
        await t.test('one or two letters: what begins with them', async () => {
            strict_1.default.deepEqual((await find('ke')).rows.flatMap(([name, kind]) => kind === 'Machines' ? [name] : []), ['Kestrel', 'Kestrel kiln']);
        });
        await t.test('an archived record is found no more', async () => {
            const old = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Obsidian press' });
            strict_1.default.equal((await find('obsidian')).rows.length, 1);
            await w.act(w.ana, role_reads_fixture_js_1.MACHINE, 'archive', old);
            strict_1.default.deepEqual((await find('obsidian')).rows, []);
        });
        await t.test('more than fifty of a type: the best, and that is said', async () => {
            for (let n = 1; n <= 52; n += 1)
                await w.made(role_reads_fixture_js_1.VISIT, {
                    name: `Awk ${String(n).padStart(2, '0')} plover`,
                });
            await w.made(role_reads_fixture_js_1.VISIT, { name: 'Plover' });
            const { rows, body } = await find('plover');
            strict_1.default.equal(rows.length, 50);
            strict_1.default.equal(rows[0][0], 'Plover');
            strict_1.default.match(body, /data-list-more/u);
            const file = await find('plover', w.ana.actor, agent_world_js_1.COMPANY, {
                export: 'csv',
            });
            strict_1.default.equal(file.status, 200);
            const lines = file.body.trim().split('\r\n');
            strict_1.default.match(lines[1], /^Plover,Visits,/u);
            strict_1.default.equal(lines.at(-1), '"These are the best of what was found, not all of it."');
        });
        await t.test('an exact number is there among many like it', async () => {
            for (let at = 0; at < 55; at += 11)
                await Promise.all(Array.from({ length: 11 }, (_, n) => w.made(role_reads_fixture_js_1.MACHINE, {
                    name: `Anvil ${String(at + n)}`,
                    remark: `40017-${String(at + n)}`,
                })));
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Zenith', remark: '4-0017' });
            const { rows, body } = await find('40017');
            strict_1.default.deepEqual(rows[0], [
                'Zenith',
                'Machines',
                'Remark: 4-0017',
                'One value is exactly it',
            ]);
            strict_1.default.match(body, /data-list-more/u);
        });
        await t.test('the assistant finds what the person finds', async () => {
            const view = await w.run(w.ben.actor, async (at) => (0, surface_contract_js_1.readCompiledSurfaceManifest)(at).surfaces.find(({ surfaceId }) => surfaceId === LIST).list.views[0].viewId);
            const asks = (type, ask) => (0, source_lists_js_1.assistantReads)(w.world.runtime, w.ben.actor, agent_world_js_1.COMPANY, `${agent_world_js_1.NS}:query.${type}_list`, ask);
            // It reads the lists themselves; this one is opened, and that is said.
            const first = scope
                .slice(SCOPE.length)
                .replace(/_list_legal_entity_scope$/u, '');
            const told = await asks(first, { view });
            strict_1.default.equal(told.isError, true, JSON.stringify(told.content));
            strict_1.default.match(JSON.stringify(told.content), /cannot be listed here/u);
            const asked = await asks(CRATE, { search: 'ZQ-771' });
            strict_1.default.doesNotMatch(JSON.stringify(asked.content), /Miller|Brass/u);
            const by = await asks(CRATE, { search: 'Brass' });
            strict_1.default.match(JSON.stringify(by.content), /Brass/u);
            strict_1.default.doesNotMatch(JSON.stringify(by.content), /ZQ-?771/iu);
        });
        await t.test('without one list, each in turn, no other answer', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: w.world.runtime.queryGateway,
                run: (work) => w.run(w.ana.actor, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
                typed: 'kestrel',
            });
            strict_1.default.deepEqual(asked, ['northstar.find:source.records']);
        });
        await t.test('a type that cannot be read takes nothing from the others', async () => {
            const table = await tableOf(role_reads_fixture_js_1.VISIT);
            const gone = table.replace(/"?$/u, (end) => `_away${end}`);
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Umberfield lathe' });
            busy.expected = true;
            const missing = async () => {
                for (const [typed, found] of [
                    ['umberf', ['Umberfield lathe']],
                    ['umberq', []],
                ]) {
                    const { status, rows, body } = await find(typed);
                    strict_1.default.equal(status, 200, plain(body).slice(0, 400));
                    strict_1.default.deepEqual(rows.map(([name]) => name), found);
                    strict_1.default.match(plain(body), /Not everything was searched: Visits could not be read just now\./u);
                    strict_1.default.doesNotMatch(body, /Nothing found that you may open/u);
                }
                // Exactly one record: with a type missing it does not open by itself.
                strict_1.default.equal((await find('Umberfield lathe')).status, 200);
                const file = await find('umberf', w.ana.actor, agent_world_js_1.COMPANY, {
                    export: 'csv',
                });
                strict_1.default.match(file.body, /Umberfield lathe[\s\S]*Not everything was searched: Visits could not be read just now/u);
            };
            await w.admin.query(`ALTER TABLE ${table} RENAME TO ${gone.split('.')[1]}`);
            try {
                await missing();
                // Ben may not open Visits (above): he is told of no type he lacks.
                const his = await find('umberf', w.ben.actor);
                strict_1.default.deepEqual(his.rows.map(([name]) => name), ['Umberfield lathe']);
                strict_1.default.doesNotMatch(his.body, /data-list-unread|Visits/u);
            }
            finally {
                await w.admin.query(`ALTER TABLE ${gone} RENAME TO ${table.split('.')[1]}`);
            }
            // And one that only takes too long.
            const held = await w.admin.connect();
            try {
                await held.query(`BEGIN; LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
                const from = performance.now();
                const { rows, body } = await find('umberf');
                strict_1.default.deepEqual(rows.map(([name]) => name), ['Umberfield lathe']);
                strict_1.default.match(body, /data-list-unread/u);
                strict_1.default.ok(performance.now() - from < 12_000);
            }
            finally {
                await held.query('ROLLBACK');
                held.release();
            }
            busy.expected = false;
            strict_1.default.equal((await find('Umberfield lathe')).status, 303);
        });
        await t.test('who may open none of it has no such box and no such page', async () => {
            await w.holdsOnly(w.ben, {
                key: 'doorkeeper',
                may: (id) => /permission\.legal_entity_(?:read|list|get)/u.test(id),
            });
            const { body } = await find('umberf', w.ben.actor);
            strict_1.default.doesNotMatch(body, /Umberfield|name="q"/u);
        });
    }
    finally {
        await app.close();
        await w.close();
    }
});
