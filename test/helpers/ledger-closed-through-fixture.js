"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setClosedThroughAsOwner = setClosedThroughAsOwner;
const pg_1 = __importDefault(require("pg"));
/**
 * An owner fixture that sets a company's books closed-through date with no
 * Close behind it. Since CLOSE-1 the column itself refuses any move that is not
 * the second half of a boundary event of the same transaction
 * (`ledger_companies_closed_through_audited`), and fixtures that reset the date
 * to NULL cannot be expressed as an event at all. The statement therefore runs
 * with `session_replication_role = replica`, which skips ordinary triggers and
 * which only a superuser may set: no runtime role can take this path.
 */
async function setClosedThroughAsOwner(db, sql, params) {
    const client = db instanceof pg_1.default.Pool ? await db.connect() : db;
    try {
        await client.query('SET session_replication_role = replica');
        try {
            await client.query(sql, [...params]);
        }
        finally {
            await client.query('RESET session_replication_role');
        }
    }
    finally {
        if (db instanceof pg_1.default.Pool)
            client.release();
    }
}
