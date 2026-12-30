"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-841 (estimate 150 s)
/**
 * SCAN-1: codes on records, on PostgreSQL and over the page's own search. The
 * types are made up here (a kettle of one company, a shelf all companies
 * share, a broom without codes): the engine knows no type by name.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_code_actions_js_1 = require("../../packages/postgres-provider/src/record-code-actions.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const KETTLE = `${change_history_fixture_js_1.NS}:entity.custom_kettle`;
const SHELF = `${change_history_fixture_js_1.NS}:entity.custom_shelf`;
const BROOM = `${change_history_fixture_js_1.NS}:entity.custom_broom`;
const ITEM = `${change_history_fixture_js_1.NS}:entity.item`;
const type = (label, companyOwnership) => ({
    kind: 'addRecordType',
    label,
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
function release() {
    const authored = (0, change_history_fixture_js_1.authoredWith)([
        type('Kettle', 'entityOwned'),
        type('Shelf', 'tenantShared'),
        type('Broom', 'entityOwned'),
        { kind: 'declareRecordCodes', entity: KETTLE, codes: 'addAndMake' },
        { kind: 'declareRecordCodes', entity: SHELF, codes: 'add' },
        { kind: 'declareRecordCodes', entity: ITEM, codes: 'addAndMake' },
    ]);
    authored.package = (0, change_history_fixture_js_1.baseAuthored)().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('a code names one record, for whoever may open it', async (t) => {
    await (0, change_history_world_js_1.withHistoryWorld)(async (w) => {
        const { app, pool, invoke } = w.f;
        const scope = w.f.scope;
        const codes = app.runtime.recordCodes;
        const refused = (reason) => (error) => error.reason === reason;
        const make = async (kind, name, company = scope) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await invoke(`custom_${kind}_create`, {
                recordId,
                ...(kind === 'shelf' ? {} : { legalEntityId: company }),
                values: { [`${change_history_fixture_js_1.NS}:field.custom_${kind}_name`]: name },
                relations: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return { entityId: `${change_history_fixture_js_1.NS}:entity.custom_${kind}`, recordId };
        };
        const second = (0, node_crypto_1.randomUUID)();
        const made = await invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
                [`${change_history_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                [`${change_history_fixture_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                [`${change_history_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${change_history_fixture_js_1.NS}:field.legal_entity_status`]: `${change_history_fixture_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        const red = await make('kettle', 'Red kettle');
        const blue = await make('kettle', 'Blue kettle');
        const shelf = await make('shelf', 'Top shelf');
        const add = (record, code, actor = 'manager', company = scope) => w.as(actor, (view) => codes.add(view, company, record, code));
        const find = async (code, actor = 'manager', company = scope) => w.as(actor, async (view) => {
            const [one, ...more] = await codes.find(view, company, code);
            strict_1.default.deepEqual(more, []);
            return one?.recordId ?? null;
        });
        const listed = (record, actor = 'manager') => w.as(actor, async (view) => (await codes.codesOf(view, scope, record))?.codes ?? null);
        /** A function of the database as this person, past the application. */
        const asked = (actor, text, values) => w.as(actor, async (view) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                for (const [name, value] of [
                    ['north_star.tenant_id', app.runtime.identity.tenantId],
                    ['north_star.environment_id', app.runtime.identity.environmentId],
                    ['north_star.principal_id', view.principalId],
                ])
                    await client.query('SELECT set_config($1,$2,true)', [name, value]);
                return (await client.query(text, [...values])).rows;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        });
        const EDIT_KETTLE = `${change_history_fixture_js_1.NS}:permission.custom_kettle_update`;
        const EDIT_SHELF = `${change_history_fixture_js_1.NS}:permission.custom_shelf_update`;
        let scan;
        await t.test('put on, found in any spelling, and on once', async () => {
            await add(red, ' kt-100 ');
            await add(red, 'KT-100');
            strict_1.default.equal((await listed(red))?.length, 1);
            strict_1.default.equal(await find('Kt-100'), red.recordId);
            strict_1.default.equal(await find('KT100'), null);
            // The bars of a UPC, as two scanners read them.
            await add(shelf, '012345678905');
            strict_1.default.equal(await find('0012345678905'), shelf.recordId);
            await strict_1.default.rejects(add(blue, 'kt-100'), refused('taken'));
            await strict_1.default.rejects(add(blue, 'a b'), refused('tooShort'));
            // The number another record already has: a scan would have to ask.
            await strict_1.default.rejects(add(blue, 'second'), refused('numberOf'));
            await strict_1.default.rejects(add(blue, 'x'.repeat(121)), refused('tooLong'));
        });
        await t.test('scanned on any page, it opens the record', async () => {
            const get = (path) => fetch(app.baseUrl + path, {
                headers: {
                    cookie: 'northstar-demo-actor=manager',
                    'sec-fetch-site': 'same-origin',
                },
                redirect: 'manual',
            });
            const page = await get(`/?${new URLSearchParams({
                surface: `${change_history_fixture_js_1.NS}:surface.custom_broom_list`,
                [`${change_history_fixture_js_1.NS}:parameter.custom_broom_list_legal_entity_scope`]: scope,
            }).toString()}`);
            const start = await page.text();
            strict_1.default.equal(page.status, 200, (0, file_import_world_js_1.said)(start).slice(0, 2_000));
            const form = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(start)?.[0];
            strict_1.default.ok(form, 'the page has no search');
            const inputs = [
                ...form.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/gu),
            ].map(([, name, value]) => [name, value]);
            scan = (code) => get(`/?${new URLSearchParams([...inputs, ['scan', code]]).toString()}`);
            const opened = await scan('kt-100');
            strict_1.default.equal(opened.status, 303);
            const at = opened.headers.get('location');
            strict_1.default.equal(new URL(at, app.baseUrl).searchParams.get('record'), red.recordId);
            strict_1.default.match((0, file_import_world_js_1.said)(await (await get(at)).text()), /Red kettle/u);
            const unknown = await scan('NOBODY-HAS-THIS');
            strict_1.default.equal(unknown.status, 422);
            strict_1.default.match(await unknown.text(), /data-message="SCAN_NO_MATCH"/u);
        });
        await t.test('made here only where the design says so', async () => {
            const code = await w.as('manager', (view) => codes.make(view, scope, blue));
            strict_1.default.match(code, /^[0-9A-HJKMNP-TV-Z]{10}$/u);
            strict_1.default.equal(await find(code), blue.recordId);
            await strict_1.default.rejects(w.as('manager', (view) => codes.make(view, scope, shelf)), refused('notMadeHere'));
            const broom = await make('broom', 'Old broom');
            strict_1.default.equal(broom.entityId, BROOM);
            await strict_1.default.rejects(add(broom, 'BR-1'), refused('notFound'));
            strict_1.default.equal(await listed(broom), null);
        });
        await t.test('taken off, it is free, and its history stays', async () => {
            const [on] = (await listed(red));
            const off = () => w.as('manager', (view) => codes.takeOff(view, scope, red, on.codeId));
            strict_1.default.equal(await off(), true);
            strict_1.default.equal(await off(), false);
            strict_1.default.equal(await find('KT-100'), null);
            await add(blue, 'KT-100');
            strict_1.default.equal(await find('KT-100'), blue.recordId);
            const history = (await listed(red));
            strict_1.default.equal(history.length, 1);
            strict_1.default.ok(history[0].removedAt);
        });
        await t.test('each company has codes of its own', async () => {
            const theirs = await make('kettle', 'Their kettle', second);
            await add(theirs, 'KT-100', 'manager', second);
            strict_1.default.equal(await find('KT-100', 'manager', second), theirs.recordId);
            strict_1.default.equal(await find('KT-100'), blue.recordId);
            // A shared record is compared with shared records only: the answer never
            // tells that some company has the code. There a scan then asks which.
            await add(shelf, 'KT-100');
            const both = await w.as('manager', (view) => codes.find(view, second, 'KT-100'));
            strict_1.default.deepEqual(both.map((one) => one.recordId).toSorted(), [theirs.recordId, shelf.recordId].toSorted());
            const asked = await scan('KT-100');
            strict_1.default.equal(asked.status, 422);
            const which = await asked.text();
            strict_1.default.match(which, /data-message="SCAN_SEVERAL"/u);
            strict_1.default.match(which, /Blue kettle<\/a>/u);
            strict_1.default.match(which, /Top shelf<\/a>/u);
            strict_1.default.doesNotMatch(which, /Their kettle/u);
            const [, forAll] = (await listed(shelf));
            await w.as('manager', (view) => codes.takeOff(view, scope, shelf, forAll.codeId));
            strict_1.default.equal(await find('012345678905', 'manager', second), shelf.recordId);
            // Named with the other company, a record is not there.
            await strict_1.default.rejects(add(theirs, 'KT-200', 'manager', scope), refused('notFound'));
        });
        await t.test('moved: off there and on here, or neither', async (at) => {
            const green = await make('kettle', 'Green kettle');
            const low = await make('shelf', 'Low shelf');
            const theirs = await make('kettle', 'Their second kettle', second);
            const form = (0, node_crypto_1.randomUUID)();
            await add(green, 'KT-400');
            const live = async (record) => (await listed(record)).filter(({ removedAt }) => !removedAt);
            const [one] = await live(green);
            const move = (to, actor = 'manager', key = form) => w.as(actor, (view) => codes.move(view, scope, green, one.codeId, to, key));
            // Who may edit kettles and no shelf does not put a code on a shelf.
            const buyer = await w.rolesFor('buyer');
            await buyer({ company: null, without: ['custom_shelf_update'] });
            await strict_1.default.rejects(move(low, 'buyer'), refused('notAllowed'));
            const byHand = (actor, company, to) => asked(actor, 'SELECT platform.record_code_move($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)', [
                EDIT_KETTLE,
                KETTLE,
                scope,
                green.recordId,
                one.codeId,
                to.entityId === SHELF ? EDIT_SHELF : EDIT_KETTLE,
                to.entityId,
                to.entityId === SHELF ? null : company,
                to.recordId,
            ]);
            await strict_1.default.rejects(byHand('buyer', scope, low), /recordCode\.notAllowed/u);
            // A code never goes from one company to another, whoever asks.
            await strict_1.default.rejects(move(theirs), refused('notFound'));
            await strict_1.default.rejects(byHand('manager', second, theirs), /recordCode\.notAllowed/u);
            strict_1.default.equal(await find('KT-400'), green.recordId);
            await at.test('a record answer that could not have been offered is refused', async () => {
                const engine = (0, record_code_actions_js_1.recordCodeEngines)({
                    codes,
                    queryGateway: app.runtime.queryGateway,
                }).find(({ kind }) => kind === 'moveCode');
                const answered = (to, actor = 'manager') => w.as(actor, (view) => engine.read(view, { ...green, company: scope, rowId: one.codeId }, { to }, { filled: true, search: {} }));
                // One that is not there, one of another company, itself, and one of
                // a type whose codes this person may not change.
                for (const [to, reason, actor] of [
                    [(0, node_crypto_1.randomUUID)(), 'notTo'],
                    [theirs.recordId, 'notTo'],
                    [green.recordId, 'same'],
                    [low.recordId, 'notTo', 'buyer'],
                ]) {
                    const read = await answered(to, actor);
                    strict_1.default.equal(read.kind, 'refused', JSON.stringify(read));
                    strict_1.default.equal(read.reason, reason);
                }
                strict_1.default.equal((await answered(low.recordId)).kind, 'review');
                strict_1.default.equal(await find('KT-400'), green.recordId);
            });
            // On a shelf already, it stays where it is on the kettle too.
            await add(theirs, 'KT-400', 'manager', second);
            await move(low);
            strict_1.default.deepEqual(await live(green), []);
            strict_1.default.equal((await live(low))[0].code, 'KT-400');
            await strict_1.default.rejects(move(blue, 'manager', (0, node_crypto_1.randomUUID)()), refused('gone'));
            // Where a code was before is told of this company and shared records only.
            const [off] = (await w.as('manager', (view) => codes.codesOf(view, second, theirs))).codes;
            await w.as('manager', (view) => codes.takeOff(view, second, theirs, off.codeId));
            const [now] = await live(low);
            await w.as('manager', (view) => codes.takeOff(view, scope, low, now.codeId));
            const before = async (record, company) => (await w.as('manager', (view) => codes.standing(view, company, record, 'KT-400'))).was?.recordId;
            strict_1.default.equal(await before(blue, scope), low.recordId);
            const [last] = await asked('manager', 'SELECT * FROM platform.record_code_standing($1,$2,$3,$4,NULL,$5)', [EDIT_KETTLE, KETTLE, scope, blue.recordId, 'KT-400']);
            strict_1.default.equal(last.was_record, low.recordId);
            const other = await make('kettle', 'Their third kettle', second);
            await add(other, 'KT-500', 'manager', second);
            const [on] = (await w.as('manager', (view) => codes.codesOf(view, second, other))).codes;
            await w.as('manager', (view) => codes.takeOff(view, second, other, on.codeId));
            const [unheard] = await asked('manager', 'SELECT * FROM platform.record_code_standing($1,$2,$3,$4,NULL,$5)', [EDIT_KETTLE, KETTLE, scope, blue.recordId, 'KT-500']);
            strict_1.default.equal(unheard.standing, 'free');
            strict_1.default.equal(unheard.was_record, null);
            // Asked again, the form says what it did, to nobody else.
            const did = (actor) => w.as(actor, (view) => codes.did(view, form));
            strict_1.default.deepEqual((await did('manager')).map(({ recordId, added }) => [recordId, added]), [
                [green.recordId, false],
                [low.recordId, true],
            ]);
            strict_1.default.deepEqual(await did('buyer'), []);
        });
        await t.test('a shared record and an own one at the same moment: the later waits, and is refused', async () => {
            const kettle = await make('kettle', 'Kettle at once');
            const rack = await make('shelf', 'Shelf at once');
            /** A press that is open until it is let go. */
            const press = async (record, permission) => {
                const client = await pool.connect();
                await client.query('BEGIN');
                for (const [name, value] of [
                    ['north_star.tenant_id', app.runtime.identity.tenantId],
                    ['north_star.environment_id', app.runtime.identity.environmentId],
                    ['north_star.principal_id', w.principals.manager],
                ])
                    await client.query('SELECT set_config($1,$2,true)', [name, value]);
                return {
                    add: () => client
                        .query('SELECT platform.record_code_add($1,$2,$3,$4,NULL,$5,NULL)', [
                        permission,
                        record.entityId,
                        record.entityId === SHELF ? null : scope,
                        record.recordId,
                        'KT-600',
                    ])
                        .then(() => 'added', (error) => error.message),
                    end: async (how) => {
                        await client.query(how);
                        client.release();
                    },
                };
            };
            const shared = await press(rack, EDIT_SHELF);
            const own = await press(kettle, EDIT_KETTLE);
            strict_1.default.equal(await shared.add(), 'added');
            let answer = null;
            const later = own.add().then((said) => (answer = said));
            await new Promise((resolve) => setTimeout(resolve, 300));
            strict_1.default.equal(answer, null, 'the later press did not wait');
            await shared.end('COMMIT');
            strict_1.default.equal(await later, 'recordCode.taken');
            await own.end('ROLLBACK');
            strict_1.default.equal(await find('KT-600'), rack.recordId);
            // The other way round no shared record is told what a company has:
            // both keep it, and a scan in that company asks which.
            await add(kettle, 'KT-601');
            await add(rack, 'KT-601');
            const both = await w.as('manager', (view) => codes.find(view, scope, 'KT-601'));
            strict_1.default.equal(both.length, 2);
        });
        await t.test('a removed record keeps its code, takes no other, and gives it away', async () => {
            const old = await make('kettle', 'Old kettle');
            const kept = await make('kettle', 'Kept kettle');
            await add(old, 'KT-700');
            await w.archive('custom_kettle', { recordId: old.recordId, revision: 1 }, 'manager');
            strict_1.default.equal(await find('KT-700'), old.recordId);
            await strict_1.default.rejects(add(kept, 'KT-700'), refused('taken'));
            await strict_1.default.rejects(add(old, 'KT-701'), refused('removed'));
            await strict_1.default.rejects(w.as('manager', (view) => codes.make(view, scope, old)), refused('removed'));
            await add(kept, 'KT-702');
            const [there] = (await listed(kept));
            await strict_1.default.rejects(w.as('manager', (view) => codes.move(view, scope, kept, there.codeId, old)), refused('removed'));
            const [on] = (await listed(old));
            await w.as('manager', (view) => codes.move(view, scope, old, on.codeId, kept));
            strict_1.default.equal(await find('KT-700'), kept.recordId);
        });
        await t.test('a tag of the last of 22 companies opens its record; an unknown one says where it was looked for', async () => {
            let last = '';
            for (let at = 0; at < 20; at += 1) {
                last = (0, node_crypto_1.randomUUID)();
                const opened = await invoke('legal_entity_create', {
                    recordId: last,
                    relations: {},
                    values: {
                        [`${change_history_fixture_js_1.NS}:field.legal_entity_name`]: `Works ${String(at)}`,
                        [`${change_history_fixture_js_1.NS}:field.legal_entity_code`]: `ZZ-${String(at)}`,
                        [`${change_history_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${change_history_fixture_js_1.NS}:field.legal_entity_status`]: `${change_history_fixture_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(opened.outcome, 'succeeded');
            }
            const far = await make('kettle', 'Far kettle', last);
            await add(far, 'FAR-1', 'manager', last);
            const tag = (code) => fetch(`${w.f.app.baseUrl}/?code=${code}`, {
                headers: { cookie: 'northstar-demo-actor=manager' },
                redirect: 'manual',
            });
            const found = await tag('FAR-1');
            strict_1.default.equal(found.status, 303);
            strict_1.default.ok(found.headers.get('location').includes(far.recordId));
            const none = await tag('NOBODY-9');
            strict_1.default.equal(none.status, 404);
            strict_1.default.match((0, file_import_world_js_1.said)(await none.text()), /Codes were looked for in all your companies, and numbers in 20 of the 22/u);
        });
        const buyer = await w.rolesFor('buyer');
        // Made while the manager still has every right.
        const frame = { entityId: ITEM, recordId: (0, node_crypto_1.randomUUID)() };
        const framed = await invoke('item_create', {
            recordId: frame.recordId,
            relations: {},
            values: {
                [`${change_history_fixture_js_1.NS}:field.item_sku`]: 'FRAME',
                [`${change_history_fixture_js_1.NS}:field.item_name`]: 'Frame',
                [`${change_history_fixture_js_1.NS}:field.item_base_unit`]: 'EA',
            },
        });
        strict_1.default.equal(framed.outcome, 'succeeded', JSON.stringify(framed));
        await t.test('a batch of a shared item is told only to who sees stock in its company', async () => {
            const item = { entityId: ITEM, recordId: (0, node_crypto_1.randomUUID)() };
            const made = await invoke('item_create', {
                recordId: item.recordId,
                relations: {},
                values: {
                    [`${change_history_fixture_js_1.NS}:field.item_sku`]: 'OIL',
                    [`${change_history_fixture_js_1.NS}:field.item_name`]: 'Lamp oil',
                    [`${change_history_fixture_js_1.NS}:field.item_base_unit`]: 'EA',
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            await add({ ...item, trackingNumber: 'O-1' }, 'BATCH-ONE');
            await add({ ...item, trackingNumber: 'O-9' }, 'BATCH-NINE', 'manager', second);
            const told = (code, actor, company) => w.as(actor, (view) => codes.find(view, company, code));
            const everywhere = { company: null, only: ['item_read'] };
            await buyer(everywhere, { company: scope });
            strict_1.default.deepEqual(await told('BATCH-ONE', 'buyer', scope), [
                { ...item, trackingNumber: 'O-1' },
            ]);
            // The item is everybody's. That the other company has a batch of it is
            // not told, whichever company the page is asked for.
            strict_1.default.deepEqual(await told('BATCH-NINE', 'buyer', scope), []);
            strict_1.default.deepEqual(await told('BATCH-NINE', 'buyer', second), []);
            strict_1.default.deepEqual(await told('BATCH-NINE', 'manager', second), [
                { ...item, trackingNumber: 'O-9' },
            ]);
            // Nor to who reads items here and not what came and went.
            await buyer(everywhere, {
                company: scope,
                without: ['inventory_movement_read'],
            });
            strict_1.default.deepEqual(await told('BATCH-ONE', 'buyer', scope), []);
            strict_1.default.deepEqual(await listed(item, 'buyer'), []);
            strict_1.default.equal((await listed(item)).length, 1);
        });
        await t.test('of 201 units with a code each comes off, and who sees no stock reads of none', async () => {
            const units = Array.from({ length: 201 }, (_, at) => at + 1);
            for (let at = 0; at < units.length; at += 8)
                await Promise.all(units
                    .slice(at, at + 8)
                    .map((unit) => add({ ...frame, trackingNumber: `SF-${String(unit)}` }, `STICKER-${String(unit).padStart(3, '0')}`)));
            await add({ ...frame, trackingNumber: 'SF-900' }, 'WRONG-ONE');
            await add(frame, 'OWN-LAST');
            const page = (actor, only) => w.as(actor, async (view) => (await codes.codesOf(view, scope, frame, only)));
            // Its own code stands first, whenever it was put on.
            const all = await page('manager');
            strict_1.default.equal(all.codes[0].code, 'OWN-LAST');
            strict_1.default.equal(all.codes.length, 200);
            strict_1.default.equal(all.more, true);
            // One that is not listed is found by what stands on it, and by its unit.
            strict_1.default.ok(!all.codes.some(({ code }) => code === 'WRONG-ONE'));
            for (const looked of ['wrong-one', 'sf-900']) {
                const found = await page('manager', { looked });
                strict_1.default.deepEqual(found.codes.map(({ code }) => code), ['WRONG-ONE']);
                strict_1.default.equal(found.more, false);
            }
            // The very one comes before those that only begin like it.
            strict_1.default.equal((await page('manager', { looked: 'SF-20' })).codes[0].trackingNumber, 'SF-20');
            // The button takes off the one it stands for, listed or not.
            const engine = (0, record_code_actions_js_1.recordCodeEngines)({
                codes,
                queryGateway: app.runtime.queryGateway,
            }).find(({ kind }) => kind === 'takeOffCode');
            for (const looked of ['WRONG-ONE', 'OWN-LAST']) {
                const { codeId } = (await page('manager', { looked })).codes[0];
                await w.as('manager', async (view) => {
                    const review = await engine.read(view, { ...frame, company: scope, rowId: codeId }, {}, { filled: true, search: {} });
                    strict_1.default.ok(review.kind === 'review', JSON.stringify(review));
                    const done = await review.run({
                        requestKey: (0, node_crypto_1.randomUUID)(),
                    });
                    strict_1.default.equal(done.kind, 'done', JSON.stringify(done));
                });
                strict_1.default.equal(await find(looked), null);
            }
            const everywhere = { company: null, only: ['item_read'] };
            await buyer(everywhere, {
                company: scope,
                without: ['inventory_movement_read'],
            });
            const { zone: _zone, ...told } = await page('buyer');
            void _zone;
            strict_1.default.deepEqual({ ...told, codes: told.codes.map(({ code }) => code) }, { codes: ['OWN-LAST'], more: false, numbers: false });
            strict_1.default.deepEqual((await page('buyer', { looked: 'SF-1' })).codes, []);
            strict_1.default.deepEqual((await page('buyer', { codeId: all.codes[1].codeId })).codes, []);
            await buyer(everywhere, { company: scope });
            strict_1.default.equal((await page('buyer')).more, true);
        });
        await t.test('a code gives nobody a right', async () => {
            await buyer({ company: scope, without: ['custom_kettle_update'] });
            strict_1.default.equal(await find('KT-100', 'buyer'), blue.recordId);
            await strict_1.default.rejects(add(blue, 'KT-300', 'buyer'), refused('notAllowed'));
            // The database asks for itself, whatever the application says.
            const [live] = (await listed(blue));
            const asks = [
                [
                    'record_code_add($1,$2,$3,$4,NULL,$5,NULL)',
                    [EDIT_KETTLE, KETTLE, scope, blue.recordId, 'KT-300'],
                ],
                [
                    'record_code_make($1,$2,$3,$4,NULL,NULL)',
                    [EDIT_KETTLE, KETTLE, scope, blue.recordId],
                ],
                [
                    'record_code_remove($1,$2,$3,$4,$5,NULL)',
                    [EDIT_KETTLE, KETTLE, scope, blue.recordId, live.codeId],
                ],
                [
                    'record_code_standing($1,$2,$3,$4,NULL,$5)',
                    [EDIT_KETTLE, KETTLE, scope, blue.recordId, 'KT-300'],
                ],
            ];
            for (const [call, values] of asks) {
                await strict_1.default.rejects(asked('buyer', `SELECT platform.${call}`, values), /recordCode\.notAllowed/u, call);
                // The same call by somebody who may is answered.
                await asked('manager', `SELECT platform.${call}`, values);
            }
            const codesOf = (actor) => asked(actor, 'SELECT * FROM platform.record_codes_of($1,$2,$3,$4,NULL,true,NULL,NULL)', [`${change_history_fixture_js_1.NS}:permission.custom_kettle_read`, KETTLE, scope, blue.recordId]);
            strict_1.default.ok((await codesOf('buyer')).length);
            await buyer({
                company: scope,
                without: ['custom_kettle_update', 'custom_kettle_read'],
            });
            strict_1.default.deepEqual(await codesOf('buyer'), []);
            // Hidden and unknown are one answer.
            strict_1.default.equal(await find('KT-100', 'buyer'), null);
            strict_1.default.equal(await find('NOBODY-HAS-THIS', 'buyer'), null);
            await strict_1.default.rejects(listed(blue, 'buyer'), refused('notFound'));
        });
    }, release());
});
