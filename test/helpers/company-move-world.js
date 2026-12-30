"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HUT = exports.VAN = exports.ISLAND = exports.FABRICATION = exports.RENTAL = void 0;
exports.companyMoves = companyMoves;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const count_books_world_js_1 = require("./count-books-world.js");
const stock_books_fixture_js_1 = require("./stock-books-fixture.js");
const stock_operator_fixture_js_1 = require("./stock-operator-fixture.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
/** One has a lower ID than the shop, one a higher: each way round is tried. */
exports.RENTAL = '10000000-0000-4000-8000-000000000001';
exports.FABRICATION = 'e0000000-0000-4000-8000-000000000001';
exports.ISLAND = 'c0000000-0000-4000-8000-000000000001';
/** Two that keep no stock in their books. */
exports.VAN = '20000000-0000-4000-8000-000000000001';
exports.HUT = 'd0000000-0000-4000-8000-000000000001';
/**
 * INTERCO-STOCK-1: the shop (`COMPANY`) beside other companies of the same
 * owner, each with books, stock accounts and the accounts of each pair. Every
 * name and figure is invented.
 */
async function companyMoves(w, p) {
    const { world, runtime, manager, ns, pool, scope } = w;
    const open = (opened = true) => (0, count_books_world_js_1.openStockDifferences)(pool, opened, 'companyMoves');
    const ledger = (company, id, code, role, active = true, label = code) => p.scoped((db) => db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)', [company, id, code, `northstar.ledger:role.${role}`, label, active]));
    const company = async (id, code, books, 
    /** A calendar of its own, which has to be there before its books. */
    zone) => {
        const made = await world.invoke('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [ns + 'field.legal_entity_name']: code,
                [ns + 'field.legal_entity_code']: code.toUpperCase().slice(0, 12),
                [ns + 'field.legal_entity_is_default']: false,
                [ns + 'field.legal_entity_status']: ns + 'option.legal_entity_status_active',
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        if (zone)
            await pool.query("SELECT north_star_internal.business_calendar_put($1,$2,$3,'-infinity',$4,'00:00',1::smallint,1::smallint)", [scope.t, scope.e, id, zone]);
        const s = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE;
        await pool.query(`SELECT platform.provision_inventory_scope($1,$2,$3,$4,$5,$6,$7,
         (SELECT contract_release_root FROM platform.inventory_posting_configurations WHERE legal_entity_id=$8),
         $9::smallint,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`, [
            scope.t,
            scope.e,
            id,
            code.toUpperCase(),
            code,
            s.timeZone,
            s.businessDayBoundary,
            agent_world_js_1.COMPANY,
            s.configurationVersion,
            s.negativeStock,
            s.maximumBackdateDays,
            s.adjustmentReasonRequirement,
            s.transferReasonRequirement,
            s.countReasonRequirement,
            s.correctionReasonRequirement,
            s.rebaselineReasonRequirement,
            s.adjustmentApprovalThreshold,
            s.transferApprovalThreshold,
            s.countApprovalThreshold,
            s.correctionApprovalThreshold,
            s.rebaselineApprovalThreshold,
        ]);
        if (!books)
            return;
        const accounts = {
            asset: (0, node_crypto_1.randomUUID)(),
            clearing: (0, node_crypto_1.randomUUID)(),
            cost: (0, node_crypto_1.randomUUID)(),
        };
        await p.scoped(async (db) => {
            await db.query('SELECT north_star_internal.ledger_provision_company($1)', [id]);
            await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [id]);
        });
        await ledger(id, accounts.asset, '1200', 'inventory_asset');
        await ledger(id, accounts.clearing, '2100', 'accrued_liability');
        await ledger(id, accounts.cost, '5000', 'cost_of_sales');
        await p.scoped(async (db) => {
            await (0, stock_operator_fixture_js_1.operatorDesignatesStockAccounts)(db, id, accounts.asset, accounts.clearing);
            await (0, stock_operator_fixture_js_1.operatorDesignatesCostOfSales)(db, id, accounts.cost);
        });
    };
    const pairs = new Map();
    let codes = 0;
    /** What each owes the other: two accounts in both, as the owner sets them. */
    const pair = async (a, b) => {
        for (const [own, other] of [
            [a, b],
            [b, a],
        ]) {
            const ids = { from: (0, node_crypto_1.randomUUID)(), to: (0, node_crypto_1.randomUUID)() };
            codes += 1;
            await ledger(own, ids.from, String(1900 + codes), 'other_current_asset');
            await ledger(own, ids.to, String(2900 + codes), 'other_current_liability');
            await p.scoped((db) => db.query('SELECT north_star_internal.ledger_intercompany_designate($1,$2,$3,$4,gen_random_uuid())', [own, other, ids.from, ids.to]));
            pairs.set(own + other, ids);
        }
    };
    const receiveIn = async (company, item, lines) => {
        const received = await (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item }, p.supplier).receive(lines, company);
        strict_1.default.equal(received.result.outcome, 'succeeded', JSON.stringify(received.result));
    };
    /** Pieces put in or taken out by hand, in a company without stock in its books. */
    const adjust = async (legalEntityId, item, quantity, number, place = w.location) => {
        const id = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        const values = (kind, of) => Object.fromEntries(Object.entries(of).map(([k, v]) => [`${ns}field.${kind}_${k}`, v]));
        for (const [kind, recordId, of, relations] of [
            [
                'inventory_transaction',
                id,
                {
                    actor_id: 'fixture',
                    effective_at: at,
                    recorded_at: at,
                    reason_code: 'FOUND',
                    reason_narrative: 'Counted in',
                    source_id: id,
                    source_type: 'inventoryTransaction',
                    state: `${ns}option.inventory_transaction_state_draft`,
                    type: `${ns}option.inventory_transaction_type_adjustment`,
                },
                {},
            ],
            [
                'inventory_transaction_line',
                (0, node_crypto_1.randomUUID)(),
                {
                    item_id: item,
                    [quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']: place,
                    line_number: '1',
                    quantity,
                    unit_id: 'EA',
                    ...(number !== undefined && { tracking_number: number }),
                },
                { [`${ns}relation.inventory_transaction_line_transaction`]: id },
            ],
        ]) {
            const made = await world.invoke(`${kind}_create`, {
                recordId,
                legalEntityId,
                relations,
                values: values(kind, of),
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        }
        const posted = await world.invoke('inventory_transaction_post', {
            recordId: id,
            expectedRevision: 1,
        });
        strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
    };
    const numbered = async (mode, companies) => {
        const at = { tenantId: scope.t, environmentId: scope.e };
        const owner = await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, at, 'staff-owner');
        for (const one of companies)
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, at, owner, one);
        const id = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke('item_create', {
            recordId: id,
            relations: {},
            values: {
                [ns + 'field.item_sku']: 'NO-' + id.slice(0, 6),
                [ns + 'field.item_name']: 'Pump ' + mode,
                [ns + 'field.item_base_unit']: 'EA',
                [ns + 'field.item_tracking']: `${ns}option.item_tracking_${mode}`,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return id;
    };
    const goods = (from, to, lines, places = {}) => ({
        ask: {
            from,
            to,
            fromPlace: places.from ?? w.location,
            toPlace: places.to ?? w.location,
            lines,
        },
    });
    /** What is read, with what the form carries to the yes. */
    const preview = (subject, key = (0, node_crypto_1.randomUUID)()) => runtime.entry.run(manager, async (view) => {
        const shown = await runtime.companyMoves.preview(view, subject);
        return shown.kind === 'preview'
            ? { ...shown, token: shown.grant(), requestKey: key }
            : shown;
    });
    const confirm = (subject, shown) => runtime.entry.run(manager, (view) => runtime.companyMoves.confirm(view, subject, shown));
    const said = (shown) => {
        strict_1.default.equal(shown.kind, 'preview', JSON.stringify(shown));
        return shown;
    };
    const done = (answer) => {
        strict_1.default.equal(answer.kind, 'moved', JSON.stringify(answer));
        return answer;
    };
    /** Read, then the yes. */
    const move = async (subject) => {
        const shown = said(await preview(subject));
        return { shown, moved: done(await confirm(subject, shown)) };
    };
    const refused = async (subject, words) => {
        const before = await everything();
        const shown = await preview(subject);
        strict_1.default.equal(shown.kind, 'refused', JSON.stringify(shown));
        strict_1.default.match(shown.sentence, words);
        strict_1.default.deepEqual(await everything(), before, 'a refusal wrote something');
    };
    /** Rows that any part of a move writes: a refusal leaves every count alone. */
    const everything = async () => (await pool.query(`SELECT (SELECT count(*) FROM platform.inventory_movement_facts) AS facts,
            (SELECT count(*) FROM platform.stock_company_moves) AS moves,
            (SELECT count(*) FROM platform.ledger_entries) AS entries,
            (SELECT count(*) FROM platform.stock_accounting_outcomes) AS outcomes,
            (SELECT count(*) FROM platform.semantic_operation_receipts) AS receipts,
            (SELECT count(*) FROM platform.trust_action_invocations WHERE outcome='SUCCEEDED') AS done`)).rows[0];
    /** Net cents of a company on one kind of account. */
    const cents = async (id, role, account) => Number((await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS n
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE l.company_id=$1 AND a.kind_role_id=$2 AND ($3::uuid IS NULL OR a.account_id=$3)`, [id, `northstar.ledger:role.${role}`, account ?? null])).rows[0].n);
    const stock = (id) => cents(id, 'inventory_asset');
    /** What `other` owes `own` on the pair's own account, and the reverse. */
    const owed = (own, other) => cents(own, 'other_current_asset', pairs.get(own + other).from);
    const owes = async (own, other) => 0 -
        (await cents(own, 'other_current_liability', pairs.get(own + other).to));
    /** [pieces, cents] of one item in one company, from its own stock book. */
    const book = async (id, item) => {
        const { rows } = await pool.query(`SELECT coalesce(sum(f.quantity_delta),0)::float8::text AS n,coalesce(sum(k.minor_delta),0)::text AS m
         FROM platform.inventory_movement_facts f LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE f.company_id=$1 AND f.item_id=$2`, [id, item]);
        return [Number(rows[0].n), Number(rows[0].m)];
    };
    /** Pieces on hand as the stock itself has them, by company. */
    const onHand = async (id, item) => {
        const table = (name) => w.f.storage.entities.find((e) => e.entityId === ns + 'entity.' + name);
        const balance = table('posted_stock_balance');
        const column = (name) => balance.columns.find((c) => c.canonicalFieldId === ns + 'field.posted_stock_balance_' + name).physicalName;
        const { rows } = await pool.query(`SELECT coalesce(sum("${column('posted_quantity')}"),0)::float8::text AS n FROM north_star_module."${balance.physicalTableName}"
        WHERE "${balance.legalEntity.column}"=$1 AND "${column('item_id')}"::text=$2`, [id, item]);
        return Number(rows[0].n);
    };
    /** The stock books of a company agree with its ledger, movement by movement. */
    const agrees = async (id, when) => {
        const rows = await p.scoped(async (db) => (await db.query('SELECT * FROM north_star_internal.stock_books_reconcile($1)', [
            id,
        ])).rows);
        for (const row of rows)
            strict_1.default.deepEqual([row.first_movement, row.difference], [null, '0'], `the stock books of ${id} disagree ${when}`);
        strict_1.default.equal(rows.reduce((sum, row) => sum + Number(row.fact_minor), 0), await stock(id), when);
    };
    /** The combined report's own lines for what companies owe each other. */
    const together = async (companies) => p.scoped(async (db) => {
        const pin = await runtime.entry.run(manager, async (view) => ({
            r: view.release.releaseId,
            f: view.pointer.fence,
            e: view.entryPolicyVersion,
        }));
        const month = (await db.query("SELECT to_char(now()+interval '1 day','YYYY-MM-01') AS m")).rows[0].m;
        const { rows } = await db.query(`SELECT row_kind,role_id,sum(debit-credit)::text AS n
           FROM platform.ledger_read_consolidated_trial_balance($1::uuid[],'CAD',$2::date,$3,$4,$5) GROUP BY 1,2`, [companies, month, pin.r, pin.f, pin.e]);
        const of = (role) => rows
            .filter((r) => r.role_id === `northstar.ledger:role.${role}`)
            .reduce((sum, r) => sum + Number(r.n), 0);
        return {
            stock: of('inventory_asset'),
            between: of('other_current_asset') + of('other_current_liability'),
            differences: rows.filter((r) => r.row_kind === 'difference').length,
        };
    });
    /** The signed-in person holds only this company while `check` runs. */
    const onlyIn = async (id, check) => {
        const { rows } = await pool.query(`UPDATE platform.current_policy_memberships m SET legal_entity_id=$1
         WHERE m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND m.principal_id=$2 RETURNING m.membership_id AS id`, [id, await runtime.entry.run(manager, async (view) => view.principalId)]);
        strict_1.default.ok(rows.length);
        try {
            await check();
        }
        finally {
            await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=ANY($1::uuid[])', [rows.map((r) => r.id)]);
        }
    };
    let customer = false;
    /** Pieces of an item in the shop held for a customer's order. */
    const hold = async (item, quantity, number) => {
        if (!customer) {
            const made = await world.invoke('party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [ns + 'field.party_role_kind']: ns + 'option.customer',
                    [ns + 'field.party_role_status']: ns + 'option.active',
                },
                relations: { [ns + 'relation.party_role_party']: p.supplier },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            customer = true;
        }
        const order = await (0, arrange_js_1.salesOrder)(world, p.supplier, [
            { item, quantity, price: '25' },
        ]);
        const { recordId } = await world.create('reservation', {
            item_id: item,
            location_id: w.location,
            number: `RSV-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            quantity,
            reason: 'Promised',
            state: `${ns}option.reservation_state_draft`,
            unit_id: 'EA',
            ...(number !== undefined && { tracking_number: number }),
        }, { order_line: order.lines[0] });
        const press = async (name) => {
            const done = await world.invoke(name, {
                recordId,
                expectedRevision: (await world.read('reservation', recordId)).revision,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        await press('reservation_reserve');
        return () => press('reservation_release');
    };
    await open();
    return {
        open,
        hold,
        ledger,
        company,
        pair,
        pairs,
        receiveIn,
        adjust,
        numbered,
        goods,
        preview,
        confirm,
        said,
        done,
        move,
        refused,
        everything,
        cents,
        stock,
        owed,
        owes,
        book,
        onHand,
        agrees,
        together,
        onlyIn,
    };
}
