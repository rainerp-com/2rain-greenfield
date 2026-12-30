"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-393 (estimate 170 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL, the second reading: a 0 is emptied one time and
 * kept afterwards, a line that waits for an action is asked by the stage that
 * action left, and an amount agreed with a customer is told to nobody who may
 * not read it. Projects are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const module_storage_transition_js_1 = require("../../packages/platform-runtime/src/module-storage-transition.js");
const credit_limit_zero_js_1 = require("../../packages/postgres-provider/src/credit-limit-zero.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const credit_limit_projects_js_1 = require("../helpers/credit-limit-projects.js");
const credit_limit_world_js_1 = require("../helpers/credit-limit-world.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const postgres_js_1 = require("../helpers/postgres.js");
const f = docgen_fixture_js_1.DOCGEN_BILL.field;
const { client: CUSTOMER } = docgen_fixture_js_1.DOCGEN_BILL;
const STAGE = `${billed_shares_fixture_js_1.NS}derived_state_field.machine.custom_project`;
const cookie = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
(0, node_test_1.default)('the limit, asked again', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('credit-again', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'credit-again',
        };
        const compiledApplication = (0, combined_business_js_1.installableRelease)([
            ...credit_limit_projects_js_1.creditProjects,
            ...credit_limit_projects_js_1.creditVisits,
            { kind: 'declareChangeHistory', entity: CUSTOMER, show: true },
        ], credit_limit_projects_js_1.withGivenSmallJobs);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            compiledApplication,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            compiledApplication,
        });
        // As the application's own login reads and writes.
        const reader = new pg_1.Pool({ ...c, user: 'north_star_runtime', max: 1 });
        try {
            const { runtime } = app;
            const w = await (0, billed_shares_world_js_1.sharesWorld)(runtime, pool, String(c.database));
            const client = (name, limit) => w.made('custom_client_create', {
                relations: {},
                values: { [f('client_name')]: name, [credit_limit_projects_js_1.LINE]: limit },
            });
            const act = async (type, what, id, more = {}) => w.said(w.world.invoke(`custom_${type}_${what}`, {
                recordId: id,
                expectedRevision: await w.revision(`${billed_shares_fixture_js_1.NS}entity.custom_${type}`, id),
                ...more,
            }));
            const agree = (id) => act('project', 'action_agree', id);
            const setLimit = async (id, limit) => strict_1.default.equal(await act('client', 'update', id, { patch: { [credit_limit_projects_js_1.LINE]: limit } }), 'done');
            const amount = (line, value) => act('project_lines', 'update', line, {
                patch: { [f('project_lines_agreed')]: value },
            });
            const stage = async (id) => String((await w.world.read('custom_project', id)).values[STAGE]).split('custom_project_')[1];
            const standing = async (id) => (await pool.query(`SELECT trim_scale(${w.col(CUSTOMER, credit_limit_projects_js_1.LINE)})::text AS limit, revision::int
                 FROM ${w.table(CUSTOMER)} WHERE record_id=$1`, [id])).rows[0];
            const drafts = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                return drafted;
            };
            const goLive = async (change) => {
                const { patchId } = await drafts(change);
                await opened.service.approve(patchId);
                const live = await opened.service.activate(patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                return live;
            };
            const history = (id) => runtime.entry.run(cookie('manager'), (view) => (0, request_context_js_1.withTrustedRequestTransaction)(reader, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (page) => (0, credit_limit_zero_js_1.limitsEmptiedOf)(page, id)));
            const old = await client('Old', '0');
            const other = await client('Other', '0');
            let rule = '';
            await t.test('a going live that fails empties nothing, and one that succeeds empties what stands at 0 then', async () => {
                const drafted = await drafts((0, credit_limit_projects_js_1.projectRule)());
                rule = drafted.patchId;
                strict_1.default.match(drafted.renderedDiff, /Customers with 0 as their credit limit: 2 now\. .*every 0 that stands there then becomes empty/u);
                // One more stands at 0 by the time somebody approves.
                const late = await client('Late', '0');
                strict_1.default.match((await opened.service.approve(drafted.patchId)).renderedDiff, /Customers with 0 as their credit limit: 3 now, and 2 when this was drafted\./u);
                const before = await standing(old);
                strict_1.default.equal(before.limit, '0');
                // It fails at the very end, when everything has been written.
                await pool.query(`
              CREATE FUNCTION public.credit_test_fails() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'the switch fails here'; END $$;
              CREATE CONSTRAINT TRIGGER credit_test_fails AFTER INSERT ON platform.credit_limit_starts
                DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.credit_test_fails()`);
                await strict_1.default.rejects(opened.service.activate(drafted.patchId));
                await pool.query(`
              DROP TRIGGER credit_test_fails ON platform.credit_limit_starts;
              DROP FUNCTION public.credit_test_fails()`);
                strict_1.default.deepEqual(await standing(old), before);
                const nothingYet = await history(old);
                // And one more between the yes and the going live.
                const last = await client('Last', '0');
                // Another company's storage change has the customers' table. The
                // going live waits for nothing while it holds the release, so
                // everybody else goes on saving; it gives up and is asked again.
                const migrating = await pool.connect();
                let slowest = 0;
                let outcome;
                let waits = Promise.resolve();
                try {
                    await migrating.query('BEGIN');
                    await migrating.query('SELECT pg_advisory_xact_lock(hashtext($1))', [module_storage_transition_js_1.MODULE_STORAGE_MIGRATION_LOCK.key]);
                    await migrating.query(`LOCK TABLE ${w.table(CUSTOMER)} IN ACCESS EXCLUSIVE MODE`);
                    waits = opened.service.activate(drafted.patchId).then(() => (outcome = 'live'), (error) => (outcome = String(error.code)));
                    while (!outcome && slowest < 2500) {
                        const from = Date.now();
                        await w.said(w.made('party_create', {
                            values: {
                                [`${billed_shares_fixture_js_1.NS}field.party_number`]: (0, node_crypto_1.randomUUID)().slice(0, 8),
                                [`${billed_shares_fixture_js_1.NS}field.party_name`]: 'Meanwhile',
                                [`${billed_shares_fixture_js_1.NS}field.party_contact_summary`]: 'Terms',
                            },
                        }));
                        slowest = Math.max(slowest, Date.now() - from);
                    }
                }
                finally {
                    await migrating.query('ROLLBACK');
                    migrating.release();
                    await waits;
                }
                strict_1.default.ok(slowest < 2500, `a save waited ${String(slowest)} ms`);
                strict_1.default.equal(outcome, 'CUSTOMIZE_ACTIVATION_WAITING');
                strict_1.default.deepEqual(await standing(old), before);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated');
                strict_1.default.deepEqual(live.notes, [
                    'Customers whose credit limit of 0 became empty, which means no limit: 4.',
                ]);
                // Asked when the going live had failed, and told here: the rule is
                // live and the last customer stands, so a wrong line is this
                // test's red alone.
                const fresh = await client('New', '0');
                strict_1.default.deepEqual(nothingYet, []);
                // Its revision goes up: a page opened before cannot write its 0 back.
                strict_1.default.deepEqual(await standing(old), {
                    limit: null,
                    revision: before.revision + 1,
                });
                for (const one of [old, other, late, last]) {
                    strict_1.default.equal((await standing(one)).limit, null);
                    strict_1.default.deepEqual((await history(one)).map(({ sentence }) => sentence), [
                        'The credit limit was 0, which meant no limit, and became empty when the credit limit rule went live. It still means no limit.',
                    ]);
                }
                // HISTORY-1: the customer's page tells it among its changes, once,
                // and not as a value that somebody changed past the platform.
                const told = await runtime.entry.run(cookie('manager'), (view) => runtime.recordChanges(view, agent_world_js_1.COMPANY, {
                    entityId: CUSTOMER,
                    recordId: old,
                }));
                strict_1.default.ok(told && told !== 'withheld');
                strict_1.default.deepEqual(told.changes.map(({ who, what }) => [
                    who.kind,
                    what.kind === 'value' ? [what.from, what.to] : what.kind,
                ]), [
                    ['automatic', [{ value: '0' }, null]],
                    ['person', 'created'],
                ]);
                strict_1.default.equal(told.leftOut, false);
                strict_1.default.deepEqual(await history(fresh), [], 'one who was not touched');
            });
            await t.test('a 0.00 that a person entered is kept when the rule goes live again', async () => {
                await setLimit(old, '0');
                const cent = await w.project('Cent', [['Frame', '0.01']], old);
                strict_1.default.match(await agree(cent.id), /CAD 0\.01 is over/u);
                strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
                strict_1.default.equal((await standing(old)).limit, '0');
                const says = /Customers with 0 as their credit limit: 2 now\. This rule was in force before, so a 0 is kept as it is: it means nothing on credit/u;
                strict_1.default.match((await opened.service.reviewChange(rule)).renderedDiff, says);
                strict_1.default.match((await opened.service.approve(rule)).renderedDiff, says);
                const { revision } = await standing(old);
                const live = await opened.service.activate(rule);
                strict_1.default.equal(live.status, 'activated');
                strict_1.default.equal(live.notes, undefined);
                strict_1.default.deepEqual(await standing(old), { limit: '0', revision });
                strict_1.default.match(await agree(cent.id), /CAD 0\.01 is over/u);
            });
            /** Something that holds its locks until it is let go. */
            const holding = async (write) => {
                const holder = await pool.connect();
                await holder.query('BEGIN');
                await holder.query("SET LOCAL session_replication_role='replica'");
                await write(holder);
                return async (waiting) => {
                    let ended = false;
                    void waiting.finally(() => (ended = true));
                    await (0, promises_1.setTimeout)(1500);
                    const waited = !ended;
                    await holder.query('COMMIT');
                    holder.release();
                    return [waited, await waiting];
                };
            };
            await t.test('an edit and the action that agrees the work wait for each other, and the second is asked', async () => {
                const of = await client('Waits', '1000');
                const first = await w.project('Wait 1', [['Frame', '100']], of);
                const model = await w.project('Model', [['Frame', '1']], of);
                strict_1.default.equal(await agree(model.id), 'done');
                // The action is under way: it has the record and has not finished.
                const afterAction = await holding((holder) => holder.query(`UPDATE ${w.table(billed_shares_fixture_js_1.PROJECT)} SET ${w.col(billed_shares_fixture_js_1.PROJECT, STAGE)} =
                   (SELECT ${w.col(billed_shares_fixture_js_1.PROJECT, STAGE)} FROM ${w.table(billed_shares_fixture_js_1.PROJECT)} WHERE record_id=$2)
                  WHERE record_id=$1`, [first.id, model.id]));
                const [waited, edit] = await afterAction(amount(first.lines[0], '10000'));
                strict_1.default.match(edit, /Wait 1 CAD 10,000\.00: .* CAD 9,001\.00 is over/u);
                strict_1.default.equal(waited, true, 'the edit did not wait');
                // The other way round: the edit is under way.
                const second = await w.project('Wait 2', [['Frame', '100']], of);
                const afterEdit = await holding(async (holder) => {
                    await holder.query(`UPDATE ${w.table(billed_shares_fixture_js_1.PHASES)} SET ${w.col(billed_shares_fixture_js_1.PHASES, f('project_lines_agreed'))}=10000
                  WHERE record_id=$1`, [second.lines[0]]);
                    await holder.query(`SELECT 1 FROM ${w.table(billed_shares_fixture_js_1.PROJECT)} WHERE record_id=$1 FOR SHARE`, [second.id]);
                });
                const [stood, action] = await afterEdit(agree(second.id));
                strict_1.default.match(action, /Wait 2 CAD 10,000\.00: .* is over/u);
                strict_1.default.equal(stood, true, 'the action did not wait');
            });
            await t.test('both at once, over and over: never both, and nothing hangs', async () => {
                for (let round = 0; round < 10; round += 1) {
                    const of = await client(`Race ${String(round)}`, '1000');
                    const job = await w.project(`Race ${String(round)}`, [['Frame', '100']], of);
                    const edit = () => amount(job.lines[0], '10000');
                    const both = round % 2 ? [edit(), agree(job.id)] : [agree(job.id), edit()];
                    const said = await Promise.all(both);
                    strict_1.default.doesNotMatch(said.join(' '), /deadlock/iu);
                    const agreed = (await stage(job.id)) === 'agreed';
                    const { rows } = await pool.query(`SELECT trim_scale(${w.col(billed_shares_fixture_js_1.PHASES, f('project_lines_agreed'))})::text AS many
                   FROM ${w.table(billed_shares_fixture_js_1.PHASES)} WHERE record_id=$1`, [job.lines[0]]);
                    strict_1.default.ok(!(agreed && rows[0].many === '10000'), `10,000.00 is agreed: ${said.join(' | ')}`);
                }
            });
            await goLive(credit_limit_projects_js_1.smallRule);
            const smallJob = (of, price) => w.made('custom_small_job_create', {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${billed_shares_fixture_js_1.NS}field.custom_small_job_name`]: `Small ${price}`,
                    [`${billed_shares_fixture_js_1.NS}field.custom_small_job_price`]: price,
                },
                relations: { [`${billed_shares_fixture_js_1.NS}relation.custom_small_job_client`]: of },
            });
            await t.test('agreed work that is given to another customer is asked for that one', async () => {
                const from = await client('From', '1000');
                const to = await client('To', '300');
                const job = await smallJob(from, '400');
                strict_1.default.equal(await act('small_job', 'action_take_on', job), 'done');
                // As the job's page presses it: in its company, confirmed by a person.
                const give = async () => {
                    const input = {
                        recordId: job,
                        expectedRevision: await w.revision(credit_limit_projects_js_1.SMALL, job),
                        target: to,
                    };
                    const operationId = `${billed_shares_fixture_js_1.NS}operation.${credit_limit_projects_js_1.GIVE_SMALL}`;
                    const { operationGateway, operationMediation } = runtime;
                    return w.said(runtime.entry.run(cookie('manager'), (view) => operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
                    }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY))));
                };
                strict_1.default.match(await give(), /Small 400 goes over the credit limit of To\. .* CAD 100\.00 is over/u);
                await setLimit(to, '400');
                strict_1.default.equal(await give(), 'done');
                strict_1.default.match(await act('small_job', 'update', job, {
                    patch: { [`${billed_shares_fixture_js_1.NS}field.custom_small_job_price`]: '400.01' },
                }), /credit limit of To\. .* CAD 0\.01 is over/u);
            });
            await t.test('a draft that is brought back is not asked, agreed work is', async () => {
                const of = await client('Back', '500');
                const small = (price) => smallJob(of, price);
                const draft = await small('99999');
                strict_1.default.equal(await act('small_job', 'archive', draft), 'done');
                strict_1.default.equal(await act('small_job', 'restore', draft), 'done');
                strict_1.default.match(await act('small_job', 'action_take_on', draft), /is over/u);
                const taken = await small('400');
                const next = await small('400');
                strict_1.default.equal(await act('small_job', 'action_take_on', taken), 'done');
                strict_1.default.equal(await act('small_job', 'archive', taken), 'done');
                strict_1.default.equal(await act('small_job', 'action_take_on', next), 'done');
                strict_1.default.match(await act('small_job', 'restore', taken), /Small 400 CAD 400\.00: .* CAD 300\.00 is over/u);
            });
            await goLive({
                kind: 'extendLifecycle',
                entity: billed_shares_fixture_js_1.PROJECT,
                states: [],
                transitions: [{ label: 'Agree quickly', from: 'Open', to: 'Agreed' }],
            });
            await t.test('an action that is added later into an agreed stage asks too', async () => {
                const of = await client('Quick', '100');
                const job = await w.project('Quick 1', [['Frame', '100.01']], of);
                strict_1.default.match(await act('project', 'action_agree_quickly', job.id), /Quick 1 goes over the credit limit of Quick\. .* CAD 0\.01 is over/u);
                strict_1.default.equal(await stage(job.id), 'open');
                strict_1.default.equal(await amount(job.lines[0], '100'), 'done');
                strict_1.default.equal(await act('project', 'action_agree_quickly', job.id), 'done');
            });
            await t.test('nothing is let through as a step of another action', async () => {
                const of = await client('Steps', '100');
                const job = await w.project('Step 1', [['Frame', '5000']], of);
                strict_1.default.equal(await act('project', 'update', job.id, {
                    patch: { [credit_limit_projects_js_1.WHY]: 'Agreed by phone' },
                }), 'done');
                const offer = await w.made('custom_offer_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [`${billed_shares_fixture_js_1.NS}field.custom_offer_name`]: 'Offer 1' },
                    relations: { [`${billed_shares_fixture_js_1.NS}relation.custom_offer_project`]: job.id },
                });
                const wave = `${billed_shares_fixture_js_1.NS}operation.custom_offer_action_wave`;
                const { operationGateway: gateway, operationMediation } = runtime;
                const said = await w.said(runtime.entry.run(cookie('manager'), async (view) => {
                    const prepared = await gateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), wave, offer, agent_world_js_1.COMPANY);
                    return gateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: wave,
                        input: prepared.input ?? null,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: prepared.grant ?? null,
                    }, operationMediation.issueInvocation(view, 'UI'));
                }));
                // The step's own rule refuses it, so the whole action changes nothing.
                strict_1.default.equal(said, 'linkedStep.rule');
                strict_1.default.equal(await stage(job.id), 'open');
            });
            await t.test('an amount agreed with a customer is told only to who may read it', async () => {
                const buyer = cookie('buyer');
                const account = await w.made('party_create', {
                    values: {
                        [`${billed_shares_fixture_js_1.NS}field.party_number`]: 'H-1',
                        [`${billed_shares_fixture_js_1.NS}field.party_name`]: 'Harbour',
                        [`${billed_shares_fixture_js_1.NS}field.party_contact_summary`]: 'Terms',
                        [`${billed_shares_fixture_js_1.NS}field.party_default_currency`]: `${billed_shares_fixture_js_1.NS}option.party_default_currency_cad`,
                        [`${billed_shares_fixture_js_1.NS}field.party_credit_limit`]: '100',
                        [credit_limit_projects_js_1.VISIT_RATE]: '10',
                    },
                });
                const visit = (name) => w.made('custom_visit_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${billed_shares_fixture_js_1.NS}field.custom_visit_name`]: name,
                    },
                    relations: { [`${billed_shares_fixture_js_1.NS}relation.custom_visit_account`]: account },
                });
                const booked = await visit('Visit 2');
                strict_1.default.equal(await act('visit', 'action_book', booked), 'done');
                const dearer = await w.world.invoke('party_update', {
                    recordId: account,
                    expectedRevision: await w.revision(`${billed_shares_fixture_js_1.NS}entity.party`, account),
                    patch: { [credit_limit_projects_js_1.VISIT_RATE]: '100.01' },
                });
                strict_1.default.equal(dearer.outcome, 'succeeded');
                const over = await visit('Visit 1');
                const asBuyer = async (what, id, more = {}) => w.said(w.world.invoke(`custom_visit_${what}`, {
                    recordId: id,
                    expectedRevision: await w.revision(credit_limit_projects_js_1.VISIT, id),
                    ...more,
                }, { actor: 'buyer' }));
                const raise = () => asBuyer('update', booked, {
                    patch: { [`${billed_shares_fixture_js_1.NS}field.custom_visit_name`]: 'Visit 2 again' },
                });
                const review = () => runtime.entry.run(buyer, (view) => runtime.operationGateway.previewMoveStop(view, `${billed_shares_fixture_js_1.NS}operation.custom_visit_action_book`, over, agent_world_js_1.COMPANY));
                const figures = /The limit is CAD 100\.00/u;
                const give = await (0, item_cost_people_js_1.rolesOf)(pool, runtime.identity, await runtime.entry.run(buyer, (view) => Promise.resolve(view.principalId)));
                await give({ company: null });
                strict_1.default.match(await asBuyer('action_book', over), figures);
                strict_1.default.match((await review()), figures);
                strict_1.default.match(await raise(), figures);
                // PRICES-HOME-1: the customer's page tells the same, to the same.
                const page = async () => {
                    const { open, agreed, available } = await (0, credit_limit_world_js_1.customerCreditPage)(runtime, buyer, account);
                    return [open, agreed, available];
                };
                strict_1.default.deepEqual(await page(), ['0.00', '10.00', '90.00']);
                await give({ company: null, without: ['price_list_read'] });
                for (const said of [
                    await asBuyer('action_book', over),
                    (await review()),
                    await raise(),
                ]) {
                    strict_1.default.match(said, /goes over the credit limit of its customer\. You cannot see the figures\./u);
                    strict_1.default.doesNotMatch(said, /CAD|100/u);
                }
                strict_1.default.deepEqual(await page(), [null, null, null]);
            });
        }
        finally {
            await reader.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
