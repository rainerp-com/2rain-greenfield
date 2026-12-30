"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-692 (estimate 130 s)
/**
 * ROLE-SHARED-2, slice 2: the ordinary form and the Tasks of a record every
 * company shares, pressed by a role's tick for the company they name: on
 * contacts, and on shared lists a company made itself, which no code names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const find_source_js_1 = require("../../packages/canonical-model/src/find-source.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const page_form_js_1 = require("../helpers/page-form.js");
const role_shared_design_js_1 = require("../helpers/role-shared-design.js");
const role_shared_world_js_1 = require("../helpers/role-shared-world.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const RIGHTS = [
    'legal_entity_read',
    'custom_order_create',
    'custom_order_read',
    'custom_order_update',
];
const TICKS = ['addParties', 'customers'];
const SAVE = 'id="surface-record-form"';
const at = (surface, record) => ({
    surface: `${role_shared_world_js_1.NS}surface.${surface}`,
    ...(record && { record }),
});
const value = (local) => `value:${(0, role_shared_world_js_1.field)(local)}`;
const SAVES = /<button [^>]*data-record-form-save/u;
const ELSEWHERE = /another company uses it or nobody uses it yet/u;
(0, node_test_1.default)('a tick presses the ordinary form of a shared record', async (t) => {
    await (0, role_shared_world_js_1.withRoleSharedWorld)('role-shared-form', async (w) => {
        const north = await w.company('North Yard');
        const south = await w.company('South Yard');
        const stored = async (type, id) => (await w.read(role_shared_world_js_1.NORA, type, id)).records[0];
        const pressedFor = async (id) => (await w.pool.query(`SELECT DISTINCT i.policy_inputs#>>'{legalEntityId,value}' AS company
               FROM platform.trust_business_change_documents d
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
              WHERE (d.tenant_id,d.environment_id,d.record_id)=($1,$2,$3)`, [...w.scope, id])).rows.map(({ company }) => company);
        /** Opens a form, types into it and saves it; the answer. */
        const save = async (surface, typed, record) => {
            const opened = await w.page(role_shared_world_js_1.PRIYA, at(surface, record));
            const form = { ...(0, page_form_js_1.wholeFormWith)(opened.html, SAVE), ...typed };
            const done = await w.page(role_shared_world_js_1.PRIYA, at(surface), form);
            return { ...done, text: (0, visible_text_js_1.pageText)(done.html), id: form.recordId };
        };
        /** A Task of a record's page, opened, typed and confirmed. */
        const task = async (surface, record, action, typed) => {
            const page = at(surface, record);
            const opened = await w.page(role_shared_world_js_1.PRIYA, page, {
                compositionAction: `${role_shared_world_js_1.NS}action.${action}`,
            });
            if (!opened.html.includes('name="taskToken"'))
                return { opened: opened.html, done: null };
            const form = {
                ...(0, page_form_js_1.formWith)(opened.html, 'name="taskToken"'),
                ...typed,
            };
            let done = await w.page(role_shared_world_js_1.PRIYA, page, { ...form, taskStage: 'prepare' });
            if (done.html.includes('name="preparedId"'))
                done = await w.page(role_shared_world_js_1.PRIYA, page, {
                    ...(0, page_form_js_1.formWith)(done.html, 'name="preparedId"'),
                    taskStage: 'confirm',
                });
            return { opened: opened.html, done: done.html };
        };
        const order = (company, customer) => w.ok('custom_order_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: company,
            values: { [(0, role_shared_world_js_1.field)('custom_order_name')]: 'Order 1' },
            relations: { [`${role_shared_world_js_1.NS}relation.custom_order_customer`]: customer },
        });
        let role = await w.giveRole(north, RIGHTS, TICKS);
        let ruben = '';
        await t.test('she adds a contact with the form of the list', async () => {
            const list = await w.page(role_shared_world_js_1.PRIYA, at('party_list'));
            strict_1.default.match(list.html, /surface\.party_form/u);
            const opened = await w.page(role_shared_world_js_1.PRIYA, at('party_form'));
            const words = (0, visible_text_js_1.pageText)(opened.html);
            strict_1.default.match(words, /For North Yard/u);
            strict_1.default.doesNotMatch(words, /South Yard/u);
            for (const absent of [
                'party_credit_limit',
                'party_credit_hold',
                'party_payment_terms',
                'party_default_currency',
                'party_default_tax_code_id',
                'party_default_salesperson_party_id',
                'custom_party_region',
                'custom_party_price_list',
            ])
                strict_1.default.ok(!opened.html.includes(absent), absent);
            const done = await save('party_form', {
                [value('party_number')]: 'C-501',
                [value('party_name')]: 'Ruben Oak',
                // Typed into the address of the form, not on it: it changes nothing.
                [value('party_credit_limit')]: '9000',
            });
            strict_1.default.equal(done.statusCode, 200, done.text.slice(-600));
            ruben = done.id;
            const { values } = await stored('party', ruben);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_name')], 'Ruben Oak');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_credit_limit')] ?? null, null);
            strict_1.default.deepEqual(await pressedFor(ruben), [north]);
            // It goes on at the page of the new contact.
            strict_1.default.match(done.html, /action\.party_add_role/u);
        });
        await t.test('of the Tasks only what the tick may write', async () => {
            const page = (await w.page(role_shared_world_js_1.PRIYA, at('party_detail', ruben))).html;
            for (const [action, there] of [
                ['party_add_role', true],
                ['party_add_address', true],
                ['party_set_credit_limit', false],
                ['party_hold_credit', false],
                ['party_release_credit', false],
                ['party_set_salesperson', false],
                ['party_set_tax_code', false],
                ['party_set_defaults', false],
                ['party_default_address', false],
            ])
                strict_1.default.equal(page.includes(`action.${action}"`), there, action);
            const input = (name) => `${role_shared_world_js_1.NS}input.party_${name}`;
            const kind = (name) => ({
                [input('role_kind')]: `${role_shared_world_js_1.NS}option.${name}`,
            });
            // Opened by its name all the same: refused.
            for (const action of ['party_hold_credit', 'party_set_tax_code'])
                strict_1.default.equal((await task('party_detail', ruben, action, {})).done, null);
            const roles = async () => (await w.pool.query(`SELECT count(*)::text AS n FROM platform.trust_business_change_documents
                WHERE (tenant_id,environment_id)=($1,$2) AND record_type LIKE '%:entity.party_role'`, w.scope)).rows[0].n;
            const before = await roles();
            const worker = await task('party_detail', ruben, 'party_add_role', kind('worker'));
            strict_1.default.match((0, visible_text_js_1.pageText)(worker.opened), /For North Yard/u);
            strict_1.default.match(worker.opened, /option\.customer"/u);
            strict_1.default.doesNotMatch(worker.opened, /option\.(?:worker|salesperson)"/u);
            strict_1.default.equal(await roles(), before);
            await task('party_detail', ruben, 'party_add_role', kind('customer'));
            strict_1.default.equal(Number(await roles()), Number(before) + 1);
            const address = await task('party_detail', ruben, 'party_add_address', Object.fromEntries(Object.entries({
                label: 'Yard',
                street: '4 Mill Road',
                city: 'Calder',
                postal_code: 'A1A 1A1',
                country: 'Canada',
            }).map(([name, given]) => [input(`address_${name}`), given])));
            strict_1.default.match((0, visible_text_js_1.pageText)(address.done), /4 Mill Road/u);
        });
        await t.test('a correction leaves what is absent as it was', async () => {
            await order(north, ruben);
            const account = (0, node_crypto_1.randomUUID)();
            await w.ok('custom_account_create', {
                recordId: account,
                values: { [(0, role_shared_world_js_1.field)('custom_account_name')]: 'Trade prices' },
                relations: {},
            });
            await w.ok('party_update', {
                recordId: ruben,
                expectedRevision: (await stored('party', ruben)).revision,
                patch: {
                    [(0, role_shared_world_js_1.field)('custom_party_region')]: 'Coast',
                    [(0, role_shared_world_js_1.field)('party_credit_limit')]: '2500',
                },
            });
            const edit = await w.page(role_shared_world_js_1.PRIYA, at('party_form', ruben));
            for (const hidden of ['Coast', '2500', 'Trade prices'])
                strict_1.default.ok(!(0, visible_text_js_1.pageText)(edit.html).includes(hidden), hidden);
            const done = await save('party_form', {
                [value('party_name')]: 'Ruben Oakes',
                [value('custom_party_region')]: 'Inland',
            }, ruben);
            strict_1.default.equal(done.statusCode, 200, done.text.slice(-600));
            const { values } = await stored('party', ruben);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_name')], 'Ruben Oakes');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('custom_party_region')], 'Coast');
            strict_1.default.match(String(values[(0, role_shared_world_js_1.field)('party_credit_limit')]), /^2500/u);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_number')], 'C-501');
        });
        await t.test('used by the other company: said before anybody types', async () => {
            const before = await w.page(role_shared_world_js_1.PRIYA, at('party_form', ruben));
            const open = (0, page_form_js_1.formWith)(before.html, SAVE);
            await order(south, ruben);
            const edit = await w.page(role_shared_world_js_1.PRIYA, at('party_form', ruben));
            strict_1.default.match((0, visible_text_js_1.pageText)(edit.html), ELSEWHERE);
            strict_1.default.doesNotMatch(edit.html, SAVES);
            // The form that was open already.
            const late = await w.page(role_shared_world_js_1.PRIYA, at('party_form'), {
                ...open,
                [value('party_name')]: 'Changed for both',
            });
            strict_1.default.equal(late.statusCode, 422);
            strict_1.default.match((0, visible_text_js_1.pageText)(late.html), ELSEWHERE);
            strict_1.default.equal((await stored('party', ruben)).values[(0, role_shared_world_js_1.field)('party_name')], 'Ruben Oakes');
        });
        await t.test('with two companies she says for which', async () => {
            await w.giveRole(south, RIGHTS, TICKS, true);
            const opened = await w.page(role_shared_world_js_1.PRIYA, at('party_form'));
            const [part] = /<select name="pressCompany"[\s\S]*?<\/select>/u.exec(opened.html);
            strict_1.default.match((0, visible_text_js_1.pageText)(part), /^\s*Choose (?:North Yard South Yard|South Yard North Yard)\s*$/u);
            strict_1.default.doesNotMatch(part, / selected/u);
            const typed = {
                [value('party_number')]: 'C-502',
                [value('party_name')]: 'Southern Tile',
            };
            const unsaid = await save('party_form', { ...typed, pressCompany: '' });
            strict_1.default.equal(unsaid.statusCode, 422);
            strict_1.default.match(unsaid.text, /Choose for which company this is/u);
            strict_1.default.match(unsaid.html, /value="Southern Tile"/u);
            for (const other of [(0, node_crypto_1.randomUUID)(), 'x'])
                strict_1.default.equal((await save('party_form', { ...typed, pressCompany: other }))
                    .statusCode, 422);
            const said = await save('party_form', {
                ...typed,
                pressCompany: south,
            });
            strict_1.default.equal(said.statusCode, 200, said.text.slice(-600));
            strict_1.default.deepEqual(await pressedFor(said.id), [south]);
            // North did not add it: only South is left to say.
            const edit = await w.page(role_shared_world_js_1.PRIYA, at('party_form', said.id));
            strict_1.default.match((0, visible_text_js_1.pageText)(edit.html), /For South Yard/u);
            // Who does not see what the companies are called cannot say for which:
            // the form says so, and no Task is there.
            await w.giveRole(north, ['custom_order_read'], TICKS);
            await w.giveRole(south, ['custom_order_read'], TICKS, true);
            const blind = await w.page(role_shared_world_js_1.PRIYA, at('party_form'));
            strict_1.default.match((0, visible_text_js_1.pageText)(blind.html), /does not see what they are called/u);
            strict_1.default.doesNotMatch(blind.html, SAVES);
            strict_1.default.doesNotMatch((await w.page(role_shared_world_js_1.PRIYA, at('party_detail', said.id))).html, /action\.party_add_role"/u);
            await w.giveRole(north, RIGHTS, TICKS);
            await w.giveRole(south, RIGHTS, TICKS, true);
            // A Task asks the same, as a choice of its own.
            const kind = {
                [`${role_shared_world_js_1.NS}input.party_role_kind`]: `${role_shared_world_js_1.NS}option.supplier`,
            };
            const asked = await task('party_detail', said.id, 'party_add_role', kind);
            strict_1.default.match((0, visible_text_js_1.pageText)(asked.opened), /For which company\?/u);
            strict_1.default.deepEqual((await stored('party', said.id)).revision, 1, 'nothing is written yet');
            const chosen = await task('party_detail', said.id, 'party_add_role', {
                ...kind,
                pressCompany: south,
            });
            strict_1.default.match((0, visible_text_js_1.pageText)(chosen.done), /Supplier/u);
        });
        await t.test('a shared list the company made itself', async () => {
            role = await w.giveRole(north, RIGHTS, TICKS);
            await w.alsoReads([
                'custom_insurer',
                'custom_underwriter',
                'custom_underwriter_lines',
                'custom_adjuster',
            ]);
            const claim = (company, insurer) => w.ok('custom_claim_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: { [(0, role_shared_world_js_1.field)('custom_claim_name')]: 'Broken window' },
                relations: { [`${role_shared_world_js_1.NS}relation.custom_claim_insurer`]: insurer },
            });
            const name = value('custom_insurer_name');
            const phone = value('custom_insurer_phone');
            // Its link goes to a list she may not read: absent, not in the way.
            const opened = await w.page(role_shared_world_js_1.PRIYA, at('custom_insurer_form'));
            strict_1.default.match((0, visible_text_js_1.pageText)(opened.html), /For North Yard/u);
            strict_1.default.doesNotMatch((0, visible_text_js_1.pageText)(opened.html), /Price list|Region/u);
            // A rule that needs what the form has not, only without a phone.
            const ruled = await save('custom_insurer_form', {
                [name]: 'Harbour Mutual',
            });
            strict_1.default.equal(ruled.statusCode, 422);
            strict_1.default.match(ruled.text, /needs a region\. It is about “Region”, which your role does not fill in/u);
            strict_1.default.match(ruled.html, /value="Harbour Mutual"/u);
            const done = await save('custom_insurer_form', {
                [name]: 'Harbour Mutual',
                [phone]: '555 0100',
            });
            strict_1.default.equal(done.statusCode, 200, done.text.slice(-600));
            strict_1.default.deepEqual(await pressedFor(done.id), [north]);
            await claim(north, done.id);
            const renamed = await save('custom_insurer_form', { [name]: 'Harbour Insurance' }, done.id);
            strict_1.default.equal(renamed.statusCode, 200, renamed.text.slice(-600));
            const { values } = await stored('custom_insurer', done.id);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('custom_insurer_name')], 'Harbour Insurance');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('custom_insurer_phone')], '555 0100');
            await claim(south, done.id);
            const shut = await w.page(role_shared_world_js_1.PRIYA, at('custom_insurer_form', done.id));
            strict_1.default.match((0, visible_text_js_1.pageText)(shut.html), ELSEWHERE);
            // One the owner added and nobody uses may be meant for anybody.
            const owners = (0, node_crypto_1.randomUUID)();
            await w.ok('custom_insurer_create', {
                recordId: owners,
                values: {
                    [(0, role_shared_world_js_1.field)('custom_insurer_name')]: 'Not Yet Used',
                    [(0, role_shared_world_js_1.field)('custom_insurer_phone')]: '1',
                },
                relations: {},
            });
            strict_1.default.match((0, visible_text_js_1.pageText)((await w.page(role_shared_world_js_1.PRIYA, at('custom_insurer_form', owners))).html), ELSEWHERE);
        });
        await t.test('what a list needs and the role may not write', async () => {
            const adjuster = await w.page(role_shared_world_js_1.PRIYA, at('custom_adjuster_form'));
            strict_1.default.match((0, visible_text_js_1.pageText)(adjuster.html), /This form needs “Region”, which your role does not fill in/u);
            strict_1.default.doesNotMatch(adjuster.html, SAVES);
            strict_1.default.doesNotMatch(adjuster.html, / name="value:/u);
            // A form with lines is none a tick presses.
            strict_1.default.doesNotMatch((await w.page(role_shared_world_js_1.PRIYA, at('custom_underwriter_list'))).html, /surface\.custom_underwriter_form/u);
            // A part of a listed record: one more branch of an underwriter that
            // only this company uses; the design's own start for it still counts.
            const underwriter = (0, node_crypto_1.randomUUID)();
            await w.ok('custom_underwriter_create', {
                recordId: underwriter,
                values: {
                    [(0, role_shared_world_js_1.field)('custom_underwriter_name')]: 'Mutual',
                    [(0, role_shared_world_js_1.field)('custom_underwriter_region')]: 'Coast',
                },
                relations: {},
            });
            const branch = () => save('custom_underwriter_lines_form', {
                [value('custom_underwriter_lines_line_number')]: '1',
                [value('custom_underwriter_lines_city')]: 'Calder',
                [`relation:${role_shared_world_js_1.NS}relation.custom_underwriter_lines_parent`]: underwriter,
            });
            const early = await branch();
            strict_1.default.equal(early.statusCode, 422);
            strict_1.default.match(early.text, ELSEWHERE);
            await w.ok('custom_claim_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: north,
                values: { [(0, role_shared_world_js_1.field)('custom_claim_name')]: 'Flood' },
                relations: {
                    [`${role_shared_world_js_1.NS}relation.custom_claim_underwriter`]: underwriter,
                },
            });
            const added = await branch();
            strict_1.default.equal(added.statusCode, 200, added.text.slice(-600));
            const { values } = await stored('custom_underwriter_lines', added.id);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('custom_underwriter_lines_city')], 'Calder');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('custom_underwriter_lines_area')], 'Coast');
        });
        await t.test('nobody else pays for it', async () => {
            const gateways = {
                queryGateway: w.app.queryGateway,
                operationGateway: w.app.operationGateway,
                operationMediation: w.app.operationMediation,
                taskInputReview: w.app.taskInputReview,
            };
            const without = {
                ...gateways,
                operationGateway: new Proxy(w.app.operationGateway, {
                    get: (target, key) => {
                        if (key === 'previewTickPress')
                            return () => Promise.resolve(null);
                        const member = Reflect.get(target, key, target);
                        return typeof member === 'function'
                            ? member.bind(target)
                            : member;
                    },
                }),
            };
            const counted = async (who, page, by) => {
                const meter = new request_work_meter_js_1.RequestWorkMeter();
                await w.app.entry.run(who, (view) => 
                // As the server reads a page: in one snapshot.
                w.app.readSnapshot((finishReads) => (0, request_work_meter_js_1.runWithRequestWorkMeter)(meter, () => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, '/?' + String(new URLSearchParams(page)), by, null, { finishReads }))));
                return meter.counts().statements;
            };
            for (const page of [
                at('party_list'),
                at('party_form'),
                at('party_form', ruben),
                at('party_detail', ruben),
                at('custom_insurer_form'),
            ]) {
                const plain = await counted(role_shared_world_js_1.NORA, page, without);
                strict_1.default.ok(plain > 0, 'the meter counts here');
                strict_1.default.equal(await counted(role_shared_world_js_1.NORA, page, gateways), plain, page.surface);
            }
        });
        await t.test('an action that is kept from her role stays closed beside the tick', async () => {
            await w.giveRole(north, RIGHTS, [...TICKS, 'prepareMonth'], false, role_shared_design_js_1.HELD_BACK);
            // Adding is not kept from it.
            const added = await save('party_form', {
                [value('party_number')]: 'C-505',
                [value('party_name')]: 'Held Back',
            });
            strict_1.default.equal(added.statusCode, 200, added.text.slice(-600));
            // There is no form for a correction, and one sent all the same is refused.
            const edit = await w.page(role_shared_world_js_1.PRIYA, at('party_form', added.id));
            strict_1.default.doesNotMatch(edit.html, SAVES);
            const forged = await w.page(role_shared_world_js_1.PRIYA, at('party_form'), {
                operationId: `${role_shared_world_js_1.NS}operation.party_update`,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                recordId: added.id,
                expectedRevision: '1',
                [value('party_name')]: 'Changed',
                [`empty:${(0, role_shared_world_js_1.field)('party_name')}`]: 'nothing',
                [`empty:${(0, role_shared_world_js_1.field)('party_contact_summary')}`]: 'nothing',
                [value('party_contact_summary')]: '',
                pressCompany: north,
            });
            strict_1.default.equal(forged.statusCode, 403);
            const page = (await w.page(role_shared_world_js_1.PRIYA, at('party_detail', added.id))).html;
            strict_1.default.ok(!page.includes('action.party_add_role"'));
            strict_1.default.ok(page.includes('action.party_add_address"'));
            strict_1.default.equal((await task('party_detail', added.id, 'party_add_role', {
                [`${role_shared_world_js_1.NS}input.party_role_kind`]: `${role_shared_world_js_1.NS}option.customer`,
            })).done, null);
            // The gateway without a page, and the database without the gateway.
            strict_1.default.equal(await w.said(w.press(role_shared_world_js_1.PRIYA, 'party_update', {
                recordId: added.id,
                expectedRevision: 1,
                patch: { [(0, role_shared_world_js_1.field)('party_name')]: 'Changed' },
            }, { tick: north })), 'SEMANTIC_OPERATION_POLICY_DENIED');
            const { rows } = await w.trusted((client) => client.query(`SELECT x.operation, north_star_internal.role_press_held(x.tick,$1,x.operation,NULL) AS held
                   FROM (VALUES ('addParties','northstar.app:operation.party_create'),('addParties','northstar.app:operation.party_update'),
                     ('prepareMonth','bookkeeping_bank_match'),('prepareMonth','bookkeeping_recognition_run')) x(tick,operation) ORDER BY 1`, [north]), w.priyaId);
            strict_1.default.deepEqual(rows.map(({ operation, held }) => [operation, held]), [
                ['bookkeeping_bank_match', false],
                ['bookkeeping_recognition_run', true],
                ['northstar.app:operation.party_create', true],
                ['northstar.app:operation.party_update', false],
            ]);
            await strict_1.default.rejects(w.trusted((client) => client.query("SELECT platform.role_shared_press($1,$2,$3,$4,'{}')", [
                north,
                `${role_shared_world_js_1.NS}operation.party_update`,
                added.id,
                JSON.stringify({ [(0, role_shared_world_js_1.field)('party_name')]: 'Changed' }),
            ]), w.priyaId), /rolePress\.denied/u);
            const monthOf = (operation) => w.app.entry.run(role_shared_world_js_1.PRIYA, (view) => w.app.operationGateway.previewTickEligibility(view, `${role_shared_world_js_1.NS}operation.${operation}`, north));
            strict_1.default.equal(await monthOf('bookkeeping_bank_match'), 'ineligible');
            strict_1.default.equal(await monthOf('bookkeeping_recognition_run'), 'eligible');
            strict_1.default.equal((await stored('party', added.id)).values[(0, role_shared_world_js_1.field)('party_name')], 'Held Back');
        });
        await t.test('taken off while the form is open', async () => {
            role = await w.giveRole(north, RIGHTS, TICKS);
            const opened = await w.page(role_shared_world_js_1.PRIYA, at('party_form'));
            const form = {
                ...(0, page_form_js_1.formWith)(opened.html, SAVE),
                [value('party_number')]: 'C-503',
                [value('party_name')]: 'Too Late',
            };
            await w.untick(role, 'adds_parties');
            const late = await w.page(role_shared_world_js_1.PRIYA, at('party_form'), form);
            strict_1.default.equal(late.statusCode, 403);
            strict_1.default.deepEqual(await pressedFor(form.recordId), []);
            const again = await w.page(role_shared_world_js_1.PRIYA, at('party_list'));
            strict_1.default.doesNotMatch(again.html, /surface\.party_form/u);
        });
        await t.test('with the tick for sending papers: where they go is no field of a correction', async () => {
            // ROLE-SEND-1 beside this tick. The design of this release names no
            // address for its emails; one that does is stood in for.
            await w.pool.query('ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_was');
            await w.pool.query(`CREATE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE AS
               $$ SELECT platform.document_app_was(t,e,release_key)||'{"documentEmails":[{"addressFieldId":"northstar.app:field.party_contact_summary"}]}'::jsonb $$`);
            await w.giveRole(north, RIGHTS, [
                ...TICKS,
                'makePapers',
                'sendPapers',
            ]);
            const summary = value('party_contact_summary');
            const added = await save('party_form', {
                [value('party_number')]: 'C-504',
                [value('party_name')]: 'Mailed Contact',
                [summary]: 'pat@example.test',
            });
            strict_1.default.equal(added.statusCode, 200, added.text.slice(-600));
            const edit = await w.page(role_shared_world_js_1.PRIYA, at('party_form', added.id));
            strict_1.default.ok(edit.html.includes(`name="${value('party_name')}"`));
            strict_1.default.ok(!edit.html.includes(`name="${summary}"`));
            const done = await save('party_form', {
                [value('party_name')]: 'Mailed Contact Two',
                [summary]: 'elsewhere@example.test',
            }, added.id);
            strict_1.default.equal(done.statusCode, 200, done.text.slice(-600));
            const { values } = await stored('party', added.id);
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_name')], 'Mailed Contact Two');
            strict_1.default.equal(values[(0, role_shared_world_js_1.field)('party_contact_summary')], 'pat@example.test');
        });
        // FIND-AND-NOTICE-1 and SMALL-CURES-1, met in batch 286.
        await t.test('the box of every page finds what a tick opens, and its page keeps Edit', async () => {
            await w.giveRole(north, RIGHTS, TICKS);
            const start = await w.page(role_shared_world_js_1.PRIYA, at('party_list'));
            const box = /<form class="shell-search"[\s\S]*?<\/form>/u.exec(start.html)?.[0];
            strict_1.default.ok(box, 'her page has no box');
            const hidden = Object.fromEntries([
                ...box.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/gu),
            ].map(([, name, one]) => [name, one]));
            const find = async (q) => {
                const parameters = { ...hidden, q };
                const { html, location } = (await w.page(role_shared_world_js_1.PRIYA, {
                    ...Object.fromEntries(Object.entries(parameters).map(([name, one]) => [
                        name,
                        name.includes(':parameter.') ? north : one,
                    ])),
                }));
                return location ?? (0, visible_text_js_1.pageText)(html);
            };
            // The one record that is exactly what she typed opens at once.
            strict_1.default.match(await find('C-504'), /surface=.*party_detail.*record=/u);
            strict_1.default.match(await find('Mailed Contact'), /Mailed Contact Two|party_/u);
            // What a tick does not show is not found by it either.
            await w.ok('party_update', {
                recordId: ruben,
                expectedRevision: (await stored('party', ruben)).revision,
                patch: { [(0, role_shared_world_js_1.field)('custom_party_region')]: 'Quillfeather' },
            });
            strict_1.default.match(await find('Quillfeather'), /Nothing found/u);
            const page = await w.page(role_shared_world_js_1.PRIYA, at('party_detail', ruben));
            strict_1.default.match(page.html, /<a [^>]*>Edit<\/a>/u);
            // Without the tick to change them there is none.
            await w.giveRole(north, RIGHTS, ['customers']);
            const only = await w.page(role_shared_world_js_1.PRIYA, at('party_detail', ruben));
            strict_1.default.equal(only.statusCode, 200);
            strict_1.default.doesNotMatch(only.html, /<a [^>]*>Edit<\/a>/u);
        });
    }, {
        design: role_shared_design_js_1.sharedDesign,
        then: (authored) => [(0, source_lists_js_1.readyList)(find_source_js_1.FIND_SOURCE)(authored)],
        list: role_shared_design_js_1.sharedDesignList,
    });
});
