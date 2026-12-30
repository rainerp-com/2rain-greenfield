"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-238 (estimate 77 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const issue_draft_fixture_js_1 = require("../helpers/issue-draft-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const GST = 'ca.gst', PST = 'ca-bc.pst';
const role = (name) => 'northstar.ledger:role.' + name;
const issue = 'custom_fee_note_action_issue';
(0, node_test_1.default)('G12-S2 company map and output tax', { timeout: 1_800_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('taxed-posting', {
        tax: 'receivable',
        posting: true,
        waiver: true,
        lines: [
            {
                componentId: 'time',
                roleId: role('revenue'),
                taxCode: { code: 'TEST-GST' },
            },
            {
                componentId: billing_drafts_fixture_js_1.WAIVER,
                roleId: role('other_income'),
                taxCode: { fieldId: billing_drafts_world_js_1.CODE_FIELD },
            },
        ],
    }, { daily: '30', waiver_rate: '10' }, async (w) => {
        await (0, issue_draft_fixture_js_1.prepareTaxCatalog)(w);
        const { pool, world } = w;
        const scope = [w.tenant, w.environment];
        const second = (0, node_crypto_1.randomUUID)();
        strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
                'northstar.app:field.legal_entity_name': 'Second company',
                'northstar.app:field.legal_entity_code': 'GSTB',
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
            },
        })), 'succeeded');
        const accounts = new Map();
        for (const company of [agent_world_js_1.COMPANY, second]) {
            await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES($1,$2,$3,$4)', [...scope, company, '2000-01-01']);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES($1,$2,$3)', [...scope, company]);
            for (const [code, kind] of [
                ['1100', 'receivable'],
                ['4000', 'revenue'],
                ['4500', 'other_income'],
                ['2100', 'tax_payable'],
                ['2110', 'tax_payable'],
                ['2120', 'tax_payable'],
            ]) {
                const account = (0, node_crypto_1.randomUUID)();
                accounts.set(company + code, account);
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label) VALUES($1,$2,$3,$4,$5,$6,$5)', [...scope, company, account, code, role(kind)]);
            }
        }
        const manager = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (v) => v.principalId);
        // The operator still creates tenant-shared customers. Only the Books
        // configure permission is company scoped, on its own membership.
        const booksRole = (0, node_crypto_1.randomUUID)();
        await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
        FROM platform.current_policy_memberships m WHERE (g.tenant_id,g.environment_id,g.role_id)=(m.tenant_id,m.environment_id,m.role_id)
        AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND g.permission_id='northstar.ledger:permission.books_configure'`, [...scope, manager]);
        await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'scoped_books')", [...scope, booksRole]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
        VALUES($1,$2,$3,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books')`, [...scope, booksRole]);
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [...scope, manager, booksRole, agent_world_js_1.COMPANY]);
        const map = async (qualifier, accountId, expectedVersion, currency, company = agent_world_js_1.COMPANY) => (0, billing_drafts_world_js_1.outcome)(world.invoke('bookkeeping_map_put', {
            recordId: company,
            expectedRevision: Number((await pool.query(`SELECT revision FROM ${w.physical('northstar.app:entity.legal_entity').table} WHERE record_id=$1`, [company])).rows[0].revision),
            arguments: {
                roleId: role('tax_payable'),
                qualifier,
                accountId,
                expectedVersion,
                ...(currency && { currency }),
            },
        }));
        const numberOfEntries = async (id) => (await pool.query(`SELECT
      (SELECT count(*) FROM platform.ledger_entries WHERE record_id=$1)::int AS entries,
      (SELECT count(*) FROM platform.open_item_issued_numbers WHERE record_id=$1)::int AS numbers,
      (SELECT count(*) FROM platform.document_tax_assessments WHERE record_id=$1)::int AS assessments`, [id])).rows[0];
        const generated = async () => {
            const s = await w.service('Mixed service', 'TEST-GST-PST');
            strict_1.default.equal(await w.generate(s.hire.recordId), 'succeeded');
            const lines = await s.lines();
            strict_1.default.equal(lines.length, 2);
            const id = lines[0].note;
            const earned = await pool.query(`SELECT s.earned_through::text AS day,
        s.earned_through=north_star_internal.business_day(s.tenant_id,s.environment_id,s.legal_entity_id,c.period_end - interval '1 microsecond') AS correct
        FROM platform.open_item_supplied_lines s JOIN platform.billing_charge_lines c USING(tenant_id,environment_id,line_id)
        WHERE s.item_id=$1 AND s.released_at IS NULL`, [id]);
            strict_1.default.ok(earned.rows.every((r) => r.correct));
            const day = earned.rows
                .map((r) => r.day)
                .sort()
                .at(-1);
            await w.dateNote(id, day);
            return { id, day };
        };
        const { manual, legs } = (0, issue_draft_fixture_js_1.issueDraftFixture)(w);
        await t.test('a missing company map cannot preview or issue', async () => {
            // Corrupt the empty map before it acquires bindings.
            const id = await manual('TEST-ZERO');
            await pool.query('DELETE FROM platform.ledger_account_maps WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
            try {
                await strict_1.default.rejects((0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, id), /ledger.companyUnavailable/u, 'preview accepted a missing map');
                strict_1.default.match(await w.issue(id, '210.00', '0'.repeat(64)), /ledger.companyUnavailable/u, 'issue resolved without a locked map');
                strict_1.default.deepEqual(await numberOfEntries(id), {
                    entries: 0,
                    numbers: 0,
                    assessments: 0,
                });
            }
            finally {
                await pool.query('INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES($1,$2,$3)', [...scope, agent_world_js_1.COMPANY]);
            }
        });
        await t.test('a company can only bind its own account', async () => {
            strict_1.default.match(await map(GST, accounts.get(second + '2100'), 0), /ledger.accountUnavailable/u);
            strict_1.default.notEqual(await map(GST, accounts.get(second + '2100'), 0, undefined, second), 'succeeded');
            await strict_1.default.rejects(pool.query('INSERT INTO platform.ledger_account_bindings VALUES($1,$2,$3,$4,$5,NULL,$6)', [
                ...scope,
                agent_world_js_1.COMPANY,
                role('tax_payable'),
                GST,
                accounts.get(second + '2100'),
            ]), /foreign key/u, 'a foreign account entered the company map');
            strict_1.default.equal((await pool.query('SELECT count(*)::int AS n FROM platform.ledger_account_map_receipts WHERE tenant_id=$1', [w.tenant])).rows[0].n, 0);
        });
        strict_1.default.equal(await map(null, accounts.get(agent_world_js_1.COMPANY + '2100'), 0), 'succeeded');
        strict_1.default.equal(await map(GST, accounts.get(agent_world_js_1.COMPANY + '2100'), 1), 'succeeded');
        await t.test('PST requires its exact component', async () => {
            const id = await manual();
            strict_1.default.match(await w.issue(id, '235.20', '0'.repeat(64)), /ledger.unmappedRole.*ca-bc\.pst/u, 'unbound PST resolved to the default account');
            strict_1.default.deepEqual(await numberOfEntries(id), {
                entries: 0,
                numbers: 0,
                assessments: 0,
            });
        });
        strict_1.default.equal(await map(PST, accounts.get(agent_world_js_1.COMPANY + '2110'), 2), 'succeeded');
        await t.test('rent posts separate GST and PST liabilities', async () => {
            const id = await manual();
            const preview = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, id);
            strict_1.default.deepEqual(preview.legs, [
                ['1100', 'receivable', null, 'D', '23520'],
                ['4000', 'revenue', null, 'C', '21000'],
                ['2110', 'tax_payable', PST, 'C', '1470'],
                ['2100', 'tax_payable', GST, 'C', '1050'],
            ].map(([code, kind, qualifier, side, amount]) => ({
                accountId: accounts.get(agent_world_js_1.COMPANY + code),
                roleId: role(kind),
                qualifier,
                side,
                amount,
            })));
            strict_1.default.equal(await w.issue(id, '235.20', preview.postingDigest), 'succeeded');
            strict_1.default.deepEqual(await legs(id), [
                ['1100', null, 'D', '23520'],
                ['2100', GST, 'C', '1050'],
                ['2110', PST, 'C', '1470'],
                ['4000', null, 'C', '21000'],
            ]);
        });
        await t.test('a stored line exemption must appear in the assessment even when totals match', async () => {
            const id = await manual('TEST-GST-PST', PST);
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, id);
            await pool.query(`
            CREATE FUNCTION public.g12_omit_exemption() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN NEW.exemption_scope := NULL; NEW.exemption_reason := NULL; RETURN NEW; END $$;
            CREATE TRIGGER g12_omit_exemption BEFORE INSERT ON platform.document_tax_line_components
              FOR EACH ROW EXECUTE FUNCTION public.g12_omit_exemption()`);
            try {
                strict_1.default.match(await w.issue(id, '220.50', postingDigest), /openItemPost.unbalanced/u, 'issue accepted a missing assessed exemption');
                strict_1.default.deepEqual(await numberOfEntries(id), {
                    entries: 0,
                    numbers: 0,
                    assessments: 0,
                });
            }
            finally {
                await pool.query('DROP FUNCTION public.g12_omit_exemption() CASCADE');
            }
            strict_1.default.equal(await w.issue(id, '220.50', postingDigest), 'succeeded');
        });
        await t.test('the assessed code must equal the stored line code even at identical rates', async () => {
            // A second catalog code has exactly the same components and rates.
            const alias = (await pool.query(`SELECT code_id FROM platform.tax_catalog_codes WHERE (tenant_id,environment_id,code)=($1,$2,'TEST-GST-PST-ALIAS')`, scope)).rows[0].code_id;
            const id = await manual();
            await pool.query(`CREATE FUNCTION public.g12_replace_code() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.code_id:='${alias}'; RETURN NEW; END $$`);
            await pool.query('CREATE TRIGGER g12_replace_code BEFORE INSERT ON platform.document_tax_lines FOR EACH ROW EXECUTE FUNCTION public.g12_replace_code()');
            try {
                strict_1.default.match(await w.issue(id, '235.20'), /openItemPost.unbalanced/u, 'issue accepted another stored tax code');
                strict_1.default.deepEqual(await numberOfEntries(id), {
                    entries: 0,
                    numbers: 0,
                    assessments: 0,
                });
            }
            finally {
                await pool.query('DROP TRIGGER g12_replace_code ON platform.document_tax_lines');
            }
        });
        await t.test('Billing Generate and Issue use earned lines and void mirrors each account', async () => {
            const { id, day } = await generated();
            const posted = [
                ['1100', null, 'D', '24402'],
                ['2100', GST, 'C', '1155'],
                ['2110', PST, 'C', '147'],
                ['4000', null, 'C', '21000'],
                ['4500', null, 'C', '2100'],
            ];
            const preview = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, id);
            strict_1.default.equal(preview.legs.length, 5);
            const before = (await pool.query('SELECT ($1::date-1)::text AS day', [day])).rows[0].day;
            await w.dateNote(id, before);
            strict_1.default.match(await w.issue(id, '244.02'), /openItemPost.unearnedSuppliedLine/u, 'advance service revenue posted before the last earned day');
            strict_1.default.deepEqual(await numberOfEntries(id), {
                entries: 0,
                numbers: 0,
                assessments: 0,
            });
            await w.dateNote(id, day);
            strict_1.default.equal(await w.issue(id, '244.02'), 'succeeded');
            strict_1.default.deepEqual(await legs(id), posted);
            strict_1.default.equal(await map(GST, accounts.get(agent_world_js_1.COMPANY + '2120'), 3, 'CAD'), 'succeeded');
            const { table } = w.physical(open_item_fixture_js_1.NOTE);
            const revision = Number((await pool.query(`SELECT revision FROM ${table} WHERE record_id=$1`, [id])).rows[0].revision);
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_fee_note_action_void', {
                recordId: id,
                expectedRevision: revision,
                arguments: {},
            })), 'succeeded');
            strict_1.default.deepEqual(await legs(id, 'openItem.void'), posted.map(([code, q, side, amount]) => [
                code,
                q,
                side === 'D' ? 'C' : 'D',
                amount,
            ]));
        });
        await t.test('a supplied line without an earned date cannot post', async () => {
            const service = await w.service('Unknown earned date', 'TEST-GST-PST');
            await pool.query('CREATE FUNCTION public.g12_no_earned_date() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.earned_through:=NULL; RETURN NEW; END $$');
            await pool.query('CREATE TRIGGER g12_no_earned_date BEFORE INSERT ON platform.open_item_supplied_lines FOR EACH ROW EXECUTE FUNCTION public.g12_no_earned_date()');
            try {
                strict_1.default.equal(await w.generate(service.hire.recordId), 'succeeded');
            }
            finally {
                await pool.query('DROP TRIGGER g12_no_earned_date ON platform.open_item_supplied_lines');
            }
            const id = (await service.lines())[0].note;
            await w.dateNote(id);
            strict_1.default.match(await w.issue(id, '244.02'), /openItemPost.unearnedSuppliedLine/u, 'a missing earned date credited revenue');
            strict_1.default.deepEqual(await numberOfEntries(id), {
                entries: 0,
                numbers: 0,
                assessments: 0,
            });
        });
        await t.test('remapping between preview and issue invalidates confirmation', async () => {
            const version = Number((await pool.query('SELECT version FROM platform.ledger_account_maps WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [...scope, agent_world_js_1.COMPANY])).rows[0].version);
            strict_1.default.equal(await map(GST, accounts.get(agent_world_js_1.COMPANY + '2120'), version, 'CAD'), 'succeeded');
            const id = await manual();
            const stale = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, issue, id);
            strict_1.default.equal(stale.legs.find((l) => l.qualifier === GST)?.accountId, accounts.get(agent_world_js_1.COMPANY + '2120'));
            strict_1.default.equal(await map(GST, accounts.get(agent_world_js_1.COMPANY + '2100'), version + 1, 'CAD'), 'succeeded');
            for (const digest of [stale.postingDigest, null]) {
                strict_1.default.match(await w.issue(id, '235.20', digest), /openItemPost.previewChanged/u, 'a stale or absent posting digest committed');
                strict_1.default.deepEqual(await numberOfEntries(id), {
                    entries: 0,
                    numbers: 0,
                    assessments: 0,
                });
            }
        });
    });
});
