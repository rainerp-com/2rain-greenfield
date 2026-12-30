"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-844 (estimate 600 s)
/**
 * BATCH-284, a company's own code works together (RULE ZERO): a boatyard has a
 * record type of its own that no code names, and makes all of this in a real
 * browser. A query finds the dear wherries nobody has surveyed; a list of its own
 * shows its rows; a drawing stands over the same rows, each with a link to its
 * record; a workflow reads the same query and proposes a day; the part and the
 * button for the yes, and one list of all that waits, are put there by clicking.
 *
 * Ana sees every wherry, Ben only the one he keeps. Whose program gave the rows,
 * and that Ben's are his own alone, stands wherever the rows stand, and nothing
 * tells him that there are others. Later he may read them all and change none:
 * he hears nothing of what is asked. No day is set before a person says yes.
 *
 * By hand: dear is more than 500.00. Of 800.00, 900.00 (Ben's) and 100.00 two are
 * dear; the fourth, 700.00, makes it three and starts the workflow.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const drafting_kind_choice_js_1 = require("../../apps/web/test/browser/drafting-kind-choice.js");
const company_query_js_1 = require("../../packages/canonical-model/src/company-query.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const WHERRY = 'custom_wherries';
const entity = `${agent_world_js_1.NS}:entity.${WHERRY}`;
const field = (local) => `${agent_world_js_1.NS}:field.${WHERRY}_${local}`;
const SURVEY = field('survey_on');
const UPDATE = `${agent_world_js_1.NS}:operation.${WHERRY}_update`;
const PAGE = `${agent_world_js_1.NS}:surface.${WHERRY}_detail`;
const DAY = '2030-01-04';
const SAYS = 'It is dear, and nobody has surveyed it.';
/** The company as it stands: its type, and a role kept to its own. */
const YARD = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Wherries',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Worth', type: 'decimal', scale: 2 },
                    { label: 'Survey on', type: 'date' },
                ],
            },
            {
                kind: 'addLink',
                entity,
                label: 'Keeper',
                target: `${agent_world_js_1.NS}:entity.party`,
                required: false,
            },
        ],
    },
    company_query_fixture_js_1.seesKeepers,
    { ...(0, role_reads_fixture_js_1.hide)(WHERRY), ownBy: `${agent_world_js_1.NS}:relation.${WHERRY}_keeper` },
];
const dear = (0, company_query_fixture_js_1.compiledQuery)({
    logicBlockId: 'dear-wherries',
    label: 'Dear wherries nobody surveyed',
    description: 'Worth more than 500.00, without a day for a survey.',
    inputs: [
        {
            key: 'all',
            label: 'Wherries',
            type: 'rows',
            columns: [
                { key: 'id', label: 'Wherry', type: 'text' },
                { key: 'worth', label: 'Worth', type: 'integer', optional: true },
                { key: 'survey', label: 'Survey on', type: 'date', optional: true },
            ],
        },
    ],
    outputs: [
        {
            key: 'found',
            label: 'Dear wherries',
            type: 'rows',
            columns: [
                { key: 'which', label: 'Wherry', type: 'text' },
                { key: 'worth', label: 'Worth', type: 'integer' },
            ],
        },
    ],
    body: 'return { found: input.all.flatMap(({ id, worth, survey }) => worth !== null && worth > 50000 && survey === null ? [{ which: id, worth }] : []) };',
    examples: [
        {
            label: 'One of three',
            input: {
                all: [
                    { id: 'a', worth: 80000, survey: null },
                    { id: 'b', worth: 80000, survey: '2030-01-04' },
                    { id: 'c', worth: null, survey: null },
                ],
            },
            output: { found: [{ which: 'a', worth: 80000 }] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'all',
                from: { kind: 'records', queryId: `${agent_world_js_1.NS}:query.${WHERRY}_list` },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'worth', of: field('worth'), decimals: 2 },
                    { key: 'survey', of: SURVEY },
                ],
                most: 200,
                onlyOwn: true,
            },
        ],
        gives: {
            kind: 'rows',
            port: 'found',
            row: 'One wherry.',
            columns: [
                { key: 'which', value: { kind: 'record', typeId: entity } },
                {
                    key: 'worth',
                    value: { kind: 'money', currency: 'CAD', decimals: 2 },
                },
            ],
            standsFor: 'which',
        },
    },
});
/** What the assistant writes from the sentence below: only the model is a
 * script, everything after it is the way any draft goes. */
