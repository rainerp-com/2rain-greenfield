"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-511 (estimate 260 s)
/**
 * FIRST-PAGE-1 over HTTP: what stands on a role's page and what does not, with
 * one database connection too, and how much Late looks at.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importStar(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const first_page_world_js_1 = require("../helpers/first-page-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
/** The page of what is late is opened in a company like any other list. */
const LATE_COMPANY = `northstar.app:parameter.${first_page_world_js_1.JOB}_list_legal_entity_scope`;
let w;
let app;
(0, node_test_1.before)(async () => {
    w = await (0, first_page_world_js_1.firstPageWorld)('first-page', (0, first_page_world_js_1.widerRelease)());
    await w.made(first_page_world_js_1.MACHINE, { name: 'Loader' });
    await w.round('North round', '2026-12-01');
    await w.made(first_page_world_js_1.JOB, { name: 'Fence', value: '1', promised: '2026-12-01' });
    app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: (0, first_page_world_js_1.widerRelease)(),
    });
});
(0, node_test_1.after)(() => app?.close());
/** Ben's page: its status, its text, and the parts on it in their order. */
const page = async (path = '/') => {
    const response = await fetch(app.baseUrl + path, {
        headers: { cookie: 'northstar-demo-actor=buyer' },
        redirect: 'manual',
    });
    const html = await response.text();
    return {
        status: response.status,
        html,
        parts: [...html.matchAll(/data-first-page-part="([^"]+)"/gu)].map(([, key]) => key),
        /** The words of one part, without its marks. */
        part: (key) => (html.split(`data-first-page-part="${key}"`)[1] ?? '')
            .split(/<\/li>|<\/section>/u)[0]
            .replace(/^[^>]*>/u, '')
            .replace(/<[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' ')
            .trim(),
    };
};
const may = () => true;
const urgent = (parts) => parts.filter((key) => key.startsWith(`${first_page_world_js_1.PART.jobs} view=`));
(0, node_test_1.default)('the page opens on one connection, for whoever may not open every list behind Late', async () => {
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    await page();
    const { status, parts } = await (0, pool_of_one_js_1.onPoolOfOne)('the first page', () => page());
    strict_1.default.equal(status, 200);
    strict_1.default.ok(parts.includes(first_page_world_js_1.PART.late), parts.join());
});
(0, node_test_1.default)('Late never says 0 without saying that something is not shown', async () => {
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    strict_1.default.match((await page()).part(first_page_world_js_1.PART.late), /^Late, Late 0 Not everything is shown to you$/u);
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may });
    strict_1.default.match((await page()).part(first_page_world_js_1.PART.late), /^Late, Late 2$/u);
});
(0, node_test_1.default)('a sum and a view that rest on what is kept from the person are not there', async () => {
    // The helper is kept to their own jobs, so there is one of theirs.
    await w.made(first_page_world_js_1.JOB, {
        name: 'Gate',
        value: '1',
        promised: '2026-12-02',
        priority: `northstar.app:option.${first_page_world_js_1.JOB}_priority_high`,
    }, { technician: w.ben.worker });
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may });
    const office = await page();
    const [high] = urgent(office.parts);
    strict_1.default.ok(high, office.parts.join());
    strict_1.default.match(office.part(first_page_world_js_1.PART.jobs), /^Jobs 2$/u);
    strict_1.default.match(office.part(high), /^Jobs, Urgent 1$/u);
    strict_1.default.ok(office.parts.includes(first_page_fixture_js_1.PRICES), office.parts.join());
    strict_1.default.match(office.part(first_page_fixture_js_1.PRICES), /^Price \(CAD\): Items /u);
    // A sum is there for whoever may open its list, and gone without that.
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.OFFICE,
        may: (id) => !id.endsWith(':permission.item_read'),
    });
    const without = await page();
    strict_1.default.ok(!without.parts.includes(first_page_fixture_js_1.PRICES), 'a hidden sum is on the page');
    strict_1.default.ok(without.parts.includes(first_page_world_js_1.PART.machines));
    strict_1.default.doesNotMatch(without.html, /Price \(CAD\)/u);
    // The helper does not see the priority the view is narrowed by.
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may });
    const helper = await page();
    strict_1.default.deepEqual(urgent(helper.parts), [], 'a hidden view is on the page');
    strict_1.default.ok(helper.parts.includes(first_page_world_js_1.PART.machines));
    strict_1.default.doesNotMatch(helper.html, /Urgent/u);
    // The list itself is there, and its number, without the two columns kept
    // from the helper.
    strict_1.default.match(helper.part(first_page_world_js_1.PART.jobs), /^Jobs 1$/u, 'a list of theirs is gone');
    strict_1.default.ok(helper.parts.includes(first_page_world_js_1.PART.jobsList), helper.parts.join());
    strict_1.default.doesNotMatch(helper.html, /data-first-page-failed/u);
    const heads = (html) => [...html.matchAll(/<th scope="col">([^<]+)<\/th>/gu)].map(([, name]) => name);
    strict_1.default.deepEqual(heads(office.html).filter((name) => !heads(helper.html).includes(name)), ['Promised', 'Priority']);
});
(0, node_test_1.default)('BATCH-271: a view cut by a hidden field of the record its rows link to is not there, not even by its name', async () => {
    const machine = await w.made(first_page_world_js_1.MACHINE, { name: 'Old saw', condition: first_page_world_js_1.WORN });
    await w.made(first_page_fixture_js_1.CALL, { call_number: 'C-0', customer_name: 'Weaver', answer_by: '2026-12-20' }, { machine });
    const cut = (parts) => parts.filter((key) => key.includes(first_page_fixture_js_1.CALL));
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may });
    const office = await page();
    const [key] = cut(office.parts);
    strict_1.default.ok(key, office.parts.join());
    strict_1.default.match(office.part(key), /^Calls, About worn machines 1$/u);
    // The helper may open calls and machines, but not see how worn one is.
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may });
    const helper = await page();
    strict_1.default.equal(helper.status, 200);
    strict_1.default.deepEqual(cut(helper.parts), [], 'a view cut by a hidden field is on the page');
    strict_1.default.doesNotMatch(helper.html, /worn machines|data-first-page-failed/u);
    strict_1.default.ok(helper.parts.includes(first_page_world_js_1.PART.machines), helper.parts.join());
    await w.clear(first_page_fixture_js_1.CALL);
});
(0, node_test_1.default)('without a right to any part Today opens, and nothing is said to have failed', async () => {
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.TECHNICIAN,
        may: (id) => (0, first_page_world_js_1.technicianMay)(id) && !id.includes('custom_jobs'),
    });
    await page(`/?home=${first_page_world_js_1.TECHNICIAN}&company=${first_page_world_js_1.COMPANY}`);
    strict_1.default.doesNotMatch((await page()).html, /data-first-page/u);
});
(0, node_test_1.default)('who has no company to open is told so, not to try again', async () => {
    await w.holdsOnly(w.ben, {
        key: first_page_world_js_1.TECHNICIAN,
        may: (id) => (0, first_page_world_js_1.technicianMay)(id) && !id.includes('legal_entity'),
    });
    const { html, parts, status } = await page();
    strict_1.default.equal(status, 200);
    strict_1.default.match(html, /data-first-page-no-company>No company is open to you, so what belongs to a company is not shown here\./u);
    strict_1.default.doesNotMatch(html, /data-first-page-failed/u);
    for (const key of [first_page_world_js_1.PART.late, first_page_world_js_1.PART.jobs, first_page_world_js_1.PART.jobsList])
        strict_1.default.ok(!parts.includes(key), key);
});
(0, node_test_1.default)('a name kept from the role is not told by Late either', async () => {
    const call = async (number, customer) => w.made(first_page_fixture_js_1.CALL, {
        call_number: number,
        customer_name: customer,
        answer_by: '2026-12-07',
    });
    await call('C-1', 'Baker Ltd');
    await call('C-2', 'Miller Ltd');
    // A record from before its type was numbered: without the number.
    const { rows } = await w.admin.query(`SELECT table_name AS name, column_name AS column FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND data_type IN ('text', 'character varying')`);
    const client = await w.admin.connect();
    try {
        await client.query("SET session_replication_role = 'replica'");
        for (const { name, column } of rows)
            await client
                .query(`UPDATE north_star_module."${name}" SET "${column}" = '' WHERE "${column}" = 'C-2'`)
                // A column the database fills in itself follows the others.
                .catch(() => null);
    }
    finally {
        await client.query("SET session_replication_role = 'origin'");
        client.release();
    }
    const calls = async (who) => (await w.lateList(who)).late
        .filter(({ entityId }) => entityId === (0, role_reads_fixture_js_1.entity)(first_page_fixture_js_1.CALL))
        .map(({ title }) => title)
        .sort();
    strict_1.default.deepEqual(await calls(w.ana), ['C-1', 'Miller Ltd']);
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may });
    strict_1.default.deepEqual(await calls(w.ben), ['C-1', 'not shown to you']);
    const { html } = await page(`/?surface=${first_page_fixture_js_1.LATE_LIST}&${LATE_COMPANY}=${first_page_world_js_1.COMPANY}`);
    strict_1.default.doesNotMatch(html, /Baker|Miller/u);
    strict_1.default.match(html, /data-list-total="\d+"/u);
    strict_1.default.match(html, />Calls</u);
    await w.clear(first_page_fixture_js_1.CALL);
});
(0, node_test_1.default)('a page of a role not held is not opened, and the page that has parts opens before Today', async () => {
    await w.holdsOnly(w.ben, { key: first_page_fixture_js_1.HELPER, may });
    const { html } = await page(`/?home=${first_page_world_js_1.OFFICE}`);
    strict_1.default.match(html, /<h1>Helper<\/h1>/u, 'a role not held is opened');
    // “Mechanic/Driver” comes first by its name; its one list is not theirs.
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.DRIVER, may: first_page_world_js_1.technicianMay }, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    for (const path of ['/', `/?home=${first_page_world_js_1.DRIVER}`])
        strict_1.default.match((await page(path)).html, /<h1>Technician<\/h1>/u, 'Today opens although another page has parts');
});
(0, node_test_1.default)('a part that cannot be read says so and takes nothing with it', async () => {
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    strict_1.default.doesNotMatch((await page()).html, /data-first-page-failed/u);
    const job = await w.made(first_page_world_js_1.JOB, { name: 'Gate', value: '1' }, { technician: w.ben.worker });
    const { name } = await w.storedAt(job);
    await w.admin.query(`ALTER TABLE north_star_module.${name} RENAME TO first_page_away`);
    let shown;
    try {
        shown = await page();
    }
    finally {
        await w.admin.query(`ALTER TABLE north_star_module.first_page_away RENAME TO ${name}`);
    }
    strict_1.default.equal(shown.status, 200);
    strict_1.default.match(shown.html, /data-first-page-failed>A part of this page could not be read just now\. Try again\./u);
    strict_1.default.deepEqual(shown.parts, [first_page_world_js_1.PART.late, first_page_world_js_1.PART.jobs, first_page_world_js_1.PART.newJob]);
    strict_1.default.match(shown.part(first_page_world_js_1.PART.late), /^Late, Late Unavailable It could not be counted just now$/u);
    strict_1.default.ok((await page()).parts.includes(first_page_world_js_1.PART.jobsList));
});
(0, node_test_1.default)('a page of which nothing could be read gives way to one that has parts', async () => {
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.DRIVER, may }, { key: first_page_world_js_1.TECHNICIAN, may: first_page_world_js_1.technicianMay });
    const { name } = await w.storedAt(await w.round('South round', '2026-12-01'));
    const away = (from, to) => w.admin.query(`ALTER TABLE north_star_module.${from} RENAME TO ${to}`);
    const asked = `/?home=${first_page_world_js_1.DRIVER}&company=${first_page_world_js_1.COMPANY}`;
    strict_1.default.deepEqual((await page(asked)).parts, [first_page_world_js_1.PART.roundsList]);
    await away(name, 'first_page_away');
    try {
        const other = await page(asked);
        strict_1.default.match(other.html, /<h1>Technician<\/h1>/u, 'the search stopped');
        strict_1.default.ok(other.parts.includes(first_page_world_js_1.PART.jobs));
        // With no other page the failed one says so.
        await w.holdsOnly(w.ben, { key: first_page_world_js_1.DRIVER, may });
        const alone = await page(asked);
        strict_1.default.match(alone.html, /<h1>Mechanic\/Driver<\/h1>/u);
        strict_1.default.match(alone.html, /data-first-page-failed/u);
    }
    finally {
        await away('first_page_away', name);
    }
});
(0, node_test_1.default)('10,000 open records at a stage: worked out in time, a page shown, the rest counted; one bound for all stages together', async (t) => {
    await w.clear(first_page_world_js_1.ROUND);
    // Jobs of the tests before this one may be late as well.
    const others = (await w.lateList(w.ana)).counts.late;
    const round = await w.round('Pattern', '2026-12-01');
    await w.copies(first_page_world_js_1.ROUND, round, 9_999);
    const times = [];
    const answer = await w.lateList(w.ana);
    for (let n = 0; n < 5; n += 1) {
        // One page of the list, with the count on each of its tabs.
        const start = node_perf_hooks_1.performance.now();
        await w.latePage(w.ana);
        times.push(node_perf_hooks_1.performance.now() - start);
    }
    t.diagnostic(`10,000 open records: ${times.map((ms) => ms.toFixed(0)).join(', ')} ms`);
    strict_1.default.equal(answer.counts.late, 10_000 + others);
    strict_1.default.equal(answer.late.length, 100);
    strict_1.default.ok(Math.min(...times) < 2_000, times.join());
    // Twelve stages of 10,000 each: no stage passes the bound, together they do.
    const crate = await w.made(first_page_fixture_js_1.CRATE, { name: 'Pattern' });
    await w.changedOn(first_page_fixture_js_1.CRATE, crate, '2026-12-01');
    for (const at of first_page_fixture_js_1.CRATE_STAGES.keys())
        await w.copies(first_page_fixture_js_1.CRATE, crate, 10_000, `northstar.app:state.${first_page_fixture_js_1.CRATE}_bench_${String(at + 1)}`);
    const start = node_perf_hooks_1.performance.now();
    const kind = (await w.late(w.ana)).kind;
    const took = node_perf_hooks_1.performance.now() - start;
    t.diagnostic(`twelve stages of 10,000: ${took.toFixed(0)} ms`);
    strict_1.default.equal(kind, 'narrow', 'a part is shown as the whole');
    strict_1.default.ok(took < 5_000, String(took));
    await w.holdsOnly(w.ben, { key: first_page_world_js_1.OFFICE, may });
    const opened = await page();
    strict_1.default.equal(opened.status, 200);
    strict_1.default.match(opened.part(first_page_world_js_1.PART.late), /^Late, Late Unavailable Too much to count at once$/u);
});
