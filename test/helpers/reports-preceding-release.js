"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readReportsPredecessor = exports.readArchivedJson = exports.reportsPredecessor = void 0;
exports.acknowledgementForBase = acknowledgementForBase;
exports.compileReportFixture = compileReportFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const acknowledgement_for_js_1 = require("./acknowledgement-for.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const archived_commit_js_1 = require("./archived-commit.js");
const archived_runtime_process_js_1 = require("./archived-runtime-process.js");
Object.defineProperty(exports, "reportsPredecessor", { enumerable: true, get: function () { return archived_runtime_process_js_1.reportsPredecessor; } });
const readArchivedJson = (revision, file) => {
    (0, archived_commit_js_1.requireCommit)(revision);
    return JSON.parse((0, node_child_process_1.execFileSync)('git', ['show', revision + ':' + file], {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
    }));
};
exports.readArchivedJson = readArchivedJson;
const readReportsPredecessor = (file) => (0, exports.readArchivedJson)(archived_runtime_process_js_1.reportsPredecessor, file);
exports.readReportsPredecessor = readReportsPredecessor;
/**
 * Today's acknowledgement for an archived first-party base: narrowed to the
 * permissions that base declares, as the release build narrows it for each
 * recorded revision. A permission bound after the base was archived is not
 * the base's, so it is neither stale there nor unbound.
 */
function acknowledgementForBase(base) {
    return (0, acknowledgement_for_js_1.acknowledgementFor)(base.permissions.map((permission) => permission.permissionId));
}
async function compileReportFixture(chain) {
    const { authored, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: acknowledgementForBase(authored),
        base: authored,
        tip: release.application,
        chain,
    });
    strict_1.default.ok(result.status === 'compiled', result.status === 'compiled' ? '' : JSON.stringify(result));
    return (0, index_js_1.parseSerializedRelease)(result.steps[0].release);
}