const SOURCE = (0, company_query_js_1.companyQuerySourceId)(dear.logicBlockId);
const WHICH = (0, company_query_js_1.companyQueryColumnId)(dear.logicBlockId, 'which');
const WORKFLOW = 'survey-the-dear';
const J = JSON.stringify;
const example = (0, node_crypto_1.randomUUID)();
const drafted = {
    kind: 'saveWorkflow',
    workflow: {
        schemaVersion: 'v6',
        workflowId: WORKFLOW,
        trigger: {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: entity,
        },
        grants: {
            operations: [],
            queries: [],
            proposes: [UPDATE],
            reads: [SOURCE],
        },
    },
    body: `
  const dear = sdk.query(${J(SOURCE)}, {});
  if (dear.outcome !== 'exact') return;
  if (!dear.records.some(({ values }) => values[${J(WHICH)}] === ${J(`${entity} `)} + event.recordId)) return;
  const asked = sdk.propose(${J(UPDATE)}, { recordId: event.recordId, patch: ${J({ [SURVEY]: DAY })} }, ${J(SAYS)});
  sdk.waitFor([{ ticket: asked }]);
`,
    fixtures: [
        {
            event: {
                type: 'recordCreated',
                eventId: (0, node_crypto_1.randomUUID)(),
                recordTypeId: entity,
                recordId: example,
                legalEntityId: agent_world_js_1.COMPANY,
            },
            effects: [
                {
                    call: { kind: 'query', id: SOURCE, input: {} },
                    result: {
                        outcome: 'exact',
                        records: [
                            {
                                recordId: example,
                                values: { [WHICH]: `${entity} ${example}` },
                            },
                        ],
                    },
                },
                {
                    call: {
                        kind: 'propose',
                        act: UPDATE,
                        input: { recordId: example, patch: { [SURVEY]: DAY } },
                        says: SAYS,
                    },
                    result: 1,
                },
                {
                    call: { kind: 'waitFor', branches: [{ ticket: 1 }] },
                    result: {
                        branch: 0,
                        tickets: [{ ticket: 1, answer: 'declined', recordId: null }],
                    },
                },
            ],
        },
    ],
};
const MARK = 'Worked out by “Dear wherries nobody surveyed”, a program of your company';
const OWN = `Only from the records that are your own. ${MARK}`;
(0, node_test_1.default)('a query, a list, a drawing and a workflow over one made-up type, all by clicking', { timeout: 1_200_000 }, async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.installed)((authored) => authored, YARD);
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('company-code-together', compiledApplication);
    const boat = (name, worth, keeper) => w.made(WHERRY, { name, worth }, { keeper: keeper.worker });
    const tall = await boat('Tall wherry', '800', w.ana);
    const bens = await boat('Low wherry', '900', w.ben);
    await boat('Cheap wherry', '100', w.ana);
    const as = (user) => {
        const url = new URL(w.world.databaseUrl);
        url.username = user;
        return url.toString();
    };
    /** What the scripted model answers to the sentence that is asked next. */
    let answers = drafted;
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication,
        draftingProvider: () => Promise.resolve((0, drafting_kind_choice_js_1.scriptedDrafter)([
            () => ({
                toolCalls: [{ name: ai_draft_js_1.DRAFT_CUSTOMIZATION_TOOL, input: answers }],
            }),
        ])),
        workflowScheduler: {
            workerDatabaseUrl: as('north_star_workflow_worker'),
            runtimeDatabaseUrl: as('north_star_runtime'),
        },
    });
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    try {
        page.setDefaultTimeout(180_000);
        // The yard has two companies; a person first opens one of them.
        await page.goto(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${WHERRY}_list`,
            [`${agent_world_js_1.NS}:parameter.${WHERRY}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`);
        const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const customize = async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            await page.locator('main details').evaluateAll((all) => {
                for (const one of all)
                    one.open = true;
            });
        };
        /** Read as the approver reads it, and live. */
        const live = async () => {
            await page
                .locator('[data-customize-diff]')
                .waitFor()
                .catch(async () => strict_1.default.fail((await said()).slice(0, 2_000)));
            const read = await said();
            await page
                .getByRole('button', { name: 'Approve', exact: true })
                .click();
            await page.getByRole('button', { name: 'Activate now' }).click();
            await page.locator('[data-customize-result="activated"]').waitFor();
            return read;
        };
        /** A list over what the design works out, named by the company. */
        const listOver = async (source, name, columns) => {
            await customize();
            const picker = page.locator('[data-customize-form="saveListView"]');
            await picker
                .locator('select')
                .selectOption({ label: `New list: ${source}` });
            await picker.getByRole('button', { name: 'Set up view' }).click();
            const form = page.locator('[data-customize-form="savedView"]');
            await form.getByLabel('Name of the list').fill(name);
            await form.getByLabel('View name').fill('All of them');
            for (const box of await form
                .locator('input[name^="view_hide_"]:not([disabled])')
                .all())
                await box.setChecked(!columns.includes((await box.getAttribute('aria-label')).slice(5)));
            await form.getByRole('button', { name: 'Draft view' }).click();
            strict_1.default.match(await live(), new RegExp(`A new list, "${name}", in the menu`, 'u'));
        };
        const fromMenu = async (name) => {
            await page.goto(app.baseUrl);
            await page
                .locator('nav[data-nav-memory] details')
                .evaluateAll((groups) => {
                for (const group of groups)
                    group.open = true;
            });
            await page
                .getByRole('navigation', { name: 'Release navigation' })
                .getByRole('link', { name, exact: true })
                .first()
                .click();
            await page.waitForLoadState('load');
        };
        let limited = () => w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
        /** A sentence to the assistant, read and made live like any change. */
        const say = async (sentence, answer) => {
            answers = answer;
            await customize();
            const ask = page.locator('[data-customize-form="ask"]');
            await ask.locator('textarea').fill(sentence);
            await ask.getByRole('button', { name: 'Draft it' }).click();
            return live();
        };
        /** The same address, as another person of the company opens it. */
        const readAs = async (who, url, headers = {}) => {
            // Each change that goes live gives the demo roles their own names again.
            if (who === w.ben)
                await limited();
            const answer = await fetch(new URL(url, app.baseUrl), {
                headers: {
                    cookie: `northstar-demo-actor=${who.actor}`,
                    ...headers,
                },
            });
            return answer.text();
        };
        const FRAME = {
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
        };
        const frameOf = (html) => /<iframe class="drawing-frame" src="([^"]+)"/u
            .exec(html)?.[1]
            ?.replaceAll('&amp;', '&');
        let list = '';
        await t.test('the query, written and tried', async () => {
            await customize();
            await page
                .getByRole('button', { name: 'Set up a calculation' })
                .click();
            const { compiled, ...block } = dear;
            void compiled;
            const { uses, draws, ...typed } = (0, index_js_1.logicBlockForm)(block);
            strict_1.default.equal(uses + draws, '');
            const form = page.locator('[data-customize-form="logicBlock"]');
            for (const [name, value] of Object.entries(typed))
                await form.locator(`[name="${name}"]`).fill(value);
            await form
                .getByRole('button', { name: 'Try it with your records' })
                .click();
            const tried = page.locator('[data-query-trial="done"]');
            await tried.waitFor();
            strict_1.default.match(await tried.innerText(), /2 rows/u);
            await form.getByRole('button', { name: 'Draft calculation' }).click();
            strict_1.default.match(await live(), /Adds query “Dear wherries nobody surveyed”/u);
        });
        await t.test('a list of its rows, with whose program gave them', async () => {
            await listOver('Dear wherries nobody surveyed', 'Too dear', [
                'Wherry',
                'Worth',
            ]);
            await fromMenu('Too dear');
            const read = await said();
            strict_1.default.ok(read.includes(MARK), read);
            strict_1.default.ok(!read.includes('Only from the records'), read);
            strict_1.default.match(read, /Tall wherry 800\.00 CAD/u);
            strict_1.default.match(read, /Low wherry 900\.00 CAD/u);
            strict_1.default.doesNotMatch(read, /Cheap wherry/u);
            list = page.url();
            const his = await readAs(w.ben, list);
            strict_1.default.ok(his.includes(OWN), his.slice(0, 3_000));
            strict_1.default.match(his, /Low wherry/u);
            strict_1.default.doesNotMatch(his, /Tall wherry|Cheap wherry/u);
            strict_1.default.ok(!his.includes(tall), 'the ID of a record he may not see');
        });
        await t.test('a drawing over the same rows, with their links', async () => {
            await customize();
            const start = page.locator('[data-customize-form="drawView"]');
            await start
                .getByLabel('View')
                .selectOption({ label: 'Too dear, All of them' });
            await start.getByRole('button', { name: 'Start a drawing' }).click();
            await page.getByRole('button', { name: 'Run examples' }).click();
            await page.locator('[data-logic-check="passed"]').waitFor();
            await page.getByRole('button', { name: 'Draft drawing' }).click();
            strict_1.default.match(await live(), /can change, send, post and approve nothing/u);
            const hers = frameOf(await readAs(w.ana, list));
            const his = frameOf(await readAs(w.ben, list));
            strict_1.default.ok(hers && his);
            const seen = await readAs(w.ana, hers, FRAME);
            strict_1.default.equal(seen.split(MARK).length, 3, seen.slice(0, 2_000));
            strict_1.default.match(seen, /Tall wherry/u);
            strict_1.default.ok(seen.includes(tall) && seen.includes(bens));
            const own = await readAs(w.ben, his, FRAME);
            strict_1.default.equal(own.split(OWN).length, 3, own.slice(0, 2_000));
            strict_1.default.equal(own.split('<a ').length, 2);
            strict_1.default.ok(own.includes(bens) && !own.includes(tall));
            strict_1.default.doesNotMatch(own, /Tall wherry/u);
            // The picture opens the record.
            await fromMenu('Too dear');
            await page
                .frameLocator('iframe.drawing-frame')
                .locator('#drawing a[title="Tall wherry"]')
                .click();
            await page.waitForURL(/record=/u);
            strict_1.default.match(await said(), /Tall wherry/u);
        });
        await t.test('a workflow that reads the query, from a sentence', async () => {
            // What whoever runs the platform gives a robot and who approves for it;
            // no right of a person of the company changes.
            const { tenantId, environmentId } = app.runtime.identity;
            const { rows } = await w.admin.query('SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1', [tenantId]);
            for (const [principalId, role] of [
                [
                    (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, WORKFLOW),
                    'survey-robot',
                ],
                [rows[0].id, 'survey-approver'],
            ])
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(w.admin, { tenantId, environmentId, principalId }, [
                    {
                        action: 'read',
                        permissionId: `${agent_world_js_1.NS}:permission.${WHERRY}_read`,
                        resourceId: entity,
                    },
                ], role);
            // A role kept to its own records and an automatic step over the same
            // records do not go together: the company gives Ben's role all back,
            // and it may change none.
            await say('Technicians may see all wherries again.', {
                kind: 'declareRoleReads',
                roleKey: role_reads_fixture_js_1.TECHNICIAN,
                entity,
                hiddenFields: [],
            });
            limited = () => w.holdsOnly(w.ben, {
                key: role_reads_fixture_js_1.TECHNICIAN,
                may: (id) => !id.endsWith(`${WHERRY}_update`),
            });
            const read = await say('When a wherry is added that is dear and not surveyed, ask me for a survey on 4 January 2030.', drafted);
            strict_1.default.match(read, /“Dear wherries nobody surveyed”, your own query, and through it “Wherries”/u);
            strict_1.default.match(read, /Nobody can answer yet what it asks/u);
        });
        await t.test('the part, the button and one list of what waits', async () => {
            await customize();
            await page
                .locator('#customize-layout-page')
                .selectOption(`${PAGE}/detail`);
            await page.getByRole('button', { name: 'Choose page' }).click();
            const known = page.locator('[data-part-add] details', {
                has: page.locator('summary', { hasText: 'Proposed by a workflow' }),
            });
            await known.locator('summary').first().click();
            await known.locator('input[name="label"]').fill('Waits for a yes');
            await known.getByRole('button', { name: 'Add to this page' }).click();
            await live();
            await customize();
            const act = page.locator('select[name="popup"]');
            const [yes] = await act
                .locator('option', { hasText: /^Wherries\b.*Say yes/u })
                .evaluateAll((all) => all.map((one) => one.value));
            strict_1.default.ok(yes);
            await act.selectOption(yes);
            await page.getByRole('button', { name: 'Choose fields' }).click();
            await page.locator('input[name="label"]').fill('Set the day');
            await page.getByRole('button', { name: 'Draft button' }).click();
            await live();
            await listOver('Proposed by a workflow', 'To be answered', [
                'Name',
                'What it would do',
                'What the workflow says',
            ]);
        });
        await t.test('nothing is done without the yes, and Ben hears nothing of it', async () => {
            await page.goto(`${app.baseUrl}/?${new URLSearchParams({
                surface: `${agent_world_js_1.NS}:surface.${WHERRY}_form`,
                [`${agent_world_js_1.NS}:parameter.${WHERRY}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`);
            await page
                .locator(`[name="value:${field('name')}"]`)
                .fill('New wherry');
            await page.locator(`[name="value:${field('worth')}"]`).fill('700');
            await page.locator('button[data-record-form-save]').click();
            await page.waitForLoadState('load');
            const until = performance.now() + 120_000;
            let waits = '';
            while (!waits.includes('New wherry')) {
                strict_1.default.ok(performance.now() < until, `nothing waits: ${waits}`);
                await page.waitForTimeout(1_000);
                await fromMenu('To be answered');
                waits = await said();
            }
            strict_1.default.ok(waits.includes(SAYS), waits);
            const open = page.url();
            await page.getByRole('link', { name: 'New wherry' }).first().click();
            await page.waitForURL(/record=/u);
            const made = new URL(page.url()).searchParams.get('record');
            const day = async () => (await w.get(w.ana, WHERRY, made)).values[SURVEY] ?? null;
            strict_1.default.equal(await day(), null, 'a day was set without a yes');
            // One list, each in turn, taken away from Ana: no other value, and a
            // proposal she may not read is not there.
            const { rows: held } = await w.admin.query(`SELECT r.role_key FROM platform.current_policy_roles r
               JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
              WHERE m.principal_id = $1 AND m.revoked_at IS NULL AND r.revoked_at IS NULL`, [w.ana.principal]);
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: app.runtime.queryGateway,
                run: (work) => app.runtime.entry.run({
                    headers: { cookie: `northstar-demo-actor=${w.ana.actor}` },
                }, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
                roleKeys: held.map((one) => one.role_key),
            });
            strict_1.default.deepEqual([...asked].sort(), [
                SOURCE,
                'northstar.workflow:source.open',
            ]);
            for (const url of [open, list, page.url()]) {
                const his = await readAs(w.ben, url);
                // He may not do it, so nobody tells him that it is asked.
                strict_1.default.doesNotMatch(his, /nobody has surveyed it|Set the day/u, url);
                if (url === open)
                    strict_1.default.doesNotMatch(his, /New wherry/u);
                // The rows are his to read now, with whose program gave them.
                if (url === list) {
                    const frame = await readAs(w.ben, frameOf(his), FRAME);
                    strict_1.default.equal(frame.split(MARK).length, 3);
                    strict_1.default.match(frame, /New wherry/u);
                    strict_1.default.doesNotMatch(frame, /Only from the records/u);
                }
            }
            await page.getByRole('button', { name: 'Set the day' }).click();
            await page.waitForLoadState('load');
            strict_1.default.match(await said(), /Prepared by the workflow/u);
            strict_1.default.equal(await day(), null, 'reading it did it');
            await o.press('Set the day', 180_000);
            strict_1.default.match(await said(), /The workflow goes on\./u);
            strict_1.default.equal(await day(), DAY);
            // It is surveyed now, so it left the list, and nothing waits.
            await fromMenu('To be answered');
            strict_1.default.doesNotMatch(await said(), /New wherry/u);
            strict_1.default.doesNotMatch(await readAs(w.ana, frameOf(await readAs(w.ana, list)), FRAME), /New wherry/u);
        });
        strict_1.default.deepEqual(o.problems(), []);
    }
    finally {
        await close();
        await app.close();
        await w.close();
    }
});
