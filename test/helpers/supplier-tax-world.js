"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TAX_C = exports.TAX_N = exports.TAX_H = exports.TAX_B = exports.TAX_A = void 0;
exports.supplierTaxes = supplierTaxes;
exports.supplierTaxShop = supplierTaxShop;
/**
 * SALES-TAX-T7A: the invented taxes of the supplier-bill tests, entered as an
 * installer's fixture enters them (the page for them is SALES-TAX-T2's).
 * Tax A is 10 % and claimed in full, tax B 4 % and not claimed, tax H 10 % and
 * claimed by half. Place 1 has a tax number of the company; place 2 has none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const document_tax_refusals_js_1 = require("../../apps/web/src/document-tax-refusals.js");
exports.TAX_A = 'tax-a';
exports.TAX_B = 'tax-b';
exports.TAX_H = 'tax-h';
/** A tax of the place where the company has no number. */
exports.TAX_N = 'tax-n';
/** A tax whose own name holds a comma and a semicolon. */
exports.TAX_C = 'tax-c';
const TAXES = {
    [exports.TAX_A]: ['Tax A', 'place-1', '10', '100'],
    [exports.TAX_B]: ['Tax B', 'place-1', '4', '0'],
    [exports.TAX_H]: ['Tax H', 'place-1', '10', '50'],
    [exports.TAX_N]: ['Tax N', 'place-2', '10', '100'],
    [exports.TAX_C]: ['Tax C, special; part 2', 'place-1', '10', '100'],
};
async function supplierTaxes(pool, [tenant, environment, company]) {
    const receipt = async (action) => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`, [tenant, environment, id, (0, node_crypto_1.randomUUID)(), action]);
        return id;
    };
    await pool.query("INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-1','Place 1'),($1,$2,'place-2','Place 2')", [tenant, environment]);
    const code = async (name, taxes, from = '2020-01-01', rates = {}, 
    /** TAX-IN-COST-1: another claimed share than the tax's usual one. */
    claimed = {}) => pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
        tenant,
        environment,
        JSON.stringify({
            code: name,
            label: `${name} (invented)`,
            active: true,
            version: {
                effectiveFrom: from,
                components: taxes.map((id) => ({
                    componentId: id,
                    label: TAXES[id][0],
                    jurisdictionId: TAXES[id][1],
                    ratePercent: rates[id] ?? TAXES[id][2],
                    recoverablePercent: claimed[id] ?? TAXES[id][3],
                })),
            },
        }),
        await receipt('putCode'),
    ]);
    await code('BOTH', [exports.TAX_A, exports.TAX_B]);
    await code('ONLY-A', [exports.TAX_A]);
    await code('ONLY-H', [exports.TAX_H]);
    await code('ONLY-N', [exports.TAX_N]);
    await code('ONLY-C', [exports.TAX_C]);
    await code('NONE', []);
    await pool.query(`INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'place-1','NO-31','2020-01-01',$4)`, [tenant, environment, company, await receipt('putRegistration')]);
    /** An account of a tax: what is claimed back of it, or what is collected. */
    const account = async (number, taxes, use = 'tax_recoverable') => {
        const id = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,$4,$5,'northstar.ledger:role.'||$6,true,$5)`, [tenant, environment, company, id, number, use]);
        for (const tax of taxes)
            await pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
         VALUES ($1,$2,$3,'northstar.ledger:role.'||$4,$5,$6)`, [tenant, environment, company, use, tax, id]);
    };
    /** The entries of one record: reason, then account, tax, side and cents. */
    const entries = async (recordId) => (await pool.query(`SELECT x.reason_code AS reason, array_agg(concat_ws(' ',a.account_code,l.qualifier,l.side,l.amount) ORDER BY a.account_code,l.qualifier,l.side) AS legs
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
          WHERE x.record_id=$1 GROUP BY x.entry_id,x.entry_number,x.reason_code ORDER BY x.entry_number`, [recordId])).rows.map(({ reason, legs }) => [
        reason?.split('.').at(-1) ?? 'hand',
        ...legs,
    ]);
    /** The stored figures of one document: tax, claimed, ours when typed. */
    const evidence = async (recordId) => (await pool.query(`SELECT concat_ws(' ',c.component_id,c.tax,c.recoverable,c.computed_tax) AS row FROM platform.document_tax_assessments a
           JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
          WHERE a.record_id=$1 ORDER BY c.component_id`, [recordId])).rows.map(({ row }) => row);
    /** Another account is chosen for a tax, as Put account records it. */
    const move = async (tax, number) => {
        const id = (0, node_crypto_1.randomUUID)();
        const at = [tenant, environment, company];
        const kind = 'northstar.ledger:role.tax_recoverable';
        await pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       VALUES ($1,$2,$3,$4,$5,$6,true,$5)`, [...at, id, number, kind]);
        await pool.query('UPDATE platform.ledger_account_bindings SET account_id=$6 WHERE (tenant_id,environment_id,company_id,role_id,qualifier)=($1,$2,$3,$4,$5)', [...at, kind, tax, id]);
    };
    return { code, account, entries, evidence, move };
}
/** The supplier design with these taxes: bought, billed, sent back, credited. */
async function supplierTaxShop(w) {
    const { operation: op } = w;
    const taxes = await supplierTaxes(w.pool, w.keys);
    await taxes.account('1300', [exports.TAX_A, exports.TAX_H]);
    await taxes.account('1310', [exports.TAX_B]);
    await w.account('5100', 'purchase_price_variance');
    const supplier = await w.supplier('ACME');
    let items = 0;
    /** One line for each quantity and cost, of an item of its own. */
    const bought = async (quantity, cost, ...more) => w.buy(supplier, await w.item(`KIT-${String(++items)}`), [
        { quantity, cost },
        ...more,
    ]);
    const draft = (lot, quantity, price, amount, code, printed) => w.draftBill(lot, [{ quantity, price, amount, ...(code && { code }) }], printed === undefined ? {} : { tax_as_printed: printed });
    /** What changed on the accounts while `run` ran, in cents. */
    const moved = async (run) => {
        const before = await w.balances();
        await run();
        const after = await w.balances();
        return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])]
            .map((k) => [k, Number(after[k] ?? 0) - Number(before[k] ?? 0)])
            .filter(([, v]) => v !== 0));
    };
    const back = async (lot, quantity) => {
        const sent = await w.draftReturn(lot, [{ quantity }]);
        await w.confirm(sent.id, op.sendBack);
        return { ...sent, line: sent.lines[0] };
    };
    const credit = (sent, quantity, amount) => w.draftCredit(supplier, sent, [{ line: sent.line, quantity, amount }]);
    const refused = async (work) => {
        const error = await work.then(() => strict_1.default.fail('it was accepted'), (reason) => reason);
        return (0, document_tax_refusals_js_1.documentTaxRefusal)(error) ?? error.message;
    };
    return { op, taxes, supplier, bought, draft, moved, back, credit, refused };
}
