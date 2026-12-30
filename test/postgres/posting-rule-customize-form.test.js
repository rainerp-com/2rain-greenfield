"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-116 (estimate 522 s)
/**
 * POSTING-RULES-3 on PostgreSQL: an owner builds a posting rule with the
 * Customize form "When <record> posts to the books", publishes it, and the
 * record's steps post and reverse it; the journal is asserted line by line.
 *
 * The record type is set up through the Customize service (as the owner's
 * earlier changes would be). The rule is then chosen on the rendered
 * Customize screen: its own form's hidden inputs and offered options, the
 * values picked by their labels, submitted through the screen. Approval and
 * activation are the service's. Books, accounts and designations are rows
 * written here (the designation step is another lane's).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const DEPOSIT = `${ns}entity.custom_deposit`;
const field = (local) => `${ns}field.custom_deposit_${local}`;
const role = (name) => `northstar.ledger:role.${name}`;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const SENTENCE = 'On Forfeit: debit Other current liability, credit Other income, both the Kept amount. Restore writes the exact opposite.';
/** The form's hidden inputs and, for each select, its options by label. */
function formOf(html, entityId) {
    const form = Array.from(html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((candidate) => candidate.includes(`data-posting-rule-form="${entityId}"`));
    strict_1.default.ok(form, 'the Customize screen offers the posting rule form');
    const unescape = (value) => value
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&amp;', '&');
    const hidden = Object.fromEntries(Array.from(form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], unescape(m[2])]));
    const selects = new Map(Array.from(form.matchAll(/<select name="([^"]+)">([\s\S]*?)<\/select>/gu), (m) => [
        m[1],
        new Map(Array.from(m[2].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/gu), (o) => [unescape(o[2]), unescape(o[1])])),
    ]));
    /** The value the person picks by its label (refused if not offered). */
    const pick = (name, label) => {
        const value = selects.get(name)?.get(label);
        strict_1.default.ok(value !== undefined, `${name} does not offer “${label}”`);
        return value;
    };
    return { hidden, pick, selects };
}
(0, node_test_1.default)('POSTING-RULES-3: an owner builds a posting rule with the Customize form, publishes it, posts and reverses', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('posting-rule-form', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'posting-rule-form',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { service } = opened;
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const setUp = await service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Deposit',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Name', type: 'text', required: true },
                            { label: 'Currency', type: 'currency', required: true },
                            { label: 'Received on', type: 'date', required: true },
                            { label: 'Amount', ...money, required: true },
                            { label: 'Kept', ...money, required: true },
                            { label: 'Returned', ...money },
                        ],
                    },
                    // A stored formula the rule does not read (review M-3).
                    {
                        kind: 'addDerivedValue',
                        schemaVersion: 'v6',
                        entity: DEPOSIT,
                        value: {
                            kind: 'derived',
                            fieldId: field('returned'),
                            expression: {
                                kind: 'arithmetic',
                                operator: 'subtract',
                                left: { kind: 'field', fieldId: field('amount') },
                                right: { kind: 'field', fieldId: field('kept') },
                            },
                        },
                    },
                    {
                        kind: 'declareLifecycle',
                        entity: DEPOSIT,
                        initial: 'Held',
                        states: [
                            { label: 'Held' },
                            { label: 'Forfeited' },
                            { label: 'Returned' },
                        ],
                        transitions: [
                            { label: 'Forfeit', from: 'Held', to: 'Forfeited' },
                            { label: 'Return', from: 'Held', to: 'Returned' },
                            { label: 'Restore', from: 'Forfeited', to: 'Held' },
                        ],
                    },
                    // Review R2: a Job ticket whose rule (in force) reads the
                    // stored Total of its lines.
                    ...posting_rule_fixture_js_1.endedTotalPatches,
                    (0, posting_rule_fixture_js_1.endedTotalRule)()[0],
                ],
            }, 'declarativeEditor');
            strict_1.default.ok(setUp.status === 'drafted', JSON.stringify(setUp));
            await service.approve(setUp.patchId);
            await service.activate(setUp.patchId);
            // Books, accounts and the two roles' designations.
            const { tenant, environment } = (await pool.query('SELECT p.tenant_id AS tenant,p.environment_id AS environment FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [options.tenantSlug])).rows[0];
            const trusted = async (sql, params) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenant, environment]);
                    await db.query(sql, [...params]);
                    await db.query('COMMIT');
                }
                catch (error) {
                    await db.query('ROLLBACK');
                    throw error;
                }
                finally {
                    db.release();
                }
            };
            await trusted('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
            await trusted('SELECT north_star_internal.ledger_set_books_start($1,$2)', [agent_world_js_1.COMPANY, '2026-01-01']);
            for (const [code, kind] of [
                ['2300', 'other_current_liability'],
                ['4900', 'other_income'],
                ['2100', 'accrued_liability'],
                ['6100', 'expense'],
            ]) {
                const id = (0, node_crypto_1.randomUUID)();
                await trusted('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, id, code, role(kind), `Account ${code}`]);
                await pool.query('INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)', [tenant, environment, agent_world_js_1.COMPANY, role(kind), id]);
            }
            // Review R2 (BATCH-249C fix): a ticket that really posted under its
            // rule keeps the stored Total its rule read against a line move,
            // while the rule is in force (freeze by state) and after it ended
            // (the line branch asks posting_rule_holds), until its reverse step.
            await t.test('a ticket posted under its rule keeps its stored Total against a line move, also after the rule ended, until its reverse step (review R2)', async () => {
                const ticketField = (local) => `${ns}field.custom_job_ticket_${local}`;
                const tried = (operation, body) => world.invoke(operation, body).then((r) => r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r), (error) => `${String(error.code ?? '')} ${String(error.message)}`);
                const ticket = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal(await tried('custom_job_ticket_create', {
                    recordId: ticket,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [ticketField('name')]: 'Ticket',
                        [ticketField('currency')]: 'CAD',
                        [ticketField('ticket_date')]: '2026-12-12',
                    },
                    relations: {},
                }), 'succeeded');
                const lines = [];
                for (const [index, amount] of ['10', '20'].entries()) {
                    const line = (0, node_crypto_1.randomUUID)();
                    lines.push(line);
                    strict_1.default.equal(await tried('custom_job_ticket_lines_create', {
                        recordId: line,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [ticketField('lines_line_number')]: String(index + 1),
                            [ticketField('lines_amount')]: amount,
                        },
                        relations: {
                            [`${ns}relation.custom_job_ticket_lines_parent`]: ticket,
                        },
                    }), 'succeeded');
                }
                const ticketRow = () => world.read('custom_job_ticket', ticket);
                const total = async () => String((await ticketRow()).values[ticketField('total')]);
                const ticketStep = async (action) => tried(`custom_job_ticket_action_${action}`, {
                    recordId: ticket,
                    expectedRevision: (await ticketRow()).revision,
                });
                const adjust = async () => tried('custom_job_ticket_lines_action_adjust', {
                    recordId: lines[0],
                    expectedRevision: (await world.read('custom_job_ticket_lines', lines[0])).revision,
                    arguments: { [ticketField('lines_amount')]: '15' },
                });
                const ticketJournal = async () => (await pool.query(`SELECT x.reason_code AS reason,
                            (SELECT sum(l.amount)::text FROM platform.ledger_lines l
                              WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') AS amount
                       FROM platform.ledger_entries x
                      WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                      ORDER BY x.entry_number`, [tenant, environment, ticket])).rows.map((row) => [row.reason, row.amount]);
                strict_1.default.equal(await total(), '30.00');
                strict_1.default.equal(await ticketStep('post'), 'succeeded');
                strict_1.default.deepEqual(await ticketJournal(), [
                    ['postingRule.post', '3000'],
                ]);
                const inForce = await adjust();
                strict_1.default.match(inForce, /This record is posted\. Take its reverse step before changing it\./u, `a line move rewrote the stored total of a ticket posted under its rule in force: ${inForce}`);
                strict_1.default.equal(await total(), '30.00');
                // The owner ends the ticket's rule (published).
                const endTicket = await service.draft({
                    kind: 'endPostingRule',
                    schemaVersion: 'v6',
                    entity: posting_rule_fixture_js_1.JOB_TICKET,
                }, 'declarativeEditor');
                strict_1.default.ok(endTicket.status === 'drafted', JSON.stringify(endTicket));
                await service.approve(endTicket.patchId);
                strict_1.default.equal((await service.activate(endTicket.patchId)).status, 'activated');
                const afterEnd = await adjust();
                strict_1.default.match(afterEnd, /This record is posted\. Take its reverse step before changing it\./u, `a line move rewrote the stored total of a ticket posted under a rule ended later (review R2): ${afterEnd}`);
                strict_1.default.equal(await total(), '30.00');
                strict_1.default.deepEqual(await ticketJournal(), [
                    ['postingRule.post', '3000'],
                ]);
                // Its reverse step mirrors what it posted; then the move goes through.
                strict_1.default.equal(await ticketStep('undo'), 'succeeded');
                strict_1.default.deepEqual(await ticketJournal(), [
                    ['postingRule.post', '3000'],
                    ['postingRule.reverse', '3000'],
                ]);
                strict_1.default.equal(await adjust(), 'succeeded', 'a reversed ticket stayed held');
                strict_1.default.equal(await total(), '35.00');
            });
            // The owner opens Customize and fills the form.
            const screen = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
            strict_1.default.equal(screen.statusCode, 200);
            strict_1.default.match(screen.html, /When Deposit posts to the books/u);
            const { hidden, pick } = formOf(screen.html, DEPOSIT);
            const choices = {
                ...hidden,
                postStep: pick('postStep', 'Forfeit'),
                reverseStep: pick('reverseStep', 'Restore'),
                dateField: pick('dateField', 'Received on'),
                currencyField: pick('currencyField', 'Currency'),
                side1: pick('side1', 'Debit'),
                role1: pick('role1', 'Other current liability'),
                amount1: pick('amount1', 'Kept'),
                side2: pick('side2', 'Credit'),
                role2: pick('role2', 'Other income'),
                amount2: pick('amount2', 'Kept'),
                side3: pick('side3', 'Not used'),
                side4: pick('side4', 'Not used'),
            };
            // A refusal names the field; nothing is recorded.
            const refused = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
                ...choices,
                postStep: '',
            });
            strict_1.default.equal(refused.statusCode, 422);
            strict_1.default.match(refused.html, /data-posting-rule-field="postStep">Choose the step that posts\.</u);
            // Drafted: the preview in words, and the same sentence on the card.
            const draftedPage = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', choices);
            strict_1.default.match(draftedPage.html, /data-customize-result="drafted"/u, draftedPage.html);
            strict_1.default.ok(draftedPage.html.includes(`<p data-posting-rule-preview>${SENTENCE}</p>`), draftedPage.html);
            strict_1.default.equal(draftedPage.html.split(SENTENCE).length - 1, 2, 'the review card does not read the same sentence');
            const patchId = /data-patch-id="([^"]+)"/u.exec(draftedPage.html)[1];
            await service.approve(patchId);
            strict_1.default.equal((await service.activate(patchId)).status, 'activated');
            // Published: the same place now offers to end the rule.
            strict_1.default.match((await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null)).html, /End the posting rule of Deposit/u);
            // The record's steps post and reverse, through the press.
            const recordId = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('custom_deposit_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('name')]: 'Deposit',
                    [field('currency')]: 'CAD',
                    [field('received_on')]: '2026-12-10',
                    [field('amount')]: '400',
                    [field('kept')]: '150',
                },
                relations: {},
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            let revision = 1;
            const take = async (action) => {
                const result = await world.invoke(`custom_deposit_action_${action}`, {
                    recordId,
                    expectedRevision: revision,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                revision += 1;
            };
            const journal = async () => (await pool.query(`SELECT x.reason_code AS reason,
                      (SELECT json_agg(json_build_array(a.account_code, l.side, l.amount::text) ORDER BY l.line_number)
                         FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
                 FROM platform.ledger_entries x
                WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                ORDER BY x.entry_number`, [tenant, environment, recordId])).rows.map((row) => [row.reason, row.lines]);
            // BATCH-249C: more deposits of the same type, each with its own
            // revision, steps, edits and journal.
            const another = async (kept) => {
                const id = (0, node_crypto_1.randomUUID)();
                const made = await world.invoke('custom_deposit_create', {
                    recordId: id,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [field('name')]: `Deposit ${kept}`,
                        [field('currency')]: 'CAD',
                        [field('received_on')]: '2026-12-11',
                        [field('amount')]: '400',
                        [field('kept')]: kept,
                    },
                    relations: {},
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                let own = 1;
                const result = async (operation, body) => {
                    const answer = await world
                        .invoke(operation, {
                        recordId: id,
                        expectedRevision: own,
                        ...body,
                    })
                        .then((r) => r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r), (error) => `${String(error.code ?? '')} ${String(error.message)}`);
                    if (answer === 'succeeded')
                        own += 1;
                    return answer;
                };
                return {
                    id,
                    step: (action) => result(`custom_deposit_action_${action}`, {}),
                    edit: (patch) => result('custom_deposit_update', { patch }),
                    journal: async () => (await pool.query(`SELECT reason_code AS reason FROM platform.ledger_entries
                      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) ORDER BY entry_number`, [tenant, environment, id])).rows.map((row) => row.reason),
                    returned: async () => String((await world.read('custom_deposit', id)).values[field('returned')]),
                };
            };
            const posted = [
                [
                    'postingRule.post',
                    [
                        ['2300', 'D', '15000'],
                        ['4900', 'C', '15000'],
                    ],
                ],
            ];
            await take('forfeit');
            strict_1.default.deepEqual(await journal(), posted);
            const edit = async (patch) => {
                const result = await world
                    .invoke('custom_deposit_update', {
                    recordId,
                    expectedRevision: revision,
                    patch,
                })
                    .then((r) => r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r), (error) => `${String(error.code ?? '')} ${String(error.message)}`);
                if (result === 'succeeded')
                    revision += 1;
                return result;
            };
            // Review M-3 ruling: a stored formula of a posted record stays as
            // it posted, and the refusal speaks of the posting rule.
            strict_1.default.match(await edit({ [field('amount')]: '500' }), /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\. \(Its posting rule keeps its stored formulas as they were when it posted\.\)/u, 'a stored formula of a posted record was recalculated');
            // BATCH-249C: under the active rule, B posts and is reversed; Z
            // takes the step with nothing to post and is held by the active
            // rule all the same.
            const reversedFirst = await another('150');
            strict_1.default.equal(await reversedFirst.step('forfeit'), 'succeeded');
            strict_1.default.equal(await reversedFirst.step('restore'), 'succeeded');
            strict_1.default.deepEqual(await reversedFirst.journal(), [
                'postingRule.post',
                'postingRule.reverse',
            ]);
            const zero = await another('0');
            strict_1.default.equal(await zero.step('forfeit'), 'succeeded');
            strict_1.default.deepEqual(await zero.journal(), [], 'a zero amount posted');
            strict_1.default.match(await zero.edit({ [field('kept')]: '5' }), /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\./u, 'an active rule did not hold a record that posted nothing');
            // The owner ends the rule from the same place; the record that
            // really posted under it stays held until its reverse step.
            const endScreen = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
            const end = Array.from(endScreen.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((form) => form.includes(`data-posting-rule-end="${DEPOSIT}"`));
            strict_1.default.ok(end, 'the End form is offered');
            const ended = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', Object.fromEntries(Array.from(end.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2]])));
            strict_1.default.match(ended.html, /Deposit stops posting to the books\./u);
            strict_1.default.match(ended.html, /Ends the posting rule of Deposit: “Forfeit” no longer posts\. “Restore” still reverses what it posted\./u);
            const endId = /data-patch-id="([^"]+)"/u.exec(ended.html)[1];
            await service.approve(endId);
            strict_1.default.equal((await service.activate(endId)).status, 'activated');
            strict_1.default.match(await edit({ [field('kept')]: '90' }), /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\./u, 'a record that really posted under an ended rule was edited');
            // Only the platform's freeze answers this one: the kernel compares
            // what the rule posted, and Amount is not read by it.
            strict_1.default.match(await edit({ [field('amount')]: '500' }), /MODULE_POSTING_RULE_REFUSED This record is posted\. Take its reverse step before changing it\. \(Its posting rule keeps its stored formulas as they were when it posted\.\)/u, 'a stored formula of a record that really posted under an ended rule was recalculated');
            strict_1.default.deepEqual(await journal(), posted);
            // BATCH-249C (M-3 ruling, narrowed): an ended rule holds only a
            // record whose posting is not reversed. B posted and was reversed
            // before the rule ended; its post step now posts nothing.
            strict_1.default.equal(await reversedFirst.step('forfeit'), 'succeeded');
            strict_1.default.deepEqual(await reversedFirst.journal(), [
                'postingRule.post',
                'postingRule.reverse',
            ]);
            strict_1.default.equal(await reversedFirst.edit({ [field('kept')]: '90' }), 'succeeded', 'a record whose posting was reversed before its rule ended stayed held');
            strict_1.default.equal(await reversedFirst.edit({ [field('amount')]: '500' }), 'succeeded');
            strict_1.default.equal(await reversedFirst.returned(), '410.00');
            // Z posted nothing: no longer held once the rule ended.
            strict_1.default.equal(await zero.edit({ [field('kept')]: '5' }), 'succeeded', 'a record that posted nothing stayed held after its rule ended');
            // D takes the step after the rule ended: nothing posts, nothing holds.
            const afterEnd = await another('150');
            strict_1.default.equal(await afterEnd.step('forfeit'), 'succeeded');
            strict_1.default.deepEqual(await afterEnd.journal(), []);
            strict_1.default.equal(await afterEnd.edit({ [field('amount')]: '450' }), 'succeeded', 'a record that took the step after its rule ended was held');
            strict_1.default.equal(await afterEnd.returned(), '300.00');
            // The module role's one window: a boolean, scoped by the trusted
            // tenant and environment and the named company.
            const ruleId = (await pool.query('SELECT DISTINCT rule_id AS rule FROM platform.ledger_entries WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)', [tenant, environment, recordId])).rows[0].rule;
            const holds = async (company, record, scope = [tenant, environment]) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [...scope]);
                    await db.query('SET LOCAL ROLE north_star_module_runtime');
                    const answer = await db.query('SELECT north_star_internal.posting_rule_holds($1,$2,$3,$4) AS holds', [company, DEPOSIT, record, ruleId]);
                    return answer.rows[0].holds;
                }
                finally {
                    await db.query('ROLLBACK');
                    db.release();
                }
            };
            strict_1.default.equal(await holds(agent_world_js_1.COMPANY, recordId), true);
            strict_1.default.equal(await holds(agent_world_js_1.COMPANY, reversedFirst.id), false);
            strict_1.default.equal(await holds(agent_world_js_1.COMPANY, zero.id), false);
            strict_1.default.equal(await holds((0, node_crypto_1.randomUUID)(), recordId), false, "another company's record answered that its rule holds it");
            strict_1.default.equal(await holds(agent_world_js_1.COMPANY, recordId, [(0, node_crypto_1.randomUUID)(), environment]), false, "another tenant's record answered that its rule holds it");
            const privileges = (await pool.query(`SELECT r AS role, has_function_privilege(r, $1, 'EXECUTE') AS may
                 FROM unnest(ARRAY['north_star_module_runtime','north_star_runtime','public']) r`, ['north_star_internal.posting_rule_holds(uuid,text,uuid,text)'])).rows.map((row) => [row.role, row.may]);
            strict_1.default.deepEqual(privileges, [
                ['north_star_module_runtime', true],
                ['north_star_runtime', false],
                ['public', false],
            ]);
            strict_1.default.equal((await pool.query(`SELECT has_function_privilege('north_star_module_runtime', $1, 'EXECUTE') AS may`, [
                'north_star_internal.posting_rule_last_entry(uuid,text,uuid,text)',
            ])).rows[0].may, false, 'the module role may read what a rule holds, not only whether');
            await take('restore');
            strict_1.default.deepEqual(await journal(), [
                [
                    'postingRule.post',
                    [
                        ['2300', 'D', '15000'],
                        ['4900', 'C', '15000'],
                    ],
                ],
                [
                    'postingRule.reverse',
                    [
                        ['2300', 'C', '15000'],
                        ['4900', 'D', '15000'],
                    ],
                ],
            ]);
            // Reversed, it is free again.
            strict_1.default.equal(await edit({ [field('kept')]: '90' }), 'succeeded');
            // BATCH-249C (review R1, R3): after the end the same place adds a
            // rule again. It keeps the ended rule's two steps (said before
            // sending; another step is refused by the form and by the service
            // the API and the assistant draft through); with the same steps it
            // is drafted without replace, published, and the next step posts.
            const againScreen = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
            strict_1.default.doesNotMatch(againScreen.html, /End the posting rule of Deposit/u);
            strict_1.default.match(againScreen.html, /<p data-posting-rule-ended>Deposit&#39;s posting rule was ended: records that took “Forfeit” since then posted nothing and are not posted later\.<\/p>/u);
            strict_1.default.match(againScreen.html, /<p data-posting-rule-keeps-steps>A new rule keeps the step that posts \(“Forfeit”\) and the step that reverses \(“Restore”\)/u);
            const again = formOf(againScreen.html, DEPOSIT);
            const againChoices = { ...choices, ...again.hidden };
            const movedStep = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
                ...againChoices,
                postStep: again.pick('postStep', 'Return'),
            });
            strict_1.default.equal(movedStep.statusCode, 422);
            strict_1.default.match(movedStep.html, /data-posting-rule-field="postStep">A new rule keeps the step that posts/u);
            const movedByService = await service.draft({
                kind: 'addPostingRule',
                schemaVersion: 'v6',
                entity: DEPOSIT,
                postStep: again.pick('postStep', 'Return'),
                reverseStep: again.pick('reverseStep', 'Restore'),
                dateField: field('received_on'),
                currencyField: field('currency'),
                legs: [
                    {
                        legId: 'line1',
                        side: 'debit',
                        roleId: role('other_current_liability'),
                        scope: 'header',
                        amount: { kind: 'field', fieldId: field('kept') },
                    },
                    {
                        legId: 'line2',
                        side: 'credit',
                        roleId: role('other_income'),
                        scope: 'header',
                        amount: { kind: 'field', fieldId: field('kept') },
                    },
                ],
            }, 'declarativeEditor');
            strict_1.default.equal(movedByService.status, 'refused', `a rule over an ended one moved its step through the service: ${JSON.stringify(movedByService)}`);
            const readded = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', againChoices);
            strict_1.default.match(readded.html, /data-customize-result="drafted"/u, `the form could not add a rule again after its end (review R1): ${readded.html}`);
            const readdedId = /data-patch-id="([^"]+)"/u.exec(readded.html)[1];
            await service.approve(readdedId);
            strict_1.default.equal((await service.activate(readdedId)).status, 'activated');
            strict_1.default.match((await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null)).html, /End the posting rule of Deposit/u);
            const afterAgain = await another('150');
            strict_1.default.equal(await afterAgain.step('forfeit'), 'succeeded');
            strict_1.default.deepEqual(await afterAgain.journal(), ['postingRule.post'], 'a rule added again after its end did not post');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
