"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// BATCH-249F (J3): a journal status without a refusal reason -- a row shape
// that does not carry it, or an undefined value -- is never read as refused.
// Read as refused, it would be offered for automatic dismissal and stop
// blocking a new Task while its step may still be running.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const task_journal_js_1 = require("../../packages/postgres-provider/src/task-journal.js");
const row = {
    journal_id: '00000000-0000-4000-8000-000000000001',
    action_id: 'northstar.app:action.counter_sale_paid',
    task_label: 'Counter sale: take payment',
    starter_name: 'Starter',
    started_by_me: true,
    started_at: '2026-12-20T16:00:00Z',
    release_id: 'release',
    fence: '1',
    run_labels: ['mark', 'ship'],
    next_run: 1,
    run_count: 2,
    uncertain: true,
    started: true,
    running: false,
};
(0, node_test_1.default)('the status mapper reads a missing or non-text refused_reason as not refused', () => {
    strict_1.default.equal((0, task_journal_js_1.journalStatus)(row).refusedReason, null);
    strict_1.default.equal((0, task_journal_js_1.journalStatus)({
        ...row,
        refused_reason: undefined,
    }).refusedReason, null);
    strict_1.default.equal((0, task_journal_js_1.journalStatus)({ ...row, refused_reason: null }).refusedReason, null);
    strict_1.default.equal((0, task_journal_js_1.journalStatus)({ ...row, refused_reason: 'Refused.' }).refusedReason, 'Refused.');
});
const notice = (refusedReason) => ({
    journalId: row.journal_id,
    actionId: row.action_id,
    label: row.task_label,
    starterName: 'Starter',
    startedByMe: true,
    startedAt: new Date('2026-12-20T16:00:00Z'),
    moved: false,
    done: ['mark'],
    remaining: ['ship'],
    uncertain: true,
    started: true,
    running: false,
    ...(refusedReason === 'absent' ? {} : { refusedReason }),
});
(0, node_test_1.default)('the record page treats a missing refusal reason as not refused', () => {
    for (const value of ['absent', undefined, null]) {
        const html = (0, surface_composition_js_1.renderTaskJournals)([notice(value)], '/x', false);
        strict_1.default.doesNotMatch(html, /data-task-journal-refused/u, String(value));
        strict_1.default.doesNotMatch(html, /was refused/u, String(value));
        strict_1.default.match(html, /may already be done/u, String(value));
    }
    const refused = (0, surface_composition_js_1.renderTaskJournals)([notice('Refused.')], '/x', false);
    strict_1.default.match(refused, /data-task-journal-refused/u);
    strict_1.default.match(refused, /was refused at ship: Refused\./u);
});
