"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withResultMarks = withResultMarks;
exports.withShopSwitched = withShopSwitched;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const job_months_world_js_1 = require("./job-months-world.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const result_marks_design_js_1 = require("./result-marks-design.js");
__exportStar(require("./result-marks-design.js"), exports);
async function withResultMarks(tenantSlug, papers, body, plain = false, options, 
/** ONE-SHOP-ROLE-1: what the owner adds to the design. */
added = (authored) => authored, counterparty) {
    const { authored, bindings } = (0, result_marks_design_js_1.markedDesign)(papers, plain, counterparty);
    await (0, job_months_world_js_1.withJobMonths)(tenantSlug, papers === 'bill' ? 'bill' : 'invoice', async (world) => body({ ...world, ...(await marks(world)) }), undefined, (0, open_item_fixture_js_1.applicationFromFixture)({ authored: added(authored), bindings }), options);
}
/** A company where “Result by: Shop” is no part of the design it began with:
 * the owner turns it on, takes it back and turns it on again in Customize. */
async function withShopSwitched(tenantSlug, papers, body, options) {
    const compiled = (0, open_item_fixture_js_1.applicationFromFixture)((0, result_marks_design_js_1.markedDesign)(papers, true));
    await (0, job_months_world_js_1.withJobMonths)(tenantSlug, papers === 'bill' ? 'bill' : 'invoice', async (world) => {
        const customize = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug,
            compiledApplication: compiled,
        });
        const { service } = customize;
        try {
            await body({ ...world, ...(await marks(world)) }, {
                on: async () => {
                    const drafted = await service.draft((0, result_marks_design_js_1.resultByShop)(papers), 'visualBuilder');
                    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                    await service.approve(drafted.patchId);
                    const live = await service.activate(drafted.patchId);
                    strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                },
                back: async () => {
                    const { status } = await service.rollback();
                    strict_1.default.equal(status, 'rolledBack');
                },
            });
        }
        finally {
            await customize.close();
        }
    }, undefined, compiled, options);
}
async function marks(w) {
    const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const [shops] = await w.trusted([
        [
            `SELECT s->>'physicalTableName' AS tbl,s#>>'{archive,archivedAtColumn}' AS col FROM platform.active_release_pointers p,
         jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
           'northstar.compiler:projection-family.storage-target')->'entities') s
        WHERE (p.tenant_id,p.environment_id)=($1,$2) AND s->>'entityId'=$3`,
            [...w.scope, result_marks_design_js_1.SHOP],
        ],
    ]);
    const table = `north_star_module."${shops.tbl}"`;
    const invoke = async (...args) => {
        const result = await w.world.invoke(...args);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const shop = async (owner, name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke('custom_shop_create', {
            recordId,
            legalEntityId: owner,
            values: { [`${result_marks_design_js_1.NS}field.custom_shop_name`]: name },
            relations: {},
        });
        return recordId;
    };
    /** A department belongs to no company: every company shares the list. */
    const department = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke('custom_department_create', {
            recordId,
            values: { [`${result_marks_design_js_1.NS}field.custom_department_name`]: name },
            relations: {},
        });
        return recordId;
    };
    /** Net debit in cents by shop; `-` is not marked. Income and cost only. */
    const byShop = async (owner, names) => {
        const { rows } = await w.pool.query(`SELECT coalesce($4::jsonb->>(SELECT m->>'recordId' FROM jsonb_array_elements(s.members) m WHERE m->>'dimensionId'='shop'),'-') AS shop,
              sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id AND r.role_class IN ('income','expense')
         LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
           (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1`, [
            ...w.scope,
            owner,
            JSON.stringify(Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k]))),
        ]);
        const found = Object.fromEntries(rows.filter((r) => r.net !== '0').map((r) => [r.shop, Number(r.net)]));
        // After every step: all shops and what is not marked equal the books, as
        // the statement itself adds them up, and no balance line has a mark.
        const [books] = (await w.pool.query(`SELECT coalesce(sum(b.debit_total-b.credit_total),0)::text AS net,
                (SELECT count(*) FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
                  WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) AND l.dimension_set_id IS NOT NULL
                    AND r.role_class NOT IN ('income','expense'))::text AS stray
           FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
           JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
          WHERE (b.tenant_id,b.environment_id,b.company_id)=($1,$2,$3)`, [...w.scope, owner])).rows;
        strict_1.default.equal(Object.values(found).reduce((sum, net) => sum + net, 0), Number(books.net), 'the shops and what is not marked are not the books');
        strict_1.default.equal(books.stray, '0', 'a balance line has a mark');
        return found;
    };
    const journal = async (owner, lines, links = {}, extra = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const field = (name) => `${result_marks_design_js_1.NS}field.bookkeeping_draft_${name}`;
        await invoke('bookkeeping_draft_create', {
            recordId,
            legalEntityId: owner,
            values: {
                [field('kind')]: `${result_marks_design_js_1.NS}option.bookkeeping_draft_kind_manual`,
                [field('currency')]: 'CAD',
                [field('date')]: '2025-03-01',
                [field('memo')]: 'By hand',
                ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [field(k), v])),
            },
            relations: links,
        });
        for (const [at, [account, side, amount, own]] of lines.entries())
            await invoke('bookkeeping_draft_line_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: owner,
                relations: {
                    [`${result_marks_design_js_1.NS}relation.bookkeeping_draft_line_draft`]: recordId,
                    ...own,
                },
                values: {
                    [field('line_number')]: String(at + 1),
                    [field('line_account_code')]: account,
                    [field('line_side')]: `${result_marks_design_js_1.NS}option.bookkeeping_draft_line_side_${side}`,
                    [field('line_amount')]: amount,
                },
            });
        await invoke('bookkeeping_draft_ready', {
            recordId,
            expectedRevision: 1,
        });
        return {
            recordId,
            review: () => w.app.entry.run(MANAGER, (view) => w.app.operationGateway
                .prepareIssueConfirmation(view, result_marks_design_js_1.POST_JOURNAL, recordId, owner)
                .then(({ review }) => review)),
            post: () => w.app.entry.run(MANAGER, async (view) => {
                const { grant, review } = await w.app.operationGateway.prepareIssueConfirmation(view, result_marks_design_js_1.POST_JOURNAL, recordId, owner);
                const result = await w.app.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: result_marks_design_js_1.POST_JOURNAL,
                    input: review.input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: grant,
                }, w.app.operationMediation.issueInvocation(view, 'UI'));
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return review;
            }),
        };
    };
    const setShopArchived = (id, archived) => w.pool.query(`UPDATE ${table} SET "${shops.col}"=${archived ? 'now()' : 'NULL'} WHERE record_id=$1`, [id]);
    /** Another shop on an issued paper, past every page: a storage step. */
    const relink = async (record, to) => {
        const [paper] = await w.trusted([
            [
                `SELECT s->>'physicalTableName' AS tbl,r#>>'{relationColumn,physicalName}' AS col FROM platform.active_release_pointers p
           CROSS JOIN LATERAL north_star_internal.ledger_release_projection(p.release_id,'northstar.compiler:projection-family.storage-target') plan
           CROSS JOIN LATERAL jsonb_array_elements(plan->'relations') r
           JOIN LATERAL jsonb_array_elements(plan->'entities') s ON s->>'entityId'=r->>'sourceEntityId'
          WHERE (p.tenant_id,p.environment_id)=($1,$2) AND r->>'relationId'=$3`,
                [...w.scope, result_marks_design_js_1.BILL_SHOP],
            ],
        ]);
        await w.pool.query(`UPDATE north_star_module."${paper.tbl}" SET "${paper.col}"=$2 WHERE record_id=$1`, [record, to]);
    };
    /** The same person without the right to read the list of shops. */
    const withoutShopRead = async (work) => {
        const { rows } = await w.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *', [`${result_marks_design_js_1.NS}permission.custom_shop_read`]);
        strict_1.default.ok(rows.length > 0, 'nobody could read shops to begin with');
        try {
            return await work();
        }
        finally {
            for (const row of rows) {
                const names = Object.keys(row);
                await w.pool.query(`INSERT INTO platform.current_policy_permission_grants(${names.join(',')}) VALUES (${names.map((_, i) => `$${String(i + 1)}`).join(',')})`, Object.values(row));
            }
        }
    };
    return {
        table,
        shop,
        department,
        byShop,
        journal,
        relink,
        setShopArchived,
        withoutShopRead,
    };
}
