"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-841 (estimate 130 s)
/**
 * ROLE-SHARED-2, slice 3: "this name is there already", by one rule for the
 * form of a record, the "+ new" of an order and Merge: always for a press by a
 * tick, for everybody else where the company put it on its form.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const page_form_js_1 = require("../helpers/page-form.js");
const role_shared_design_js_1 = require("../helpers/role-shared-design.js");
const role_shared_world_js_1 = require("../helpers/role-shared-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const SAVE = 'id="surface-record-form"';
const value = (local) => `value:${(0, role_shared_world_js_1.field)(local)}`;
const at = (surface, record) => ({
    surface: `${role_shared_world_js_1.NS}surface.${surface}`,
    ...(record && { record }),
});
const FOUND = /called the same is there already/u;
(0, node_test_1.default)('a record that is called the same is said before a second one is saved', async (t) => {
    await (0, role_shared_world_js_1.withRoleSharedWorld)('role-shared-same-name', async (w) => {
        const north = await w.company('North Yard');
        await w.giveRole(north, ['legal_entity_read'], ['addParties', 'customers']);
        await w.alsoReads(['custom_insurer']);
        const add = async (type, values) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await w.ok(`${type}_create`, {
                recordId,
                values: Object.fromEntries(Object.entries(values).map(([name, one]) => [
                    (0, role_shared_world_js_1.field)(`${type}_${name}`),
                    one,
                ])),
                relations: {},
            });
            return recordId;
        };
        const live = async (type, id) => (await w.read(role_shared_world_js_1.NORA, type, id)).records.length;
        const first = await add('party', { number: 'C-601', name: 'Oak & Sons' });
        const save = async (who, surface, typed, record) => {
            const opened = await w.page(who, at(surface, record));
            strict_1.default.doesNotMatch(opened.html, /data-same-name/u, 'opening asks');
            const form = { ...(0, page_form_js_1.wholeFormWith)(opened.html, SAVE), ...typed };
            return { form, done: await w.page(who, at(surface), form) };
        };
        /** The same Save again, from the form that came back. */
        const again = (who, surface, html, typed = {}) => w.page(who, at(surface), { ...(0, page_form_js_1.wholeFormWith)(html, SAVE), ...typed });
        await t.test('by a tick it is always asked, once', async () => {
            const { form, done } = await save(role_shared_world_js_1.PRIYA, 'party_form', {
                [value('party_number')]: 'C-602',
                [value('party_name')]: 'OAK and sons, Inc.',
            });
            // "and" is a word of its own: another name. Nothing is asked.
            strict_1.default.equal(done.statusCode, 200);
            strict_1.default.equal(await live('party', form.recordId), 1);
            const second = await save(role_shared_world_js_1.PRIYA, 'party_form', {
                [value('party_number')]: 'C-603',
                [value('party_name')]: 'OAK & SONS Ltd.',
            });
            strict_1.default.equal(second.done.statusCode, 422);
            const words = (0, visible_text_js_1.pageText)(second.done.html);
            strict_1.default.match(words, FOUND);
            strict_1.default.match(words, /Oak & Sons \(C-601\)/u);
            strict_1.default.ok(second.done.html.includes(`record=${first}`));
            strict_1.default.equal(await live('party', second.form.recordId), 0);
            // Another name on the form that came back is asked about again.
            const other = await again(role_shared_world_js_1.PRIYA, 'party_form', second.done.html, {
                [value('party_name')]: 'oak &  sons',
            });
            strict_1.default.match((0, visible_text_js_1.pageText)(other.html), FOUND);
            const saved = await again(role_shared_world_js_1.PRIYA, 'party_form', other.html);
            strict_1.default.equal(saved.statusCode, 200, (0, visible_text_js_1.pageText)(saved.html).slice(-600));
            strict_1.default.equal(await live('party', (0, page_form_js_1.wholeFormWith)(other.html, SAVE).recordId), 1);
            // The same number is the same record too.
            const number = await save(role_shared_world_js_1.PRIYA, 'party_form', {
                [value('party_number')]: 'c 601',
                [value('party_name')]: 'Somebody Else',
            });
            strict_1.default.match((0, visible_text_js_1.pageText)(number.done.html), /Oak & Sons \(C-601\)/u);
        });
        await t.test('a correction asks only about another name', async () => {
            const added = await save(role_shared_world_js_1.PRIYA, 'party_form', {
                [value('party_number')]: 'C-610',
                [value('party_name')]: 'Birch Tools',
            });
            const id = added.form.recordId;
            const plain = await save(role_shared_world_js_1.PRIYA, 'party_form', { [value('party_contact_summary')]: '555 0100' }, id);
            strict_1.default.equal(plain.done.statusCode, 200);
            const renamed = await save(role_shared_world_js_1.PRIYA, 'party_form', { [value('party_name')]: 'Oak & Sons' }, id);
            strict_1.default.match((0, visible_text_js_1.pageText)(renamed.done.html), FOUND);
            const done = await again(role_shared_world_js_1.PRIYA, 'party_form', renamed.done.html);
            strict_1.default.equal(done.statusCode, 200, (0, visible_text_js_1.pageText)(done.html).slice(-600));
            // It is called that now: asked before, and not again.
            const later = await save(role_shared_world_js_1.PRIYA, 'party_form', { [value('party_contact_summary')]: '555 0101' }, id);
            strict_1.default.equal(later.done.statusCode, 200);
        });
        await t.test('everybody else: only where the form was given it', async () => {
            const typed = {
                [value('party_number')]: 'C-620',
                [value('party_name')]: 'Oak & Sons',
            };
            strict_1.default.equal((await save(role_shared_world_js_1.NORA, 'party_form', typed)).done.statusCode, 200);
            const insurer = await add('custom_insurer', {
                name: 'Harbour Mutual',
                phone: '1',
            });
            const theirs = {
                [value('custom_insurer_name')]: 'harbour-mutual',
                [value('custom_insurer_phone')]: '2',
            };
            const asked = await save(role_shared_world_js_1.NORA, 'custom_insurer_form', theirs);
            strict_1.default.equal(asked.done.statusCode, 422);
            strict_1.default.match((0, visible_text_js_1.pageText)(asked.done.html), FOUND);
            strict_1.default.ok(asked.done.html.includes(`record=${insurer}`));
            const done = await again(role_shared_world_js_1.NORA, 'custom_insurer_form', asked.done.html);
            strict_1.default.equal(done.statusCode, 200, (0, visible_text_js_1.pageText)(done.html).slice(-600));
            // In the company's own order of the form, the tick's part is the same.
            const hers = await w.page(role_shared_world_js_1.PRIYA, at('custom_insurer_form'));
            strict_1.default.match(hers.html, /data-layout-section/u);
            strict_1.default.match((0, visible_text_js_1.pageText)(hers.html), /For North Yard/u);
            strict_1.default.doesNotMatch((0, visible_text_js_1.pageText)(hers.html), /Region|Price list/u);
            // The form for an edit was not given it.
            strict_1.default.equal((await save(role_shared_world_js_1.NORA, 'custom_insurer_form', { [value('custom_insurer_name')]: 'Harbour Mutual' }, (0, page_form_js_1.wholeFormWith)(asked.done.html, SAVE).recordId)).done.statusCode, 200);
        });
        await t.test('what she may not open is not told', async () => {
            const answer = (who) => w.app.entry.run(who, (view) => w.app.recordMerges.sameName(view, {
                entityId: `${role_shared_world_js_1.NS}entity.custom_account`,
                recordId: (0, node_crypto_1.randomUUID)(),
                company: null,
                values: { [(0, role_shared_world_js_1.field)('custom_account_name')]: 'trade prices' },
            }));
            await add('custom_account', { name: 'Trade Prices' });
            strict_1.default.equal((await answer(role_shared_world_js_1.NORA)).status, 'found');
            strict_1.default.deepEqual(await answer(role_shared_world_js_1.PRIYA), { status: 'none' });
        });
        await t.test('a check that was not made says so', async () => {
            const url = '/?' + String(new URLSearchParams(at('party_form')));
            const slow = {
                ...w.gateways,
                recordMerges: {
                    sameName: () => Promise.resolve({ status: 'notMade' }),
                },
            };
            await w.app.entry.run(role_shared_world_js_1.PRIYA, async (view) => {
                const opened = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, slow);
                const form = {
                    ...(0, page_form_js_1.wholeFormWith)(opened.html, SAVE),
                    [value('party_number')]: 'C-630',
                    [value('party_name')]: 'Elm Works',
                };
                const unsaved = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, form, slow);
                strict_1.default.equal(unsaved.statusCode, 422);
                strict_1.default.match((0, visible_text_js_1.pageText)(unsaved.html), /could not be checked/u);
                const saved = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, (0, page_form_js_1.wholeFormWith)(unsaved.html, SAVE), slow);
                strict_1.default.equal(saved.statusCode, 200);
            });
        });
    }, {
        design: role_shared_design_js_1.sharedDesign,
        // The company put the question on the form of a new insurer.
        then: (authored) => [
            (0, index_js_1.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(authored, `${role_shared_world_js_1.NS}surface.custom_insurer_form`, 'create'), { action: 'askSameName' }),
        ],
        list: role_shared_design_js_1.sharedDesignList,
    });
});
