"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.drawsIn = drawsIn;
/**
 * CODE-SCREEN-1, RULE ZERO (owner, 27 December 2026): what we ship is made of
 * general blocks. A program that draws is a company's own; no release,
 * starter, module or product fixture of ours holds one. It reads the finished
 * designs, not the text of the source.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const isRow = (value) => typeof value === 'object' && value !== null;
/** Where in a design a program draws, or gives a picture. */
function drawsIn(value) {
    const found = [];
    const waiting = [
        { at: '$', value },
    ];
    while (waiting.length) {
        const { at, value: one } = waiting.pop();
        // A design may stand in another as text (a recorded change, an artifact).
        if (typeof one === 'string' &&
            /"(?:draws|picture)"/u.test(one) &&
            /^\s*[[{]/u.test(one)) {
            try {
                waiting.push({ at: `${at}(text)`, value: JSON.parse(one) });
            }
            catch {
                // No design.
            }
        }
        if (!isRow(one))
            continue;
        if ('logicBlockId' in one) {
            const outputs = Array.isArray(one.outputs)
                ? one.outputs
                : [];
            const looksUp = isRow(one.looksUp) ? one.looksUp : {};
            if (one.draws !== undefined ||
                outputs.some((port) => isRow(port) && port.type === 'picture') ||
                (isRow(looksUp.gives) && looksUp.gives.kind === 'picture'))
                found.push(`${at}: ${String(one.logicBlockId)}`);
        }
        for (const [key, entry] of Object.entries(one))
            waiting.push({ at: `${at}.${key}`, value: entry });
    }
    return found;
}
(0, node_test_1.default)('nothing we ship draws: every finished design of the product holds no program that gives a picture', () => {
    const files = (0, node_child_process_1.execFileSync)('git', ['ls-files', '--', 'apps/**/*.json', 'packages/**/*.json', 'db/**/*.json'], { encoding: 'utf8' })
        .split('\n')
        .filter(Boolean);
    strict_1.default.ok(files.includes('apps/web/release/app.authored.json'));
    for (const file of files) {
        const text = (0, node_fs_1.readFileSync)(file, 'utf8');
        // Only a file that could hold one is taken apart.
        if (!/logicBlockId/u.test(text))
            continue;
        strict_1.default.deepEqual(drawsIn(JSON.parse(text)), [], file);
    }
});
(0, node_test_1.default)('the signed-in server runs no drawing: it is given none until a company’s programs have a process without logins', () => {
    for (const file of (0, node_child_process_1.execFileSync)('git', ['ls-files', '--', 'apps/api/src'], {
        encoding: 'utf8',
    })
        .split('\n')
        .filter((one) => one.endsWith('.ts')))
        if (file !== 'apps/api/src/composition-root.ts')
            strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)(file, 'utf8'), /drawingGateway|\bdrawings\b/u, `${file} runs a company's drawings`);
    // The demo's own root names it once, for the local demo alone.
    const root = (0, node_fs_1.readFileSync)('apps/api/src/composition-root.ts', 'utf8');
    const at = root.indexOf('drawings: runtime.drawings');
    strict_1.default.ok(at > 0 && at === root.lastIndexOf('drawings: runtime.drawings'));
    const block = root.lastIndexOf('...(', at);
    strict_1.default.match(root.slice(block, at), /^\.\.\.\(runtime\.identityMode === 'LOCAL_DEMO' && \{/u, 'drawings run outside the local demo');
});
(0, node_test_1.default)('a planted drawing is found, however it stands in the design', () => {
    const block = {
        logicBlockId: 'a-nice-yard',
        outputs: [{ key: 'yard', type: 'picture' }],
    };
    strict_1.default.equal(drawsIn({ logicBlocks: [block] }).length, 1);
    strict_1.default.equal(drawsIn({ logicBlocks: [{ logicBlockId: 'x', draws: {} }] }).length, 1);
    strict_1.default.equal(drawsIn({ payload: JSON.stringify({ block }) }).length, 1);
    strict_1.default.equal(drawsIn({ logicBlocks: [{ logicBlockId: 'x', outputs: [] }] }).length, 0);
});
