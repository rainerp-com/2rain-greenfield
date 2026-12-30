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
exports.today = exports.ACCOUNTS = void 0;
exports.firstOf = firstOf;
exports.withMonthlyBooks = withMonthlyBooks;
/**
 * BOOKS-MONTH-1: a company with books, an app that added the parts of a normal
 * month, and its pages as a person meets them: every press sends the fields of
 * the page's own form. Accounts and names are test cases only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const business_calendar_seed_js_1 = require("./business-calendar-seed.js");
const ledger_closed_through_fixture_js_1 = require("./ledger-closed-through-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
const postgres_js_1 = require("./postgres.js");
const visible_text_js_1 = require("./visible-text.js");
__exportStar(require("./monthly-books-designs.js"), exports);
exports.ACCOUNTS = [
    ['1000', 'cash', 'Till'],
    ['1010', 'cash', 'Bank'],
    ['1050', 'undeposited_funds', 'Undeposited funds'],
    ['1100', 'receivable', 'Accounts receivable'],
    ['2000', 'payable', 'Accounts payable'],
    ['2500', 'loan', 'Loan'],
    ['3000', 'owner_equity', 'Owner'],
    ['4000', 'revenue', 'Sales'],
    ['6000', 'expense', 'Rent'],
    ['6100', 'bank_fees', 'Bank fees'],
];
/** The first day of the month `months` from this one, in UTC. */
function firstOf(months) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1))
        .toISOString()
        .slice(0, 10);
}
const today = () => new Date().toISOString().slice(0, 10);
exports.today = today;
const attribute = (tag, name) => new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
function fieldsOf(html) {
    const form = /<form method="post">[\s\S]*?<\/form>/u.exec(html)?.[0] ?? '';
    const found = {};
    for (const [tag] of form.matchAll(/<input[^>]*>/gu)) {
        const name = attribute(tag, 'name');
        if (name &&
            (attribute(tag, 'type') !== 'checkbox' || / checked/u.test(tag)))
            found[name] = attribute(tag, 'value') ?? '';
    }
    for (const [select] of form.matchAll(/<select[\s\S]*?<\/select>/gu))
        found[attribute(select, 'name')] =
            / value="([^"]*)" selected/u.exec(select)?.[1] ?? '';
    return found;
}
async function withMonthlyBooks(slug, chain, run) {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(chain);
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication,
            databaseUrl,
            port: 0,
            tenantSlug: slug,
        });
        try {
            await run({
                ...(await worldOf(app, pool, slug, databaseUrl)),
                compiledApplication,
            });
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function worldOf(app, pool, slug, databaseUrl) {
    const world = (0, agent_world_js_1.worldOver)(app.runtime, slug, databaseUrl, slug);
    const { tenantId, environmentId } = app.runtime.identity;
    await (0, business_calendar_seed_js_1.seedBusinessCalendar)(pool, {
        tenantId,
        timeZone: 'UTC',
        boundary: '00:00',
    });
    /** Statements of the books' owner, in this tenant. */
    const asOwner = async (sql, values = []) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
            const { rows } = await client.query(sql, [...values]);
            await client.query('COMMIT');
            return rows;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    const accounts = new Map();
    const openBooks = async (company, start = firstOf(-8)) => {
        await asOwner('SELECT north_star_internal.ledger_provision_company($1)', [
            company,
        ]);
        await asOwner('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
            company,
            start,
        ]);
        for (const [code, kind, label] of exports.ACCOUNTS) {
            const id = (0, node_crypto_1.randomUUID)();
            accounts.set(`${company} ${code}`, id);
            await asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [company, id, code, `northstar.ledger:role.${kind}`, label]);
        }
    };
    await openBooks(agent_world_js_1.COMPANY);
    const { rows } = await pool.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan, release_id AS id
       FROM platform.active_release_pointers WHERE tenant_id = $1`, [tenantId]);
    const storage = rows[0].plan;
    const table = (entityId) => {
        const entity = storage.entities.find((e) => e.entityId === entityId);
        const column = (id) => `"${entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
            entity.derivedStateFields?.find((d) => d.fieldId === id)
                ?.physicalName ??
            storage.relations.find((r) => r.relationId === id)?.relationColumn
                .physicalName}"`;
        return { name: `north_star_module."${entity.physicalTableName}"`, column };
    };
    const listUrl = (entity, rest = {}, company = agent_world_js_1.COMPANY) => `${app.baseUrl}/?${new URLSearchParams({
        surface: `${monthly_books_designs_js_1.NS}:surface.${entity}_list`,
        [`${monthly_books_designs_js_1.NS}:parameter.${entity}_list_legal_entity_scope`]: company,
        ...rest,
    }).toString()}`;
    const recordUrl = (entity, recordId, rest = {}, company = agent_world_js_1.COMPANY) => `${app.baseUrl}/?${new URLSearchParams({
        surface: `${monthly_books_designs_js_1.NS}:surface.${entity}_detail`,
        record: recordId,
        [`${monthly_books_designs_js_1.NS}:parameter.${entity}_get_legal_entity_scope`]: company,
        ...rest,
    }).toString()}`;
    /** A page, or a press of its form; a press that sends elsewhere is followed. */
    const visit = async (at, body, actor = 'manager') => {
        const response = await fetch(at, {
            headers: {
                cookie: `northstar-demo-actor=${actor}`,
                ...(body && { origin: new URL(at).origin }),
            },
            ...(body && {
                method: 'POST',
                redirect: 'manual',
                body: new URLSearchParams(body),
            }),
        });
        const next = response.headers.get('location');
        if (response.status === 303 && next)
            return visit(new URL(next, at).toString(), undefined, actor);
        const html = await response.text();
        const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
        return {
            status: response.status,
            html: main,
            text: (0, visible_text_js_1.pageText)(main),
            fields: fieldsOf(main),
        };
    };
    return {
        app,
        pool,
        databaseUrl,
        world,
        tenantId,
        environmentId,
        releaseId: rows[0].id,
        asOwner,
        openBooks,
        storage,
        table,
        listUrl,
        recordUrl,
        visit,
        closeThrough: (day, company = agent_world_js_1.COMPANY) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=$4 WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [tenantId, environmentId, company, day]),
        /** A journal draft typed on its own form. */
        async journal(date, memo, lines, company = agent_world_js_1.COMPANY) {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = async (local, input) => {
                const done = await world.invoke(local, input);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await made('bookkeeping_draft_create', {
                recordId,
                legalEntityId: company,
                relations: {},
                values: {
                    [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_kind`]: `${monthly_books_designs_js_1.NS}:option.bookkeeping_draft_kind_manual`,
                    [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_currency`]: 'CAD',
                    [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_date`]: date,
                    [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_memo`]: memo,
                },
            });
            for (const [at, [account, side, amount]] of lines.entries())
                await made('bookkeeping_draft_line_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    relations: {
                        [`${monthly_books_designs_js_1.NS}:relation.bookkeeping_draft_line_draft`]: recordId,
                    },
                    values: {
                        [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_line_number`]: String(at + 1),
                        [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_line_account_code`]: account,
                        [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_line_side`]: `${monthly_books_designs_js_1.NS}:option.bookkeeping_draft_line_side_${side === 'D' ? 'debit' : 'credit'}`,
                        [`${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_line_amount`]: amount,
                    },
                });
            return recordId;
        },
        /** Every live draft with this memo: its day, state and lines, by day. */
        async drafts(memo, company = agent_world_js_1.COMPANY) {
            const head = table(monthly_books_designs_js_1.DRAFT);
            const line = table(`${monthly_books_designs_js_1.DRAFT}_line`);
            const f = (local) => `${monthly_books_designs_js_1.NS}:field.bookkeeping_draft_${local}`;
            const { rows: found } = await pool.query(`SELECT h.record_id AS id, h.${head.column(f('date'))}::text AS day,
                split_part(h.${head.column(`${monthly_books_designs_js_1.NS}:derived_state_field.machine.bookkeeping_draft_lifecycle`)}, 'draft_state_', 2) AS state,
                (SELECT array_agg(l.${line.column(f('line_account_code'))} || ' ' || upper(left(split_part(l.${line.column(f('line_side'))}, '_side_', 2), 1)) || ' ' || trim_scale(l.${line.column(f('line_amount'))})
                    ORDER BY l.${line.column(f('line_number'))}) FROM ${line.name} l
                  WHERE l.${line.column(`${monthly_books_designs_js_1.NS}:relation.bookkeeping_draft_line_draft`)} = h.record_id) AS lines
           FROM ${head.name} h
          WHERE h.legal_entity_id = $1 AND h.${head.column(f('memo'))} = $2 AND h.archived_at IS NULL ORDER BY 2`, [company, memo]);
            return found;
        },
        accounts,
        async supplier(name) {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke('party_create', {
                recordId,
                relations: {},
                values: {
                    [`${monthly_books_designs_js_1.NS}:field.party_number`]: name.replaceAll(' ', '-').toUpperCase(),
                    [`${monthly_books_designs_js_1.NS}:field.party_name`]: name,
                },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        },
        /** A document of these types, issued into the books on its own form's way. */
        async issue(type, recordId, account, company = agent_world_js_1.COMPANY, actor = 'manager') {
            const operationId = `${monthly_books_designs_js_1.NS}:operation.${type}_action_issue`;
            return app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, async (view) => {
                const { review, grant } = await app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, company, undefined, account);
                const done = await app.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: grant,
                }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            });
        },
        /** An issued supplier bill of one line. */
        async bill(supplier, name, amount, date = (0, exports.today)(), company = agent_world_js_1.COMPANY, 
        /** BATCH-272: its tax code, where bills have tax. */
        code, 
        /** TICK-ACT-1: another type of bill of the same shape. */
        type = 'custom_office_bill') {
            const own = (local) => `${monthly_books_designs_js_1.NS}:field.${type}_${local}`;
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = async (local, input) => {
                const done = await world.invoke(local, input);
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await made(`${type}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                    [own('name')]: name,
                    [own('currency')]: 'CAD',
                    [own('document_date')]: date,
                },
                relations: { [`${monthly_books_designs_js_1.NS}:relation.${type}_supplier`]: supplier },
            });
            await made(`${type}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [own('lines_line_number')]: '1',
                    [own('lines_item')]: name,
                    [own('lines_amount')]: amount,
                    ...(code && { [own('lines_tax_code')]: code }),
                },
                relations: {
                    [`${monthly_books_designs_js_1.NS}:relation.${type}_lines_parent`]: recordId,
                },
            });
            await this.issue(type, recordId, undefined, company);
            return recordId;
        },
        /** Every document of a type: name, amount, still open, and its state. */
        async documents(entityId) {
            const t = table(entityId);
            const local = entityId.slice(entityId.indexOf('.', 12) + 1);
            const f = (name) => t.column(`${entityId.replace(':entity.', ':field.')}_${name}`);
            const { rows: found } = await pool.query(`SELECT record_id AS id, ${f('name')} AS name, trim_scale(${f('total')})::text AS total,
                trim_scale(${f('balance')})::text AS balance,
                ${t.column(`${entityId.replace(':entity.', ':derived_state_field.machine.')}`)} AS state
           FROM ${t.name} ORDER BY 2, 3`);
            // The release's own verification leaves records of every type.
            return found
                .filter((row) => !/^V-[a-p]{64}$/u.test(row.name))
                .map((row) => ({
                ...row,
                state: row.state.split(`${local}_`).at(-1),
            }));
        },
        /** What each account stands at, in cents, debit less credit. */
        async books(company = agent_world_js_1.COMPANY) {
            const { rows: found } = await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
           FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
          WHERE l.company_id = $1 GROUP BY 1 ORDER BY 1`, [company]);
            return Object.fromEntries(found.map((r) => [r.code, r.net]));
        },
        async entries() {
            const { rows: found } = await pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries');
            return Number(found[0].n);
        },
    };
}
