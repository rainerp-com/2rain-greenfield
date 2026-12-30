"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// files-mode evidence accepts node:test entry points under test/. Run the bill
// Task with the same selected-spec runner and Chromium as quick CI.
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
(0, node_test_1.default)('Bill Task browser journey', () => {
    const options = {
        stdio: 'inherit',
        env: {
            ...process.env,
            CI_FILES: JSON.stringify(['apps/web/test/browser/payables.spec.ts']),
        },
    };
    (0, node_child_process_1.execFileSync)('corepack', ['pnpm', 'exec', 'playwright', 'install', '--with-deps', 'chromium'], options);
    (0, node_child_process_1.execFileSync)('corepack', [
        'pnpm',
        'exec',
        'bash',
        'scripts/run-suite.sh',
        'quick-browser',
        '--normalize-playwright',
        '--',
        'playwright',
        'test',
        '--config',
        'apps/web/playwright.quick.config.ts',
    ], options);
});
