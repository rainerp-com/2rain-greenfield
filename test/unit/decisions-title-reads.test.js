"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
// BATCH-250B (OWNER-JOURNEYS-5 review R9): a Decisions listing titles at most
// DECISION_TITLE_READS pending Customize designs from their terms, however
// many the database lists (up to 64); each read runs in a transaction of its
// own after the listing's transaction committed; the others keep the
// database's own label.
(0, node_test_1.default)('a Decisions listing reads the terms of at most DECISION_TITLE_READS designs, each in its own transaction after the listing', async () => {
    const listed = Array.from({ length: 64 }, (_, i) => ({
        kind: 'customize',
        target: (0, node_crypto_1.randomUUID)(),
        company: null,
        label: `Entries of design ${String(i)} count toward …`,
    }));
    const sent = [];
    const client = {
        query: async (sql) => {
            sent.push(sql.split('(')[0].trim());
            if (sql.includes('staff_review_choices'))
                return { rows: listed.map((row) => ({ ...row })) };
            if (sql.includes('staff_review_decision'))
                return {
                    rows: [
                        {
                            terms: {
                                targets: [
                                    {
                                        patches: [
                                            { change: { kind: 'addRecordType', label: 'Design' } },
                                        ],
                                    },
                                ],
                            },
                        },
                    ],
                };
            return { rows: [] };
        },
        release: () => undefined,
    };
    const pool = { connect: async () => client };
    const identity = new staff_identity_js_1.StaffIdentity(pool, {
        tenantId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
    }, (0, node_crypto_1.randomBytes)(32));
    const rows = await identity.choices((0, node_crypto_1.randomBytes)(32).toString('base64url'));
    strict_1.default.equal(staff_identity_js_1.DECISION_TITLE_READS, 16);
    strict_1.default.equal(rows.length, 64);
    strict_1.default.equal(rows.filter((row) => row.label === 'Design: new record type').length, staff_identity_js_1.DECISION_TITLE_READS);
    strict_1.default.equal(rows.filter((row) => row.label.startsWith('Entries of design')).length, 64 - staff_identity_js_1.DECISION_TITLE_READS);
    const reads = sent.filter((sql) => sql.includes('staff_review_decision'));
    strict_1.default.equal(reads.length, staff_identity_js_1.DECISION_TITLE_READS);
    // The listing commits first; then each read is BEGIN, scope, read, COMMIT.
    const listing = sent.indexOf('SELECT * FROM platform.staff_review_choices');
    strict_1.default.equal(sent[listing + 1], 'COMMIT');
    strict_1.default.ok(sent.indexOf('SELECT terms FROM platform.staff_review_decision') >
        listing + 1, 'a title was read inside the listing transaction');
    const first = sent.indexOf('SELECT terms FROM platform.staff_review_decision');
    strict_1.default.deepEqual(sent.slice(first - 2, first + 2), [
        'BEGIN',
        'SELECT set_config',
        'SELECT terms FROM platform.staff_review_decision',
        'COMMIT',
    ]);
});
