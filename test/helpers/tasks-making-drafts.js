"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.forkedDrafts = void 0;
/**
 * TASKS-MAKING: the drafts of the shop, made in a process of their own while
 * the application starts: each as its form sends it, on what the ones before it
 * left, and the design they come to. `forkedDrafts` is what the test calls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_path_1 = require("node:path");
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const ASKED = 'tasks-making-drafts';
function draftAll() {
    const drafts = [];
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)((0, tasks_making_shop_js_1.shopSteps)().map((step) => ({
        name: step.name,
        draft: (at) => {
            const draft = step.draft(at);
            drafts.push(draft);
            return draft;
        },
    })));
    return { drafts, authored };
}
const forkedDrafts = () => new Promise((resolve, reject) => {
    const child = (0, node_child_process_1.fork)((0, node_path_1.join)(__dirname, 'tasks-making-drafts.ts'), [ASKED], {
        execArgv: ['--import', 'tsx'],
    });
    child.once('message', (made) => resolve(made));
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`the drafts were not made (${String(code)})`)));
});
exports.forkedDrafts = forkedDrafts;
if (process.argv[2] === ASKED) {
    strict_1.default.ok(process.send, 'only a test asks for the drafts');
    process.send(draftAll(), () => process.disconnect());
}
