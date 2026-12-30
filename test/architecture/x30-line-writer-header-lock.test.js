"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X30-APPROVAL-BLOCK (X4, lock protocol). A move's approval image is read
 * under the HEADER row lock (FOR UPDATE) without locking any line row, so it
 * is current only if every writer of a line or attachment takes a lock on the
 * header that conflicts with FOR UPDATE and holds it to commit. This census
 * fails closed on the writers that can reach a record type the block admits
 * including the first-party receiving and amendment capabilities:
 *
 *  - the generic writer's update, archive, restore and line move each read
 *    the parent through a FOR SHARE header read before writing, and a create
 *    reads its parent relation target FOR SHARE;
 *  - the approval image locks no line row (it would invert ADR-0094's order);
 *  - the attachment publish reads the record row under a lock.
 *
 * The PO state writer reads its line set without taking any line lock after
 * the order lock. Receiving and amendment lock existing PO lines first.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const interpreter = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/module-runtime-interpreter.ts', 'utf8');
function body(name) {
    const start = interpreter.indexOf(`async function ${name}(`);
    strict_1.default.ok(start >= 0, `${name} exists`);
    const next = interpreter.indexOf('\nasync function ', start + 1);
    const nextFn = interpreter.indexOf('\nfunction ', start + 1);
    const end = Math.min(...[next, nextFn].filter((index) => index > start), interpreter.length);
    return interpreter.slice(start, end);
}
(0, node_test_1.default)('every generic line write takes its header row under a lock that conflicts with the approval lock', () => {
    const execute = body('executeMutationOnClient');
    for (const effect of [
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
    ]) {
        const arm = execute.slice(execute.indexOf(`case '${effect}':`), execute.indexOf('break;', execute.indexOf(`case '${effect}':`)));
        strict_1.default.match(arm, /requireExistingParentGuards\(/u, `${effect} reads its header before it writes`);
    }
    const transition = execute.slice(execute.indexOf("case 'transitionStateEffect':"));
    strict_1.default.match(transition, /requireParentStates\(/u);
    strict_1.default.match(transition, /requireExistingParentGuards\(/u);
    strict_1.default.match(execute.slice(execute.indexOf("case 'createRecordEffect':")), /insertRecord\(/u);
    // Each header read is FOR SHARE (or stronger), held to commit.
    strict_1.default.match(body('requireRelationTarget'), /'LIMIT 1 FOR SHARE'/u);
    strict_1.default.match(body('requireParentStates'), /'LIMIT 1 FOR SHARE'/u);
    strict_1.default.match(body('requireExistingParentGuards'), /requireRelationTarget\(/u);
    strict_1.default.match(body('insertRecord'), /requireRelationTarget\(/u);
});
(0, node_test_1.default)('the approval image locks the header only, never a line row', () => {
    const approval = (0, node_fs_1.readFileSync)('packages/postgres-provider/src/move-approval.ts', 'utf8');
    const image = approval.slice(approval.indexOf('export async function moveApprovalImage('), approval.indexOf('export async function rowImage('));
    strict_1.default.doesNotMatch(image, /FOR (SHARE|UPDATE|NO KEY UPDATE|KEY SHARE)/u);
    const lock = approval.slice(approval.indexOf('export async function lockApprovalRecord('), approval.indexOf('export interface MoveApprovalImage'));
    strict_1.default.match(lock, /FOR UPDATE`/u);
});
(0, node_test_1.default)('an attachment version is published under a lock on its record row', () => {
    const sql = (0, node_fs_1.readFileSync)('db/migrations/0060_generated_document_sources.sql', 'utf8');
    strict_1.default.match(sql, /CASE WHEN lock_parent THEN ' FOR UPDATE' WHEN lock_row THEN ' FOR SHARE' ELSE '' END/u);
    // The publish (the only document_versions INSERT of that migration) reads
    // the record with lock_row => true, before it inserts the version.
    const publish = sql.slice(0, sql.lastIndexOf('INSERT INTO platform.document_versions'));
    strict_1.default.match(publish.slice(publish.lastIndexOf('CREATE FUNCTION')), /lock_row => true/u);
});
(0, node_test_1.default)('receiving and amendment lock existing PO lines before the order, and close reads the set under that order lock', () => {
    const provider = 'packages/postgres-provider/src/';
    const goodsReceipt = (0, node_fs_1.readFileSync)(provider + 'goods-receipt.ts', 'utf8');
    const lifecycle = (0, node_fs_1.readFileSync)(provider + 'purchasing-order-lifecycle.ts', 'utf8');
    const receipt = goodsReceipt.slice(goodsReceipt.indexOf('export async function lockReceipt('));
    const amendment = lifecycle.slice(lifecycle.indexOf('export async function amendOrderedQuantity('));
    const state = lifecycle.slice(lifecycle.indexOf('export async function changePurchaseOrderState('), lifecycle.indexOf('export async function amendOrderedQuantity('));
    const locks = (source) => [
        ...source.matchAll(/await receiptRow\(\s*client,\s*binding\.(orderLine|order),\s*context,\s*[^,]+,\s*[^,]+,\s*true,/gu),
    ].map((match) => match[1]);
    strict_1.default.deepEqual(locks(receipt), ['orderLine', 'order']);
    strict_1.default.deepEqual(locks(amendment), ['orderLine', 'order']);
    strict_1.default.deepEqual(locks(state), ['order']);
    strict_1.default.doesNotMatch(state, /FOR (?:NO KEY )?UPDATE|FOR (?:KEY )?SHARE/u);
    strict_1.default.match(goodsReceipt, /lock \? 'FOR NO KEY UPDATE OF row'/u);
});
