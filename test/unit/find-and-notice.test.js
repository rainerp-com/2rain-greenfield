"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FIND-AND-NOTICE-1: what Customize offers, drafts and says of a search over
 * everything and of the words a view tells a person, on made-up record types;
 * and what counts as one slip.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const contact_http_js_1 = require("../../apps/api/src/contact-http.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const withheld_names_js_1 = require("../../apps/web/src/withheld-names.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const find_source_js_1 = require("../../packages/canonical-model/src/find-source.js");
const notice_source_js_1 = require("../../packages/canonical-model/src/notice-source.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const search_key_predicate_js_1 = require("../../packages/postgres-provider/src/search-key-predicate.js");
const request_deadline_js_1 = require("../../packages/runtime/src/request-deadline.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const KEEPER = (0, view_condition_fixture_js_1.at)(`relation.${view_condition_fixture_js_1.BILL}_keeper`);
const linked = (() => {
    const result = (0, index_js_1.applyCustomizationPatches)((0, view_condition_fixture_js_1.authoredWith)(false), [
        (0, line_host_fixture_js_1.patch)({
            kind: 'addLink',
            entity: (0, view_condition_fixture_js_1.at)(`entity.${view_condition_fixture_js_1.BILL}`),
            label: 'Keeper',
            target: (0, view_condition_fixture_js_1.at)('entity.party'),
            required: false,
        }),
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
})();
const apply = (from, ...patches) => (0, index_js_1.applyCustomizationPatches)(from, patches.map((one) => (0, line_host_fixture_js_1.patch)(one)));
const telling = (more = {}) => ({
    kind: 'saveListView',
    surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
    label: 'Past due, tell the keeper',
    columns: [(0, view_condition_fixture_js_1.at)(`list_column.${view_condition_fixture_js_1.BILL}_list_name`)],
    sort: [],
    filters: [{ field: KEEPER, viewer: 'linkedRecord' }],
    conditions: (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.today)()),
    tells: 'This bill is past its day.',
    ...more,
});
const listed = (authored, sourceId) => (0, index_js_1.customizationTargets)(authored).lists.find(({ surfaceId }) => surfaceId === sourceId);
(0, node_test_1.default)('the search takes every type with a list and a page, ours or not', () => {
    const types = (0, find_source_js_1.typesToFind)(linked).map(({ entityId }) => entityId);
    for (const type of [view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.HIRE])
        strict_1.default.ok(types.includes((0, view_condition_fixture_js_1.at)(`entity.${type}`)));
    strict_1.default.ok(types.includes((0, view_condition_fixture_js_1.at)('entity.party')), 'and a shared one');
    strict_1.default.ok((0, find_source_js_1.typesToFind)(linked)[0].scoped, 'its page says which company');
    // A list the design itself cuts cannot be asked whole, so it is no part: it
    // would be missing for everybody, and everybody would be told so.
    const cut = new Set(linked.queries
        .filter(({ tier }) => tier !== 'q0')
        .map(({ queryId }) => queryId));
    strict_1.default.ok(cut.size > 0);
    strict_1.default.ok(!(0, find_source_js_1.typesToFind)(linked).some(({ queryId }) => cut.has(queryId)));
    const retired = structuredClone(linked);
    for (const surface of retired.surfaces)
        if (surface.surfaceId === (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL))
            surface.lifecycle = 'retired';
    strict_1.default.ok(!(0, find_source_js_1.typesToFind)(retired).some(({ entityId }) => entityId.endsWith(view_condition_fixture_js_1.BILL)), 'one whose list was taken off is not searched');
});
(0, node_test_1.default)('Customize offers it as a list, never as a report', () => {
    const ready = listed(linked, find_source_js_1.FIND_SOURCE)?.ofSource?.ready;
    strict_1.default.deepEqual(ready?.map(({ label }) => label), ['Find anything']);
    const { sources } = (0, engine_sources_js_1.engineCatalogue)(linked);
    strict_1.default.ok((0, engine_sources_js_1.listable)(sources).some((one) => one.sourceId === find_source_js_1.FIND_SOURCE));
    const reports = (0, engine_sources_js_1.engineSourceIndex)(linked);
    strict_1.default.ok(!reports.names.some((one) => one.sourceId === find_source_js_1.FIND_SOURCE));
    strict_1.default.equal(reports.of(find_source_js_1.FIND_SOURCE), undefined);
    strict_1.default.equal(apply(linked, ready[0].patches[0]).status, 'applied');
});
(0, node_test_1.default)('a view tells: said, changed, taken off, and then there is no list to make', () => {
    strict_1.default.equal(listed(linked, notice_source_js_1.NOTICE_SOURCE), undefined);
    const told = apply(linked, telling());
    strict_1.default.equal(told.status, 'applied', JSON.stringify(told).slice(0, 600));
    const surfaces = told.authored.surfaces;
    strict_1.default.ok((0, notice_source_js_1.surfacesTell)(surfaces));
    strict_1.default.ok(!(0, notice_source_js_1.surfacesTell)(linked.surfaces));
    strict_1.default.ok(listed(told.authored, notice_source_js_1.NOTICE_SOURCE)?.ofSource?.ready);
    const source = (0, engine_sources_js_1.engineCatalogue)(told.authored).sources.get(notice_source_js_1.NOTICE_SOURCE);
    strict_1.default.deepEqual(source.parts[0].rests.fieldIds, [view_condition_fixture_js_1.DUE]);
    const view = (0, index_js_1.customizationTargets)(told.authored)
        .lists.find(({ surfaceId }) => surfaceId === (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL))
        .views.find(({ tells }) => tells);
    strict_1.default.equal(view.tells, 'This bill is past its day.');
    const other = apply(told.authored, telling({ view: view.viewId, tells: 'Look at this one.' }));
    strict_1.default.match(JSON.stringify(other.authored.surfaces), /Look at this one/u);
    const quiet = telling({ view: view.viewId });
    delete quiet.tells;
    strict_1.default.ok(!(0, notice_source_js_1.surfacesTell)(apply(told.authored, quiet).authored.surfaces));
    strict_1.default.equal(notice_source_js_1.NOTICE_SURFACE_READER > 276, true);
});
(0, node_test_1.default)('nobody is told by a view that names nobody', () => {
    const refused = apply(linked, telling({ filters: [] }));
    strict_1.default.notEqual(refused.status, 'applied');
    strict_1.default.match(JSON.stringify(refused), /Say whom it tells/u);
    for (const tells of ['', '   ', 'x'.repeat(161)])
        strict_1.default.equal((0, index_js_1.parseCustomizationPatch)(telling({ tells })).status, 'invalid', tells);
});
(0, node_test_1.default)('what an engine says of the person looking names whom it tells, and nothing else an engine says does', () => {
    const figures = new Map([
        [
            'made.up:figure.waits',
            {
                value: {
                    kind: 'choice',
                    options: [
                        { optionId: 'made.up:waits.me', label: 'For you', ofViewer: true },
                        { optionId: 'made.up:waits.others', label: 'For others' },
                    ],
                },
            },
        ],
    ]);
    const asks = (answer, operator = 'equal') => ({
        kind: 'comparison',
        schemaVersion: 'v6',
        operator,
        left: {
            kind: 'engine',
            schemaVersion: 'v6',
            valueId: 'made.up:figure.waits',
        },
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: answer },
        },
    });
    const both = (kind) => ({
        kind,
        schemaVersion: 'v6',
        terms: [asks('made.up:waits.others'), asks('made.up:waits.me')],
    });
    const says = (condition) => (0, notice_source_js_1.engineKeepsToPerson)(condition, figures);
    strict_1.default.ok(says(asks('made.up:waits.me')));
    strict_1.default.ok(says(both('all')));
    strict_1.default.ok(!says(both('any')), 'one of two keeps it to nobody');
    strict_1.default.ok(!says(asks('made.up:waits.others')));
    strict_1.default.ok(!says(asks('made.up:waits.me', 'notEqual')));
    strict_1.default.ok(!says(undefined));
    // A stored view was judged when it was drafted; one without any is refused.
    const view = (where) => (0, notice_source_js_1.tellsProblem)({
        tells: 'Look at it.',
        filters: [],
        layout: {},
        ...(where && { conditions: { where } }),
    }, false);
    strict_1.default.equal(view(asks('made.up:waits.me')), null);
    strict_1.default.match(String(view()), /Say whom it tells/u);
});
(0, node_test_1.default)('what a view goes by is a right of its notice', () => {
    const dear = apply(linked, telling({
        conditions: (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('5', 'CAD')),
    }));
    const { parts } = (0, engine_sources_js_1.engineCatalogue)(dear.authored).sources.get(notice_source_js_1.NOTICE_SOURCE);
    strict_1.default.ok(parts[0].rests.fieldIds.includes(view_condition_fixture_js_1.LEFT));
});
(0, node_test_1.default)('the form writes the words, and nothing where the box is empty', () => {
    const form = {
        kind: 'saveListView',
        surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
        label: 'Mine',
        view_column_1: (0, view_condition_fixture_js_1.at)(`list_column.${view_condition_fixture_js_1.BILL}_list_name`),
        view_position_1: '1',
        [`view_mine:${KEEPER}`]: 'on',
    };
    strict_1.default.equal((0, customize_screen_js_1.patchFromForm)({ ...form, view_tells: ' Look at it. ' }).tells, 'Look at it.');
    strict_1.default.ok(!('tells' in (0, customize_screen_js_1.patchFromForm)({ ...form, view_tells: ' ' })));
});
(0, node_test_1.default)('one slip is a letter more, less, another, or two changed over', () => {
    const near = (typed, stored) => {
        const way = (0, search_key_predicate_js_1.nearlyWord)(typed);
        if (!way)
            return null;
        const found = new RegExp(way.pattern, 'u').test(stored);
        // The cheap look before the pattern never loses what the pattern finds.
        if (found)
            strict_1.default.ok(way.parts.some((part) => stored.includes(part)), `${typed} in ${stored}`);
        return found;
    };
    const word = 'zorblatt';
    for (let i = 0; i < word.length; i += 1) {
        strict_1.default.ok(near(word.slice(0, i) + word.slice(i + 1), word), `less ${i}`);
        strict_1.default.ok(near(`${word.slice(0, i)}x${word.slice(i)}`, word), `more ${i}`);
        strict_1.default.ok(near(`${word.slice(0, i)}x${word.slice(i + 1)}`, word));
        if (i > 0)
            strict_1.default.ok(near(word.slice(0, i - 1) + word[i] + word[i - 1] + word.slice(i + 1), word), `over ${i}`);
    }
    strict_1.default.equal(near('zrobaltt', word), false);
    strict_1.default.equal(near('abc', 'abd'), null, 'a short word is what it is');
});
(0, node_test_1.default)('a segment that may not be read is in no pattern', () => {
    const key = {
        physicalName: 'k',
        segments: [
            { role: 'display', sourceColumn: 'a', tag: 'AA' },
            { role: 'text', sourceColumn: 'b', tag: 'BB' },
            { role: 'text', sourceColumn: 'c', tag: 'CC', withheld: true },
        ],
    };
    for (const how of ['nearly', 'begins']) {
        const values = [];
        const only = (0, search_key_predicate_js_1.buildSearchKeyPredicate)('k', key, new Set(['a', 'c']), 'kestrel', values, how);
        strict_1.default.ok(only);
        strict_1.default.match(JSON.stringify(values), /AA/u);
        strict_1.default.doesNotMatch(JSON.stringify(values), /BB|CC/u);
    }
    strict_1.default.equal((0, search_key_predicate_js_1.plainTextSql)([], 'kestrel', 'nearly', []), 'false');
});
(0, node_test_1.default)('a drawing and the file of a search say alike that it is a part', () => {
    strict_1.default.deepEqual((0, withheld_names_js_1.missingWords)({}), []);
    strict_1.default.deepEqual((0, withheld_names_js_1.missingWords)({ unread: [] }, true), []);
    strict_1.default.deepEqual((0, withheld_names_js_1.missingWords)({ more: true, unread: ['Parts'] }, true), [
        withheld_names_js_1.BEST_FOUND,
        'Not everything was searched: Parts could not be read just now. Try again.',
    ]);
});
(0, node_test_1.default)('exactly is the whole of one text, in a key and in a plain text', () => {
    const key = {
        physicalName: 'k',
        segments: [{ role: 'text', sourceColumn: 'b', tag: 'BB' }],
    };
    const values = [];
    (0, search_key_predicate_js_1.buildSearchKeyPredicate)('k', key, new Set(['b']), '40-01', values, 'exactly');
    strict_1.default.deepEqual(values, ['\u001eBB\u001f4001\u001e']);
    const plain = [];
    (0, search_key_predicate_js_1.plainTextSql)(['t'], '40-01', 'exactly', plain);
    strict_1.default.deepEqual(plain, ['^4001$']);
});
(0, node_test_1.default)('only the title and what a record is resolved by are the record itself', () => {
    for (const type of (0, find_source_js_1.typesToFind)(linked)) {
        strict_1.default.equal(type.keys[0], type.title);
        strict_1.default.ok(type.keys.length <= 4, type.entityId);
    }
    const party = (0, find_source_js_1.typesToFind)(linked).find(({ entityId }) => entityId === (0, view_condition_fixture_js_1.at)('entity.party'));
    strict_1.default.ok(party.keys.includes((0, view_condition_fixture_js_1.at)('field.party_number')));
});
(0, node_test_1.default)('work that takes longer than its time is not waited for', async () => {
    strict_1.default.equal(await (0, request_deadline_js_1.withinTime)(1_000, () => Promise.resolve(3)), 3);
    let left = 0;
    const from = performance.now();
    strict_1.default.equal(await (0, request_deadline_js_1.withinTime)(30, (remaining) => {
        left = remaining();
        return new Promise(() => undefined);
    }), null);
    strict_1.default.ok(left <= 30 && performance.now() - from < 1_000);
    // Whoever has less time gives no more of it.
    await request_deadline_js_1.requestDeadline.run(() => 5, () => (0, request_deadline_js_1.withinTime)(1_000, (remaining) => {
        strict_1.default.equal(remaining(), 5);
        return Promise.resolve();
    }));
});
(0, node_test_1.default)('the sign-in of a customer or a supplier reaches no list and no search', async () => {
    const asked = [];
    const reader = {
        query: (sql) => {
            asked.push(sql);
            return Promise.resolve({ rows: [], rowCount: 0 });
        },
    };
    const realm = {
        origin: 'https://contacts.customers.test',
        rpId: 'customers.test',
        generation: (0, node_crypto_1.randomUUID)(),
        tenantId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
    };
    const server = (0, node_http_1.createServer)((0, contact_http_js_1.contactHandler)(realm, reader, () => Promise.resolve({})));
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
        for (const surface of [
            'custom_find_anything_list',
            'custom_notices_list',
        ]) {
            const answer = await new Promise((done, fail) => {
                (0, node_http_1.request)({
                    host: '127.0.0.1',
                    port: server.address().port,
                    path: `/?surface=northstar.app:surface.${surface}&q=kestrel`,
                    headers: {
                        host: 'contacts.customers.test',
                        cookie: `__Host-contact-session=${'h'.repeat(43)}`,
                    },
                }, (response) => {
                    let body = '';
                    response.on('data', (part) => (body += String(part)));
                    response.on('end', () => {
                        done({ status: response.statusCode, body });
                    });
                })
                    .on('error', fail)
                    .end();
            });
            strict_1.default.ok(answer.status >= 400, String(answer.status));
            strict_1.default.doesNotMatch(answer.body, /kestrel|data-shell-calls|name="q"/u);
        }
        strict_1.default.deepEqual(asked, [], 'and nothing is looked up for it');
    }
    finally {
        server.close();
    }
});
