"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-356 (estimate 330 s)
/**
 * CI-SPEED-1: part 1 of 3 of staff-published-assignment.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-published-assignment-suite.ts.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const pg_1 = __importDefault(require("pg"));
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const item_flow_js_1 = require("../../packages/canonical-model/src/item-flow.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const staff_published_assignment_suite_js_1 = require("../helpers/staff-published-assignment-suite.js");
(0, node_test_1.default)('a signed-in owner seated at install assigns the role that covers a published stock action, never to themself', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { realm: r, pool } = f;
        const { tenantId, environmentId } = r;
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const { stock, live, owner, customer, supplier, item } = await (0, staff_published_assignment_suite_js_1.publishStockAction)(f);
            const issuePair = [stock.issuePermissionId, stock.slipEntityId];
            const admin = (await pool.query(`SELECT version::text, release_id::text, grants
               FROM north_star_internal.staff_role_catalog($1,$2)
              WHERE role_key='admin'`, [tenantId, environmentId])).rows;
            strict_1.default.equal(admin.length, 1);
            strict_1.default.equal(admin[0].release_id, live.release);
            strict_1.default.equal(admin[0].grants.filter(([p, res]) => p === issuePair[0] && res === issuePair[1]).length, 1, 'the published Admin version does not cover the issue action');
            const adminVersion = admin[0].version;
            // The owner invites a second staff member, who enrolls on a device
            // of their own.
            await ownerPage.goto(r.identityOrigin + '/staff');
            await ownerPage
                .getByLabel('Staff name', { exact: true })
                .fill('Stock clerk');
            await ownerPage
                .getByLabel('Verified recovery contact')
                .fill('attended handoff');
            await ownerPage
                .getByRole('button', { name: 'Invite staff member' })
                .click();
            const link = ownerPage.getByLabel('Enrollment link');
            await link.waitFor();
            const memberToken = (await link.inputValue()).split('#invite=')[1];
            const memberContext = await browser.newContext();
            const memberPage = await memberContext.newPage();
            memberPage.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(memberContext, memberPage);
            await (0, staff_browser_sign_in_js_1.enroll)(memberPage, f, memberToken);
            const member = (await pool.query(`SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Stock clerk' AND status='active'`, [tenantId, environmentId])).rows;
            strict_1.default.equal(member.length, 1);
            const subject = member[0].principal_id;
            const grantedCompanies = async (pair) => (await pool.query(`SELECT m.legal_entity_id::text AS company FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                  AND (g.permission_id,g.resource_id)=($4,$5)`, [tenantId, environmentId, subject, ...pair])).rows.map(({ company }) => company);
            const holdsIssue = async () => (await grantedCompanies(issuePair)).length;
            strict_1.default.equal(await holdsIssue(), 0);
            // The owner's own signed-in session, on the decisions page.
            await ownerPage.goto(r.identityOrigin + '/decisions');
            const call = (path, body) => ownerPage.evaluate(async ({ path, body }) => {
                const res = await fetch(path, {
                    method: 'POST',
                    credentials: 'same-origin',
                    redirect: 'error',
                    headers: {
                        'content-type': 'application/json',
                        'x-erp-csrf': document
                            .querySelector('meta[name=csrf]')
                            .getAttribute('content'),
                    },
                    body: JSON.stringify(body),
                });
                return { status: res.status, body: await res.json() };
            }, { path, body });
            // The same session is accepted where it needs no grant authority.
            const choices = await call('/choices', {});
            strict_1.default.equal(choices.status, 200, JSON.stringify(choices));
            strict_1.default.ok(Array.isArray(choices.body));
            const refused = {
                status: 403,
                body: { message: 'Staff access could not be verified.' },
            };
            // OWNER-SEAT-1: the install step recorded the owner's licence to
            // assign, so the company roles are offered without operator setup.
            const offered = await call('/company-roles', { company: f.company });
            strict_1.default.equal(offered.status, 200, JSON.stringify(offered));
            strict_1.default.ok(offered.body.some((row) => row.version === adminVersion), 'the seated owner was not offered the published Admin version');
            // Never to themself: 0118's self-assignment refusal still holds.
            strict_1.default.deepEqual(await call('/review', {
                kind: 'grant',
                outcome: 'grant',
                company: f.company,
                targets: [owner, adminVersion],
            }), refused, 'the owner reviewed an assignment of a role to themself');
            const facts = (await pool.query(`SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS owner,
                    (SELECT count(*)::int FROM platform.release_approver_eligibility_events
                      WHERE tenant_id=$1 AND principal_id=$3 AND eligible) AS eligibility,
                    north_star_internal.staff_membership_within_ceiling($1,$2,$3,$4,$5::jsonb) AS ceiling,
                    (SELECT count(*)::int FROM platform.staff_decision_proofs
                      WHERE tenant_id=$1 AND environment_id=$2 AND decision_kind='grant') AS proofs,
                    (SELECT count(*)::int FROM platform.current_policy_memberships
                      WHERE tenant_id=$1 AND environment_id=$2 AND staff_company_assignment) AS assignments`, [
                tenantId,
                environmentId,
                owner,
                f.company,
                JSON.stringify(admin[0].grants),
            ])).rows[0];
            strict_1.default.deepEqual(facts, {
                owner: true,
                eligibility: 1,
                ceiling: true,
                proofs: 0,
                assignments: 0,
            });
            strict_1.default.equal(await holdsIssue(), 0);
            // The licence is what lets a staff owner grant (0118:83-85). An owner
            // WITHOUT eligibility cannot assign: disclosed fixture state withdraws
            // it (an operator-written `false` event), the same session is refused,
            // and a second fixture event restores it for the rest of the test.
            const eligibility = (eligible) => pool.query('SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)', [tenantId, owner, eligible, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
            await eligibility(false);
            strict_1.default.deepEqual(await call('/company-roles', { company: f.company }), refused, 'the owner was offered company roles without grant authority');
            strict_1.default.deepEqual(await call('/review', {
                kind: 'grant',
                outcome: 'grant',
                company: f.company,
                targets: [subject, adminVersion],
            }), refused, 'the owner reviewed the Admin assignment without grant authority');
            await eligibility(true);
            // The member signs in to the ERP with their own passkey. Their
            // eligibility is read through that issued session.
            await (0, staff_browser_sign_in_js_1.signIn)(memberPage, f);
            const memberSession = (await memberContext.cookies(r.erpOrigin)).find((c) => c.name === '__Host-erp-session');
            strict_1.default.ok(memberSession, 'the member has no signed-in ERP session');
            const signedIn = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, memberSession.value);
            const available = () => Promise.all([stock.takeOperationId, stock.issueOperationId].map((operation) => signedIn.entry.run({}, (view) => {
                strict_1.default.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(view, [operation], f.company);
            })));
            const assignedRole = async () => (await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                  AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, subject, f.company])).rows.map((row) => row.role);
            strict_1.default.deepEqual(await available(), ['ineligible', 'ineligible']);
            // One verified role, one pre-existing item and two independent
            // designs. Exercise the same member session across all decisions.
            const memberCommands = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, memberSession.value);
            const prepareOrder = async (order, relation, party, header, values) => {
                const entity = staff_published_assignment_suite_js_1.ns + 'entity.' + order;
                const permission = staff_published_assignment_suite_js_1.ns + 'permission.' + order + '_create';
                strict_1.default.equal(admin[0].grants.filter(([p, res]) => p === permission && res === entity).length, 1);
                const createOrder = () => memberCommands.create(order, { name: 'Assigned order', ...header }, { location: f.locationId, [relation]: party });
                const partyColumn = (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns + 'relation.' + order + '_' + relation + '/target-record-id');
                const stateColumn = (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns + 'derived_state_field.machine.' + order);
                const stored = async () => (await pool.query(`SELECT record_id::text, revision::text, legal_entity_id::text, ${partyColumn} AS party, ${stateColumn} AS state
               FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', entity)}
              WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`, [tenantId, environmentId])).rows;
                const denied = {
                    code: 'SEMANTIC_OPERATION_POLICY_DENIED',
                    operationId: staff_published_assignment_suite_js_1.ns + 'operation.' + order + '_create',
                    pinnedReleaseId: live.release,
                };
                // Compare with all existing rows, including any already archived.
                const baseline = await stored();
                await strict_1.default.rejects(createOrder(), denied, 'the member created an order before assignment');
                strict_1.default.deepEqual(await stored(), baseline);
                return async function openAssignedOrder() {
                    const assigned = await createOrder();
                    const expected = (revision, state) => [
                        ...baseline,
                        {
                            record_id: assigned,
                            revision,
                            legal_entity_id: f.company,
                            party,
                            state: staff_published_assignment_suite_js_1.ns + 'state.' + order + '_' + state,
                        },
                    ].sort((a, b) => a.record_id.localeCompare(b.record_id));
                    strict_1.default.deepEqual(await stored(), expected('1', 'draft'), 'the assigned member left no stored order');
                    const readBack = await signedIn.entry.run({}, (view) => {
                        strict_1.default.equal(view.principalId, subject);
                        strict_1.default.equal(view.release.releaseId, live.release);
                        return signedIn.queryGateway.invoke(view, {
                            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                            queryId: staff_published_assignment_suite_js_1.ns + 'query.' + order + '_get',
                            arguments: {
                                recordId: assigned,
                                [staff_published_assignment_suite_js_1.ns + 'parameter.' + order + '_get_legal_entity_scope']: f.company,
                            },
                        });
                    });
                    strict_1.default.equal(readBack.outcome, 'exact');
                    strict_1.default.deepEqual(readBack.records.map((record) => [
                        record.recordId,
                        record.revision,
                        record.values[staff_published_assignment_suite_js_1.ns + 'field.' + order + '_name'],
                    ]), [[assigned, 1, 'Assigned order']]);
                    // The member adds a product and opens the order before revocation.
                    const line = await memberCommands.create(order + '_lines', { description: 'Pieces', line_number: '1', ...values }, { parent: assigned, product: item });
                    await memberCommands.invoke(order + '_action_open', {
                        recordId: assigned,
                        expectedRevision: 1,
                    });
                    strict_1.default.deepEqual(await stored(), expected('2', 'open'));
                    const lines = entity + '_lines';
                    const link = (name) => (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns +
                        'relation.' +
                        order +
                        '_lines_' +
                        name +
                        '/target-record-id');
                    const amount = (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns + 'field.' + order + '_lines_requested');
                    strict_1.default.deepEqual((await pool.query(`SELECT ${link('parent')} AS parent, ${link('product')} AS product, trim_scale(${amount})::text AS requested
             FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', lines)}
             WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4 AND archived_at IS NULL`, [tenantId, environmentId, f.company, line])).rows, [
                        {
                            parent: assigned,
                            product: item,
                            requested: values.requested,
                        },
                    ]);
                    return async function checkRevoked() {
                        await strict_1.default.rejects(createOrder(), denied, 'the member created an order after revocation');
                        strict_1.default.deepEqual(await stored(), expected('2', 'open'), 'a denied write changed the stored orders');
                    };
                };
            };
            const sell = await prepareOrder('custom_dispatch_orders', 'customer', customer, {}, { requested: '6' });
            const buy = await prepareOrder('custom_source_requests', 'supplier', supplier, { currency: 'CAD' }, { requested: '10', unit: 'EA', unit_rate: '3', amount: '30' });
            // The owner decides on the decisions page and confirms with the
            // owner's passkey; the verifier login then applies the proof.
            const verifier = new pg_1.default.Pool({
                ...pool.options,
                user: 'north_star_activation_verifier',
            });
            try {
                const decide = async (choose) => {
                    await ownerPage.goto(r.identityOrigin + '/decisions');
                    await choose();
                    await ownerPage
                        .getByRole('button', { name: 'Review terms' })
                        .click();
                    const confirm = ownerPage.getByRole('button', {
                        name: 'Confirm with passkey',
                    });
                    await ownerPage.waitForFunction(() => !document.querySelector('button[value=decision]').disabled);
                    await confirm.click();
                    const confirmed = ownerPage.getByText(/Confirmed\. Decision reference /u);
                    await confirmed.waitFor();
                    const proof = (await confirmed.textContent())
                        .split('Decision reference ')[1]
                        .trim();
                    return proof;
                };
                const verify = async (proof) => {
                    const results = await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r);
                    strict_1.default.deepEqual(results
                        .filter((row) => 'proof' in row && row.proof === proof)
                        .map((row) => row.status), ['recorded'], 'the verifier did not record the signed decision');
                };
                const fill = async (kind) => {
                    await ownerPage.locator('select[name=kind]').selectOption(kind);
                    await ownerPage.locator('textarea[name=targets]').fill(subject);
                    await ownerPage.locator('input[name=company]').fill(f.company);
                };
                const granted = await decide(async () => {
                    await fill('grant');
                    await ownerPage
                        .getByRole('button', { name: 'Find company staff roles' })
                        .click();
                    await ownerPage
                        .getByRole('button', { name: 'Admin', exact: true })
                        .click();
                    strict_1.default.deepEqual((await ownerPage.locator('textarea[name=targets]').inputValue()).split('\n'), [subject, adminVersion], 'the offered Admin role is not the published version');
                });
                strict_1.default.deepEqual(await available(), ['ineligible', 'ineligible']);
                strict_1.default.deepEqual(await assignedRole(), []);
                await verify(granted);
                strict_1.default.deepEqual(await assignedRole(), [adminVersion]);
                strict_1.default.equal(await holdsIssue(), 1);
                strict_1.default.deepEqual(await available(), ['eligible', 'eligible'], 'the verified grant did not make the published action available');
                // Check the two actual header controls on both owner-published
                // order forms without supplying any IDs through the form.
                for (const [order, party, term] of [
                    ['custom_source_requests', 'supplier', 'Supplier A'],
                    ['custom_dispatch_orders', 'customer', 'Customer A'],
                ]) {
                    const surface = staff_published_assignment_suite_js_1.ns + 'surface.' + order + '_form';
                    const url = new URL('/', r.erpOrigin);
                    url.searchParams.set('surface', surface);
                    await memberPage.goto(url.href);
                    const editor = memberPage.locator('form#draft-editor-form');
                    if (!(await editor.count())) {
                        await memberPage
                            .locator(`a.workspace-company[data-legal-entity-id="${f.company}"]`)
                            .click();
                        if (!(await editor.count()))
                            await memberPage
                                .locator(`a[href*="${encodeURIComponent(surface)}"][href*="${f.company}"]`)
                                .first()
                                .click();
                    }
                    await editor.waitFor({ state: 'attached' });
                    for (const [link, text] of [
                        ['location', 'North depot'],
                        [party, term],
                    ]) {
                        const relation = staff_published_assignment_suite_js_1.ns + 'relation.' + order + '_' + link;
                        const box = memberPage.locator(`input[data-reference-search][name$=":${relation}"]`);
                        const picker = memberPage
                            .locator('[data-reference-field]')
                            .filter({ has: box });
                        strict_1.default.equal(await box.count(), 1, 'missing ' + relation);
                        const name = await box.getAttribute('name');
                        strict_1.default.ok(name);
                        // Focus searches all records. Typing then searches for the
                        // seeded record. Check the response for each distinct term.
                        for (const search of ['', text]) {
                            // This fixture alternates servers on each root request.
                            // Route each search back to the server holding the draft.
                            strict_1.default.ok(await memberPage.evaluate(async () => (await fetch(location.href)).ok));
                            const [response] = await Promise.all([
                                memberPage.waitForResponse((res) => {
                                    const request = res.request();
                                    return (request.method() === 'POST' &&
                                        new URLSearchParams(request.postData() ?? '').get(name) === search);
                                }),
                                search ? box.fill(search) : box.focus(),
                            ]);
                            strict_1.default.equal(response.headers()['x-rain-fragment'], 'fragment', relation);
                            strict_1.default.equal(response.status(), 422, relation + ' search status');
                            const seq = new URLSearchParams(response.request().postData() ?? '').get('draftLookupSeq');
                            strict_1.default.ok(seq);
                            const alert = picker.locator(`[data-reference-lookup][data-reference-seq="${seq}"] [role="alert"]`);
                            await alert.waitFor();
                            strict_1.default.equal(await alert.getAttribute('data-message'), 'OPERATION_PERMISSION_DENIED', relation);
                            strict_1.default.match(await alert.innerText(), /Access denied/);
                            strict_1.default.equal(await picker
                                .locator('[role="option"].reference-option')
                                .count(), 0, relation);
                        }
                    }
                }
                // Opening an order is a commitment, not a receipt or an issue.
                // Check directly against the movement journal, independently of
                // the employee's permission to see aggregate stock figures.
                const checkNoMovements = async () => {
                    const effects = await pool.query(`SELECT movement_id FROM platform.inventory_movement_facts
               WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 AND item_id=$4`, [tenantId, environmentId, f.company, item]);
                    strict_1.default.deepEqual(effects.rows, [], 'unexpected movement for the ordered item');
                };
                // The employee can read the order totals separately. Reuse both
                // published totals and every sum they require, including the
                // original order types. Usable and Projected need location status
                // and are deliberately outside this read.
                const figures = await signedIn.entry.run({}, async (view) => {
                    const list = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((surface) => surface.surfaceId === staff_published_assignment_suite_js_1.ns + 'surface.item_stock_list')?.list;
                    strict_1.default.ok(list);
                    return (0, list_declaration_js_1.figuresArgument)(list, undefined);
                });
                strict_1.default.ok(figures?.totals);
                const ids = (0, item_flow_js_1.itemFlowFigureIds)('northstar.app', 'item_stock_list');
                const totals = figures.totals.filter((t) => [ids.onOrder, ids.committed].includes(t.figureId));
                strict_1.default.equal(totals.length, 2);
                const needed = new Set(totals.flatMap((t) => [...t.plus, ...t.minus].map((term) => {
                    strict_1.default.ok('figureId' in term);
                    return term.figureId;
                })));
                strict_1.default.ok(needed.has(ids.incoming) && needed.has(ids.openDemand));
                const sums = figures.sums.filter((sum) => needed.has(sum.figureId));
                strict_1.default.equal(sums.length, needed.size);
                strict_1.default.equal(sums.filter((sum) => sum.figureId.startsWith(ids.flowPrefix))
                    .length, 2);
                const readOrders = (full = false) => signedIn.entry.run({}, (view) => {
                    strict_1.default.equal(view.principalId, subject);
                    strict_1.default.equal(view.release.releaseId, live.release);
                    return signedIn.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: staff_published_assignment_suite_js_1.ns + 'query.item_stock_list',
                        arguments: {
                            includeArchived: false,
                            [staff_published_assignment_suite_js_1.ns + 'parameter.item_stock_list_legal_entity_scope']: f.company,
                            list: {
                                cursor: null,
                                matchMode: 'substring',
                                pageSize: 50,
                                relationLabels: [],
                                schemaVersion: 'northstar.shared-list-query/v1',
                                search: '',
                                sort: [],
                                figures: full ? figures : { sums, totals },
                            },
                        },
                    });
                });
                const checkOrders = async (onOrder, committed) => {
                    const result = await readOrders();
                    strict_1.default.equal(result.outcome, 'exact');
                    const rows = result.records.filter((row) => row.recordId === item);
                    strict_1.default.equal(rows.length, 1);
                    const values = rows[0].values;
                    strict_1.default.deepEqual([values[ids.onOrder], values[ids.committed]], [onOrder, committed]);
                    strict_1.default.equal(values[ids.projected], undefined);
                    strict_1.default.equal(values[ids.usable], undefined);
                };
                await checkNoMovements();
                await checkOrders('0', '0');
                const denyPurchase = await buy();
                await checkNoMovements();
                await checkOrders('10', '0');
                const denySale = await sell();
                await checkNoMovements();
                await checkOrders('10', '6');
                // These published reference lists have no company parameter.
                // Check the employee's actual company grants and ask each list
                // directly, so a single failed stock figure cannot hide the other
                // blockers for filling out the order form.
                for (const resource of ['location', 'party', 'item']) {
                    const pair = [
                        staff_published_assignment_suite_js_1.ns + 'permission.' + resource + '_read',
                        staff_published_assignment_suite_js_1.ns + 'entity.' + resource,
                    ];
                    strict_1.default.deepEqual(await grantedCompanies(pair), [f.company], resource + ' read must be granted for this company alone');
                    const queryId = staff_published_assignment_suite_js_1.ns + 'query.' + resource + '_list';
                    await strict_1.default.rejects(signedIn.entry.run({}, (view) => {
                        strict_1.default.equal(view.principalId, subject);
                        strict_1.default.equal(view.release.releaseId, live.release);
                        return signedIn.queryGateway.invoke(view, {
                            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                            queryId,
                            arguments: {
                                includeArchived: false,
                                list: {
                                    cursor: null,
                                    matchMode: 'substring',
                                    pageSize: 1,
                                    relationLabels: [],
                                    schemaVersion: 'northstar.shared-list-query/v1',
                                    search: '',
                                    sort: [],
                                },
                            },
                        });
                    }), {
                        code: 'SEMANTIC_QUERY_POLICY_DENIED',
                        queryId,
                        pinnedReleaseId: live.release,
                    });
                }
                await strict_1.default.rejects(readOrders(true), {
                    code: 'SEMANTIC_QUERY_POLICY_DENIED',
                    queryId: staff_published_assignment_suite_js_1.ns + 'query.location_list',
                    pinnedReleaseId: live.release,
                });
                const revoked = await decide(() => fill('revoke'));
                strict_1.default.deepEqual(await available(), ['eligible', 'eligible']);
                await verify(revoked);
                strict_1.default.deepEqual(await assignedRole(), [], 'the verified revocation left the company assignment');
                strict_1.default.equal(await holdsIssue(), 0);
                strict_1.default.deepEqual(await available(), ['ineligible', 'ineligible'], 'the verified revocation left the published action available');
                await denySale();
                await denyPurchase();
                await checkNoMovements();
                await strict_1.default.rejects(readOrders(), {
                    code: 'SEMANTIC_QUERY_POLICY_DENIED',
                    pinnedReleaseId: live.release,
                });
            }
            finally {
                await verifier.end();
            }
        }
        finally {
            await browser.close();
        }
    }, { drafts: true });
});
