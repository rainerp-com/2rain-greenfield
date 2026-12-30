"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.allMigrations = void 0;
exports.functionTexts = functionTexts;
exports.lastFunctionText = lastFunctionText;
/**
 * The text of a database function as the last migration that states it leaves
 * it. A test that names a file goes on reading it when a later migration states
 * the function again, and stays green while the live text has lost a row.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const migrations = () => (0, node_fs_1.globSync)('db/migrations/*.sql')
    .sort()
    .map((file) => ({ file, sql: (0, node_fs_1.readFileSync)(file, 'utf8') }));
/** Each text a migration gives `name`, the first one first. */
function functionTexts(name) {
    const stated = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION ${name.replaceAll('.', '\\.')}\\s*\\([\\s\\S]*?\\bAS\\s+(\\$\\w*\\$)[\\s\\S]*?\\1`, 'gu');
    return migrations().flatMap(({ file, sql }) => [...sql.matchAll(stated)].map(([text]) => ({ file, text })));
}
/** `name` with its schema: "north_star_internal.staff_member_closed_part". */
function lastFunctionText(name) {
    const last = functionTexts(name).at(-1);
    strict_1.default.ok(last, `no migration states ${name}`);
    return last.text;
}
/** Every migration's text, for what any of them may raise. */
const allMigrations = () => migrations()
    .map(({ sql }) => sql)
    .join('\n');
exports.allMigrations = allMigrations;
