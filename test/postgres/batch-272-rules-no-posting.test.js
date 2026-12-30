"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-209 (estimate 60 s)
/**
 * BATCH-272: a type that is issued and never posts, whose lines take their code
 * from the company's rules (SALES-TAX-T4A), for a customer with a proof (T5).
 * The program works out the reviewed total here, so the proof must be looked
 * for under the code the rule answered: else 112.00 is reviewed, and refused at
 * every yes. Invented: 5 % and 7 %, a proof for the 7 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const issue_draft_fixture_js_1 = require("../helpers/issue-draft-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const NS = 'northstar.app:';
const ISSUE = 'custom_fee_note_action_issue';
(0, node_test_1.default)('BATCH-272: rule and proof on a type without posting', { timeout: 900_000 }, async (t) => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('batch-272-no-posting', { tax: 'receivable', taxRules: true }, { daily: '30' }, async (w) => {
        await (0, issue_draft_fixture_js_1.prepareTaxCatalog)(w);
        const { pool, world } = w;
        const scope = [w.tenant, w.environment];
        const receipt = async (action) => {
            const id = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
           VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`, [...scope, id, (0, node_crypto_1.randomUUID)(), action]);
            return id;
        };
        await pool.query("INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1')", scope);
        await pool.query(`INSERT INTO platform.tax_rules(tenant_id,environment_id,rule_id,company_id,version,kind,jurisdiction_id,effective_from,code_id,receipt_id)
         SELECT $1,$2,gen_random_uuid(),$3,1,'Rent','place-1','2020-01-01',code_id,$4 FROM platform.tax_catalog_codes
          WHERE (tenant_id,environment_id,code)=($1,$2,'TEST-GST-PST')`, [...scope, agent_world_js_1.COMPANY, await receipt('putRule')]);
        const { customer } = await w.service('Rent');
        const bill = async (account) => {
            const id = (0, node_crypto_1.randomUUID)();
            const lineId = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_fee_note_create', {
                recordId: id,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.note)('name')]: 'Rent',
                    [(0, open_item_fixture_js_1.note)('currency')]: 'CAD',
                    [(0, open_item_fixture_js_1.note)('document_date')]: '2025-12-31',
                    [(0, open_item_fixture_js_1.note)('place')]: 'Place 1',
                },
                relations: {
                    [`${NS}relation.custom_fee_note_account`]: account,
                },
            })), 'succeeded');
            strict_1.default.equal(await (0, billing_drafts_world_js_1.outcome)(world.invoke('custom_fee_note_lines_create', {
                recordId: lineId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, open_item_fixture_js_1.line)('line_number')]: '1',
                    [(0, open_item_fixture_js_1.line)('item')]: 'Rent',
                    [(0, open_item_fixture_js_1.line)('amount')]: '100',
                    [(0, open_item_fixture_js_1.line)('kind_of_line')]: 'Rent',
                },
                relations: {
                    [`${NS}relation.custom_fee_note_lines_parent`]: id,
                },
            })), 'succeeded');
            return {
                review: () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (await world.runtime.operationGateway.prepareIssueConfirmation(view, `${NS}operation.${ISSUE}`, id, agent_world_js_1.COMPANY)).review.summary),
                issue: (total) => (0, billing_drafts_world_js_1.outcome)(world.invoke(ISSUE, {
                    recordId: id,
                    expectedRevision: 1,
                    arguments: {
                        total,
                        lineSetDigest: (0, index_js_1.openItemLineSetDigest)([
                            { recordId: lineId, revision: 1 },
                        ]),
                    },
                })),
            };
        };
        await t.test('without a proof: 112.00 by the rule', async () => {
            const plain = await bill(customer);
            strict_1.default.match(await plain.review(), /^Total CAD 112\.00\./u);
            strict_1.default.equal(await plain.issue('112'), 'succeeded');
        });
        await t.test('with one: the review says 105.00 and why, and exactly that is issued', async () => {
            await pool.query(`INSERT INTO platform.tax_customer_proofs(tenant_id,environment_id,proof_id,company_id,customer_entity_id,
               customer_id,component_id,proof,effective_from,receipt_id)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,'ca-bc.pst','Paper 31','2020-01-01',$6)`, [
                ...scope,
                agent_world_js_1.COMPANY,
                `${NS}entity.custom_account`,
                customer,
                await receipt('putProof'),
            ]);
            const held = await bill(customer);
            strict_1.default.match(await held.review(), /^Total CAD 105\.00\. .*ca-bc\.pst is not charged: “Paper 31”\./u, 'the proof was not looked for under the code of the rule');
            strict_1.default.match(await held.issue('112'), /totalChanged/u);
            strict_1.default.equal(await held.issue('105'), 'succeeded');
        });
    });
});
