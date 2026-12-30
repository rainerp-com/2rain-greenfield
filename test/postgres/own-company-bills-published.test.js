"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-833 (estimate 400 s)
/**
 * INTERCO-BILL-1: the part goes the whole way an owner takes: saved, approved
 * and published. The change keeps the two buttons as they were when it was
 * drafted, and the changes after it are played again over the same bytes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_press_js_1 = require("../helpers/engine-press.js");
const own_company_bills_design_js_1 = require("../helpers/own-company-bills-design.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
/** What the company has already, as it is stored. */
const installed = (0, own_company_bills_design_js_1.ownBillsDesign)(own_company_bills_design_js_1.BEFORE_OWN_BILLS).changes.map(({ patch }, at) => ({
    name: `before, ${String(at)}`,
    draft: () => patch,
}));
(0, node_test_1.default)('INTERCO-BILL-1: published with its two buttons, and the next change after it', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('own-company-bills-published', [], async (w) => {
    /** The buttons of the release that is live now. */
    const live = async () => {
        const client = await w.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SELECT set_config('north_star.tenant_id', tenant_id::text, true), set_config('north_star.environment_id', environment_id::text, true)
                 FROM platform.active_release_pointers`);
            const { rows } = await client.query(`SELECT north_star_internal.ledger_release_projection(release_id, 'northstar.compiler:projection-family.surface-manifest')->'surfaces' AS surfaces
                 FROM platform.active_release_pointers`);
            strict_1.default.equal(rows.length, 1);
            return rows[0].surfaces
                .flatMap(({ popupActions }) => popupActions ?? [])
                .map(({ revision }) => revision?.actionId)
                .sort();
        }
        finally {
            await client.query('ROLLBACK');
            client.release();
        }
    };
    const both = [
        (0, engine_press_js_1.placedButton)('makeBillThere', own_company_bills_design_js_1.INVOICE, 'detail'),
        (0, engine_press_js_1.placedButton)('nameOwnCompany', 'party', 'detail'),
    ];
    // Its invoices and bills have those of their own part (Mark as sent).
    const before = await live();
    strict_1.default.ok(!before.some((id) => both.includes(id)));
    const added = async () => (await live()).filter((id) => !before.includes(id));
    await w.ship([{ name: 'The part', draft: () => (0, own_company_bills_design_js_1.becomesBill)() }]);
    strict_1.default.deepEqual(await added(), both);
    // The next change plays the recorded one again and compares the bytes.
    await w.ship([{ name: 'Off', draft: () => (0, own_company_bills_design_js_1.becomesBill)(false) }]);
    strict_1.default.deepEqual(await added(), both);
    strict_1.default.equal((await live()).length, before.length + both.length);
}, installed));
