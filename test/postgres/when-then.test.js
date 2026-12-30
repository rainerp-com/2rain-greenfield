"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-746 (estimate 120 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a rule about a link. A quote for a customer
 * needs a customer, one for ourselves must have none; a workshop's visit for a
 * repair needs a job in the right stage, and leaves only for a checked one.
 * The form, an import and the assistant get the same answer, and a job a
 * person may not read is never told. Test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const when_then_steps_js_1 = require("../helpers/when-then-steps.js");
const HEADERS = { cookie: 'northstar-demo-actor=manager' };
const NEEDS = 'When “For” is “Customer”, “Customer” must be filled in.';
const NONE = 'When “For” is “Ourselves”, “Customer” must be empty.';
const REASON = 'When “For” is “Ourselves”, “Reason” must be filled in.';
const STAGE = 'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.';
(0, node_test_1.default)('when …, then …', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('when-then', async ({ connection: c, pool }) => {
        const made = (0, three_in_one_setup_js_1.composeSteps)(when_then_steps_js_1.WHEN_THEN_STEPS);
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'when-then',
            compiledApplication: (0, three_in_one_setup_js_1.initialOf)(made, (authored) => (0, own_numbering_fixture_js_1.importPage)(authored, when_then_steps_js_1.QUOTE, ['name', 'for', 'reason'])).compiled,
            port: 0,
            documentDemoScanner: true,
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const option = (type, choice, label) => {
            const found = made.authored.fields
                .find(({ fieldId }) => fieldId === (0, proof_names_js_1.field)(`${type}_${choice}`))
                .fieldType.options.find((one) => one.label === label);
            return found.optionId;
        };
        /** One save of a new record: its ID, or the sentence it is refused with. */
        const save = async (type, values, links = {}, channel = 'UI') => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const said = await (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_create`, {
                recordId,
                ...(type !== 'party' && { legalEntityId: agent_world_js_1.COMPANY }),
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                    (0, proof_names_js_1.field)(`${type}_${k}`),
                    v,
                ])),
                relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                    (0, proof_names_js_1.relation)(`${type}_${k}`),
                    v,
                ])),
            }, { channel }));
            return said === 'succeeded' ? { recordId } : said;
        };
        const saved = async (...args) => {
            const done = await save(...args);
            strict_1.default.ok(typeof done === 'object', String(done));
            return done.recordId;
        };
        const refused = async (sentence, promise) => {
            const said = await promise;
            strict_1.default.ok(typeof said === 'string' && said.includes(sentence), `${JSON.stringify(said)}\nnot: ${sentence}`);
        };
        const on = async (type, id, more) => ({
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
            ...more,
        });
        const edit = async (type, id, patch) => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_update`, await on(type, id, { patch })));
        const move = async (type, id, action) => (0, billing_drafts_world_js_1.outcome)(world.invoke(`${type}_action_${action}`, await on(type, id, {})));
        const FOR = {
            customer: option(when_then_steps_js_1.QUOTE, 'for', 'Customer'),
            ourselves: option(when_then_steps_js_1.QUOTE, 'for', 'Ourselves'),
        };
        try {
            const alder = await saved('party', { number: 'C-1', name: 'Alder' });
            await t.test('for a customer, for ourselves', async () => {
                for (const channel of ['UI', 'AGENT']) {
                    await refused(NEEDS, save(when_then_steps_js_1.QUOTE, { name: 'A', for: FOR.customer }, {}, channel));
                    await refused(NONE, save(when_then_steps_js_1.QUOTE, { name: 'B', for: FOR.ourselves, reason: 'Stock' }, { customer: alder }, channel));
                    await refused(REASON, save(when_then_steps_js_1.QUOTE, { name: 'C', for: FOR.ourselves }, {}, channel));
                }
                const theirs = await saved(when_then_steps_js_1.QUOTE, { name: 'D', for: FOR.customer }, { customer: alder });
                const ours = await saved(when_then_steps_js_1.QUOTE, {
                    name: 'E',
                    for: FOR.ourselves,
                    reason: 'Stock',
                });
                // Nothing chosen: neither rule asks anything until the record moves.
                const open = await saved(when_then_steps_js_1.QUOTE, { name: 'F' });
                await refused('“Send” waits:', move(when_then_steps_js_1.QUOTE, open, 'send'));
                // The same on a change of the choice.
                const choice = (0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_for`);
                await refused(NEEDS, edit(when_then_steps_js_1.QUOTE, ours, { [choice]: FOR.customer }));
                await refused(NONE, edit(when_then_steps_js_1.QUOTE, theirs, {
                    [choice]: FOR.ourselves,
                    [(0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_reason`)]: 'Stock',
                }));
                strict_1.default.equal(await edit(when_then_steps_js_1.QUOTE, theirs, { [(0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_name`)]: 'D2' }), 'succeeded');
                strict_1.default.equal(await move(when_then_steps_js_1.QUOTE, theirs, 'send'), 'succeeded');
            });
            await t.test('a button is there only while its facts hold, and a press asks again', async () => {
                const page = async (id) => {
                    const url = new URL('/', app.baseUrl);
                    url.searchParams.set('surface', `${proof_names_js_1.N}surface.${when_then_steps_js_1.QUOTE}_detail`);
                    url.searchParams.set('record', id);
                    url.searchParams.set(`${proof_names_js_1.N}parameter.${when_then_steps_js_1.QUOTE}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                    return (await fetch(url, { headers: HEADERS })).text();
                };
                const press = async (id, channel = 'UI') => (0, billing_drafts_world_js_1.outcome)(world.invoke(made.authored.documentGenerations[0].operationId.split(':operation.')[1], await on(when_then_steps_js_1.QUOTE, id, {}), { channel }));
                const theirs = await saved(when_then_steps_js_1.QUOTE, { name: 'K', for: FOR.customer }, { customer: alder });
                const open = await saved(when_then_steps_js_1.QUOTE, { name: 'L' });
                const named = await saved(when_then_steps_js_1.QUOTE, { name: 'M' }, { customer: alder });
                strict_1.default.match(await page(theirs), /Make work/u);
                for (const other of [open, named]) {
                    strict_1.default.doesNotMatch(await page(other), /Make work/u);
                    for (const channel of ['UI', 'AGENT'])
                        strict_1.default.match(await press(other, channel), /“Make work” is there only while “For” is “Customer” and “Customer” is filled in\./u);
                }
                strict_1.default.equal(await press(theirs), 'succeeded');
                const works = await world.list(`${proof_names_js_1.N}query.${when_then_steps_js_1.JOB}_list`);
                strict_1.default.deepEqual(works.map(({ values }) => values[(0, proof_names_js_1.field)(`${when_then_steps_js_1.JOB}_name`)]), ['K']);
            });
            await t.test('the form says each rule beside its field and its link before anything is saved', async () => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${proof_names_js_1.N}surface.${when_then_steps_js_1.QUOTE}_form`);
                url.searchParams.set(`${proof_names_js_1.N}parameter.${when_then_steps_js_1.QUOTE}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const html = await (await fetch(url, { headers: HEADERS })).text();
                const plain = html.replace(/&quot;/gu, '"');
                strict_1.default.match(plain, /When “For” is “Customer”, “Customer” must be filled in\. When “For” is “Ourselves”, “Customer” must be empty\./u);
                strict_1.default.match(plain, /When “For” is “Ourselves”, “Reason” must be filled in\./u);
            });
            await t.test('an import gets the same answer, row by row', async () => {
                const target = `${proof_names_js_1.N}surface.${when_then_steps_js_1.QUOTE}_import`;
                const at = (run) => app.runtime.entry.run({ headers: HEADERS }, run);
                const submit = (form) => at((view) => app.runtime.recordImports.submit(view, target, agent_world_js_1.COMPANY, form, app.runtime.operationMediation.issueInvocation(view, 'UI')));
                const job = await submit({
                    importAction: 'upload',
                    artifact: Buffer.from(`Name,For,Reason\r\nG,${FOR.ourselves},Stock\r\nH,${FOR.customer},\r\nI,${FOR.ourselves},\r\n`).toString('base64'),
                });
                await submit({
                    importAction: 'rehearse',
                    ...job,
                    revision: '1',
                    'column-1': (0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_name`),
                    'column-2': (0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_for`),
                    'column-3': (0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_reason`),
                });
                const review = await at((view) => app.runtime.recordImports.read(view, target, agent_world_js_1.COMPANY, job.jobId));
                const text = JSON.stringify(review);
                strict_1.default.ok(text.includes(NEEDS), text);
                strict_1.default.ok(text.includes(REASON), text);
            });
            await t.test('a repair needs a job in the right stage, and leaves for a checked one', async () => {
                const kind = (label) => option(when_then_steps_js_1.VISIT, 'kind', label);
                const work = await saved(when_then_steps_js_1.JOB, { name: 'Pump house' });
                await refused(STAGE, save(when_then_steps_js_1.VISIT, { name: 'V1', kind: kind('Repair') }));
                strict_1.default.ok(await saved(when_then_steps_js_1.VISIT, { name: 'V2', kind: kind('Advice') }));
                await refused(STAGE, save(when_then_steps_js_1.VISIT, { name: 'V3', kind: kind('Repair') }, { work }));
                strict_1.default.equal(await move(when_then_steps_js_1.JOB, work, 'agree'), 'succeeded');
                const visit = await saved(when_then_steps_js_1.VISIT, { name: 'V3', kind: kind('Repair') }, { work });
                await refused('“Go” waits:', move(when_then_steps_js_1.VISIT, visit, 'go'));
                strict_1.default.equal(await edit(when_then_steps_js_1.JOB, work, { [(0, proof_names_js_1.field)(`${when_then_steps_js_1.JOB}_checked`)]: true }), 'succeeded');
                strict_1.default.equal(await move(when_then_steps_js_1.VISIT, visit, 'go'), 'succeeded');
                const second = await saved(when_then_steps_js_1.VISIT, { name: 'V4', kind: kind('Test') }, { work });
                strict_1.default.equal(await move(when_then_steps_js_1.JOB, work, 'finish'), 'succeeded');
                await refused(STAGE, save(when_then_steps_js_1.VISIT, { name: 'V5', kind: kind('Test') }, { work }));
                // The job was finished later: the visit it had stays, and is asked
                // again when its own kind changes.
                strict_1.default.equal(await edit(when_then_steps_js_1.VISIT, second, { [(0, proof_names_js_1.field)(`${when_then_steps_js_1.VISIT}_name`)]: 'V4b' }), 'succeeded');
                await refused(STAGE, edit(when_then_steps_js_1.VISIT, second, { [(0, proof_names_js_1.field)(`${when_then_steps_js_1.VISIT}_kind`)]: kind('Repair') }));
            });
            await t.test('a job a person may not read is never told, filled or not', async () => {
                const kind = (label) => option(when_then_steps_js_1.VISIT, 'kind', label);
                const secret = await saved(when_then_steps_js_1.JOB, { name: 'SECRET' });
                const visit = await saved(when_then_steps_js_1.VISIT, { name: 'W1' }, { work: secret });
                const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
                WHERE permission_id = $1 AND revoked_at IS NULL`, [`${proof_names_js_1.N}permission.${when_then_steps_js_1.JOB}_read`]);
                strict_1.default.ok(rowCount, 'people could read jobs');
                const linked = await save(when_then_steps_js_1.VISIT, { name: 'W2', kind: kind('Repair') }, { work: secret });
                const bare = await save(when_then_steps_js_1.VISIT, {
                    name: 'W3',
                    kind: kind('Repair'),
                });
                for (const said of [linked, bare]) {
                    strict_1.default.equal(typeof said, 'string', JSON.stringify(said));
                    strict_1.default.doesNotMatch(String(said), /SECRET|Asked,/u);
                }
                const go = await move(when_then_steps_js_1.VISIT, visit, 'go');
                strict_1.default.match(go, /“Go” waits:/u);
                strict_1.default.doesNotMatch(go, /SECRET/u);
                // Filled in or empty is the record's own and answers for everybody.
                const quote = await saved(when_then_steps_js_1.QUOTE, {
                    name: 'J',
                    for: FOR.ourselves,
                    reason: 'Own use',
                });
                strict_1.default.ok(quote);
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
