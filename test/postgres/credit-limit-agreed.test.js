"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-394 (estimate 170 s)
/**
 * CREDIT-LIMIT-2 on PostgreSQL, the design read's D1, D2 and D4, on projects
 * that are agreed in phases and billed in shares, for a customer type and a
 * limit of the company's own. The rule goes live over customers that stand at
 * 0. Projects are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const credit_limit_projects_js_1 = require("../helpers/credit-limit-projects.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const f = docgen_fixture_js_1.DOCGEN_BILL.field;
const rule = (0, credit_limit_projects_js_1.projectRule)({
    // What a request says itself is never kept.
    atZero: 999,
});
(0, node_test_1.default)('agreed work and the limit', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('credit-agreed', async ({ connection: c, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'credit-agreed',
        };
        const compiledApplication = (0, combined_business_js_1.installableRelease)(credit_limit_projects_js_1.creditProjects);
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
            compiledApplication,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            compiledApplication,
        });
        try {
            const w = await (0, billed_shares_world_js_1.sharesWorld)(app.runtime, pool, String(c.database));
            const client = async (name, limit) => w.made('custom_client_create', {
                relations: {},
                values: {
                    [f('client_name')]: name,
                    ...(limit !== null && { [credit_limit_projects_js_1.LINE]: limit }),
                },
            });
            const press = async (id, action) => w.said(w.world.invoke(`custom_project_action_${action}`, {
                recordId: id,
                expectedRevision: await w.revision(billed_shares_fixture_js_1.PROJECT, id),
            }));
            const write = async (type, what, id, patch) => w.said(w.world.invoke(`${type}_${what}`, {
                recordId: id,
                expectedRevision: await w.revision(`${billed_shares_fixture_js_1.NS}entity.${type}`, id),
                ...(patch && { patch }),
            }));
            const amount = (line, value) => write('custom_project_lines', 'update', line, {
                [f('project_lines_agreed')]: value,
            });
            const lineOf = async (project, value) => w.said(w.made('custom_project_lines_create', {
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [f('project_lines_line_number')]: '9',
                    [f('project_lines_phase')]: 'Extra',
                    [f('project_lines_agreed')]: value,
                },
                relations: { [billed_shares_fixture_js_1.PARENT]: project },
            }));
            /** The limit is asked by the refusal of one cent too much. */
            const room = async (of, value) => {
                const probe = await w.project('Probe', [['P', value]], of);
                const said = await press(probe.id, 'agree');
                if (said === 'done')
                    await press(probe.id, 'cancel');
                return said;
            };
            const goLive = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                return drafted.renderedDiff;
            };
            const old = [];
            await t.test('ten customers at 0 have no limit before and after the rule goes live', async () => {
                for (let k = 0; k < 10; k += 1)
                    old.push(await client(`Old ${String(k)}`, '0'));
                const limited = await client('Limited', '500');
                const drafted = await opened.service.draft(rule, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                const says = /Customers with 0 as their credit limit: 10 now\. .* every 0 that stands there then becomes empty, which goes on meaning no limit\./u;
                strict_1.default.match(drafted.renderedDiff, says);
                strict_1.default.match((await opened.service.reviewChange(drafted.patchId)).renderedDiff, says);
                strict_1.default.match((await opened.service.approve(drafted.patchId)).renderedDiff, says);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                const { rows } = await pool.query(`SELECT ${w.col(docgen_fixture_js_1.DOCGEN_BILL.client, credit_limit_projects_js_1.LINE)}::text AS limit FROM ${w.table(docgen_fixture_js_1.DOCGEN_BILL.client)}
                WHERE record_id = ANY($1::uuid[]) OR record_id = $2 ORDER BY 1`, [old, limited]);
                strict_1.default.deepEqual(rows.map(({ limit }) => limit && Number(limit)), [500, ...Array(10).fill(null)]);
                for (const [k, one] of old.entries())
                    strict_1.default.equal(await room(one, '1000000'), 'done', `customer ${String(k)}`);
                // Only a 0.00 somebody enters now is nothing on credit.
                const set = await w.world.invoke('custom_client_update', {
                    recordId: old[0],
                    expectedRevision: await w.revision(docgen_fixture_js_1.DOCGEN_BILL.client, old[0]),
                    patch: { [credit_limit_projects_js_1.LINE]: '0' },
                });
                strict_1.default.equal(set.outcome, 'succeeded');
                strict_1.default.match(await room(old[0], '0.01'), /The limit is CAD 0\.00, so CAD 0\.01 is over\./u);
            });
            await t.test('agreed work that begins to count for more is asked again, and less never is', async () => {
                const of = await client('Edits', '1000');
                const job = await w.project('Job 1', [['Frame', '100']], of);
                strict_1.default.equal(await press(job.id, 'agree'), 'done');
                const [line] = job.lines;
                const over = /Job 1 goes over the credit limit of Edits\. .* The limit is CAD 1,000\.00, so CAD (\S+) is over\. Nothing was changed\.$/u;
                strict_1.default.equal(over.exec(await amount(line, '10000'))?.[1] ??
                    (await amount(line, '10000')), '9,000.00');
                strict_1.default.equal(over.exec(await amount(line, '1000.01'))?.[1], '0.01');
                strict_1.default.equal(await amount(line, '1000'), 'done');
                // A line that is added counts as an edit, and one brought back.
                strict_1.default.equal(over.exec(await lineOf(job.id, '0.01'))?.[1], '0.01');
                strict_1.default.equal(await amount(line, '900'), 'done');
                strict_1.default.equal(await lineOf(job.id, '100').then((s) => s.length > 0), true);
                const extra = (await pool.query(`SELECT record_id::text AS id FROM ${w.table(`${billed_shares_fixture_js_1.NS}entity.custom_project_lines`)}
                  WHERE ${w.rel(billed_shares_fixture_js_1.PARENT)}=$1 AND record_id<>$2`, [job.id, line])).rows[0].id;
                strict_1.default.equal(await write('custom_project_lines', 'archive', extra), 'done');
                strict_1.default.equal(await amount(line, '950'), 'done');
                strict_1.default.equal(over.exec(await write('custom_project_lines', 'restore', extra))?.[1], '50.00');
                // Another currency is another figure.
                strict_1.default.match(await write('custom_project', 'update', job.id, {
                    [f('project_currency')]: 'USD',
                }), /is in USD and the credit limit of the customer is in CAD/u);
                // The limit is lowered below what is agreed: a lower amount goes
                // through although it is still over, a higher one does not.
                await w.world.invoke('custom_client_update', {
                    recordId: of,
                    expectedRevision: await w.revision(docgen_fixture_js_1.DOCGEN_BILL.client, of),
                    patch: { [credit_limit_projects_js_1.LINE]: '500' },
                });
                strict_1.default.equal(await amount(line, '800'), 'done');
                strict_1.default.equal(over.test(await amount(line, '801')), false);
                strict_1.default.match(await amount(line, '801'), /CAD 301\.00 is over/u);
                // Work that is not agreed is written freely.
                strict_1.default.equal(await press(job.id, 'back'), 'done');
                strict_1.default.equal(await amount(line, '99999'), 'done');
            });
            await t.test('an amount that is not filled in stops', async () => {
                const of = await client('Unknown', '1000');
                const job = await w.project('Job 6', [['Frame', '5']], of);
                strict_1.default.equal(await press(job.id, 'agree'), 'done');
                strict_1.default.match(await amount(job.lines[0], null), /cannot be worked out: “Agreed” is not filled in on Job 6\./u);
                await pool.query(`UPDATE ${w.table(`${billed_shares_fixture_js_1.NS}entity.custom_project_lines`)} SET ${w.col(`${billed_shares_fixture_js_1.NS}entity.custom_project_lines`, f('project_lines_agreed'))}=NULL WHERE record_id=$1`, [job.lines[0]]);
                strict_1.default.match(await room(of, '1'), /cannot be worked out: “Agreed” is not filled in on Project Job 6\./u);
                // Filled in again it is asked, and fits.
                strict_1.default.equal(await amount(job.lines[0], '7'), 'done');
                strict_1.default.equal(await room(of, '993'), 'done');
            });
            await t.test('cancelled and archived work leaves the sum at once, and back in it is asked', async () => {
                const of = await client('Leaves', '1000');
                const first = await w.project('Job 2', [['Frame', '1000']], of);
                strict_1.default.equal(await press(first.id, 'agree'), 'done');
                strict_1.default.match(await room(of, '1'), /agreed and not billed CAD 1,000\.00/u);
                strict_1.default.equal(await press(first.id, 'cancel'), 'done');
                strict_1.default.equal(await room(of, '1000'), 'done');
                const second = await w.project('Job 3', [['Frame', '1000']], of);
                strict_1.default.equal(await press(second.id, 'agree'), 'done');
                strict_1.default.equal(await write('custom_project_lines', 'archive', second.lines[0]), 'done');
                strict_1.default.equal(await room(of, '1000'), 'done');
                strict_1.default.equal(await write('custom_project', 'archive', second.id), 'done');
                const third = await w.project('Job 4', [['Frame', '600']], of);
                strict_1.default.equal(await press(third.id, 'agree'), 'done');
                strict_1.default.equal(await write('custom_project', 'restore', second.id), 'done');
                strict_1.default.match(await write('custom_project_lines', 'restore', second.lines[0]), /agreed and not billed CAD 600\.00, Job 3 CAD 1,000\.00: .* CAD 600\.00 is over/u);
            });
            await t.test('a second type begins no limit again', async () => {
                // old[0] stands at 0.00, entered by a person: it stays so.
                const review = await goLive(credit_limit_projects_js_1.smallRule);
                strict_1.default.match(review, /Project records count in the same way/u);
                strict_1.default.doesNotMatch(review, /Customers with 0/u);
                strict_1.default.match(await room(old[0], '0.01'), /CAD 0\.01 is over/u);
            });
            await t.test('a step of another action, and a second type, keep to the same limit', async () => {
                const of = await client('Steps', '1000');
                const job = await w.project('Job 7', [['Frame', '700']], of);
                const offer = await w.made('custom_offer_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [`${billed_shares_fixture_js_1.NS}field.custom_offer_name`]: 'Offer 7' },
                    relations: { [`${billed_shares_fixture_js_1.NS}relation.custom_offer_project`]: job.id },
                });
                const accept = `${billed_shares_fixture_js_1.NS}operation.custom_offer_action_accept`;
                const manager = {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                };
                const accepted = () => w.said(app.runtime.entry.run(manager, async (view) => {
                    const { operationGateway: gateway, operationMediation } = app.runtime;
                    const prepared = await gateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), accept, offer, agent_world_js_1.COMPANY);
                    return gateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: accept,
                        input: prepared.input ?? null,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: prepared.grant ?? null,
                    }, operationMediation.issueInvocation(view, 'UI'));
                }));
                const small = await w.made('custom_small_job_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${billed_shares_fixture_js_1.NS}field.custom_small_job_name`]: 'Small 1',
                        [`${billed_shares_fixture_js_1.NS}field.custom_small_job_price`]: '300.01',
                    },
                    relations: { [`${billed_shares_fixture_js_1.NS}relation.custom_small_job_client`]: of },
                });
                const smallMove = async (what, more = {}) => w.said(w.world.invoke(`custom_small_job_${what}`, {
                    recordId: small,
                    expectedRevision: await w.revision(credit_limit_projects_js_1.SMALL, small),
                    ...more,
                }));
                strict_1.default.equal(await smallMove('action_take_on'), 'done');
                strict_1.default.notEqual(await accepted(), 'done');
                strict_1.default.match(await press(job.id, 'agree'), /agreed and not billed CAD 300\.01, Job 7 CAD 700\.00: .* CAD 0\.01 is over/u);
                const price = (value) => smallMove('update', {
                    patch: { [`${billed_shares_fixture_js_1.NS}field.custom_small_job_price`]: value },
                });
                strict_1.default.equal(await price('300'), 'done');
                strict_1.default.equal(await accepted(), 'done');
                strict_1.default.match(await price('300.01'), /agreed and not billed CAD 700\.00, Small 1 CAD 300\.01: .* CAD 0\.01 is over/u);
            });
            await t.test('a share or a deposit that is billed is not counted twice with its work', async () => {
                const of = await client('Shares', '10000');
                const job = await w.project('Job 5', [['Frame', '10000', '2000']], of);
                strict_1.default.equal(await press(job.id, 'agree'), 'done');
                const figures = async () => /credits CAD (\S+), agreed and not billed CAD (\S+), Probe/u
                    .exec(await room(of, '0.01'))
                    ?.slice(1);
                strict_1.default.deepEqual(await figures(), ['0.00', '10,000.00']);
                const { documentId } = await w.press(job, ['40']);
                strict_1.default.deepEqual(await figures(), ['0.00', '10,000.00'], 'a draft');
                strict_1.default.equal(await w.issue(documentId, '4000'), 'succeeded');
                strict_1.default.deepEqual(await figures(), ['4,000.00', '6,000.00']);
                // What is billed cannot be raised at all.
                strict_1.default.match(await amount(job.lines[0], '10000.01'), /on issued invoice/u);
                await w.cancel(documentId);
                strict_1.default.deepEqual(await figures(), ['0.00', '10,000.00']);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
